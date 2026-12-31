import { isHalted } from './halted';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Data, Farm, Path } from './types';
import { canEdit, type User } from './session';
import { CROPS, demoData } from './demo';
import { backTo, flip, isStep, joinSteps, KEEP, stepOf, undoStep, type Step } from './steps';
import { applyItems, hash, leftover, merge, normalize, pending, toItems, type Row } from './items';
import { cloud, Conflict, pull, pullFarms, push, pushFarm } from './cloud';
import { drop, GUEST, keyOf, read, trailKey, write } from './storage';

export type SyncState = 'off' | 'busy' | 'ok' | 'offline' | 'error';
/** `base` guarda a impressão digital de cada registro na última sincronização; `cursor`, a hora dela no servidor. */
type Box = { data: Data; base: Record<string, string>; cursor: string | null; /** O mesmo, para o que os plugins criam. */ pluginCursor?: string | null; /** Trajeto e hora no servidor de cada fazenda, na última sincronização: permitem juntar mudanças de dois aparelhos. */ farms?: Record<string, { route: Path[]; at: string }> };

/** Dados guardados por versões anteriores aos plugins não têm locais. */
const upgrade = (d: Data): Data => (Array.isArray(d.places) ? d : { ...d, places: [] });

export function isData(d: any): d is Data {
  return !!d && d.version === 1
    && ['farms', 'seasons', 'crops', 'fields'].every((k) => Array.isArray(d[k]))
    && d.fields.every((f: any) => typeof f?.id === 'string' && f.geometry?.type === 'Polygon')
    && typeof d.plantings === 'object' && d.plantings !== null
    && d.farms.some((f: any) => f.id === d.farmId) && d.seasons.some((s: any) => s.id === d.seasonId);
}

/** Ponto de partida de uma empresa. Ids fixos: dois aparelhos começando juntos não duplicam nada. */
/** Julho em diante já é a safra seguinte. */
export const seasonNow = (d = new Date()) => { const y = d.getFullYear() - (d.getMonth() < 6 ? 1 : 0); return `Safra ${y}/${String(y + 1).slice(2)}`; };
const blank = (user: User): Data => ({
  version: 1, farms: [{ id: 'principal', name: user.empresaNome }], seasons: [{ id: 's1', name: seasonNow() }],
  crops: CROPS, fields: [], places: [], plantings: {}, farmId: 'principal', seasonId: 's1',
});

function open(user: User | null): Box {
  if (!user) {
    const d = read(GUEST);
    return { data: isData(d) ? upgrade(d) : demoData(), base: {}, cursor: null };
  }
  const b = read(keyOf(user.id));
  return b && isData(b.data) && b.base ? { ...b, data: upgrade(b.data) } : { data: blank(user), base: {}, cursor: null };
}

/** Desenhos próprios feitos na demonstração, sem nada da fazenda de exemplo. Só é oferecido uma vez por usuário neste navegador. */
function guestDrawings(user: User): Data | null {
  const asked = `syncronag-maps:perguntou:${user.id}`;
  const d = read(GUEST);
  if (read(asked) || !isData(d)) return null;
  const example = new Set(demoData().fields.map((f) => f.id));
  const fields = d.fields.filter((f) => !example.has(f.id));
  if (!fields.length || !write(asked, true)) return null;
  const ids = new Set(fields.map((f) => f.id));
  return {
    ...d, fields, places: [], farms: d.farms.filter((f) => fields.some((x) => x.farmId === f.id)),
    plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => ids.has(k.split('|')[0]))),
  };
}

/** Dados do app: salvamento local, desfazer/refazer e sincronização com a empresa. `user` nulo é a demonstração. */
export function useStore(user: User | null) {
  const reader = !!user && !canEdit(user);
  const box = useRef<Box>(null as unknown as Box);
  if (!box.current) box.current = open(user);
  const [data, setData] = useState(box.current.data);
  const [saved, setSaved] = useState(true);
  const [sync, setSync] = useState<SyncState>('off');
  const [dirty, setDirty] = useState(false);
  const [guest, setGuest] = useState(() => (user && !reader && !user.trocarSenha ? guestDrawings(user) : null));
  /** Mudanças que esta pessoa não chegou a enviar antes de deixar de editar: o servidor já não as aceita. */
  const [unsent, setUnsent] = useState<Data | null>(() => (reader && leftover(box.current) ? box.current.data : null));
  /** As últimas ações desta pessoa neste aparelho. Ficam guardadas: recarregar a página não as perde. */
  const trail = trailKey(user?.id);
  const past = useRef<Step[]>(null as unknown as Step[]), future = useRef<Step[]>([]);
  if (!past.current) {
    const old = reader ? null : (read(trail) as { past?: unknown[]; future?: unknown[] } | null), list = (l?: unknown[]) => (Array.isArray(l) ? l.filter(isStep).slice(-KEEP) : []);
    past.current = list(old?.past);
    future.current = list(old?.future);
  }
  const [, turn] = useState(0);
  // sem espaço no aparelho, vale só enquanto a página está aberta
  const remember = () => { if (!write(trail, { past: past.current, future: future.current })) drop(trail); turn((n) => n + 1); };
  const last = useRef({ tag: '', at: 0 });
  const running = useRef<Promise<boolean> | null>(null);
  const timer = useRef(0);
  const alive = useRef(true);
  const places = useRef(false), routes = useRef(false);
  routes.current = !!user?.plugins?.some((p) => p === 'locais' || p === 'pecuaria' || p === 'trajeto');
  places.current = !!user?.plugins?.some((p) => p === 'locais' || p === 'pecuaria');

  const persist = () => setSaved(user ? write(keyOf(user.id), box.current) : write(GUEST, box.current.data));
  const show = (d: Data) => {
    box.current = { ...box.current, data: d };
    persist();
    setData(d);
  };
  const later = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(syncNow, 1200);
  };
  const edit = (d: Data) => {
    show(d);
    if (!user) return;
    setDirty(true);
    later();
  };

  /** `tag` agrupa digitação contínua no mesmo campo em um único passo do desfazer. */
  const change = useCallback((fn: (d: Data) => Data, tag = '') => {
    if (reader || isHalted()) return;
    const now = Date.now(), before = box.current.data, after = upgrade(fn(before)), step = stepOf(before, after, now);
    if (!step) return after === before ? undefined : show(after);
    const same = !!tag && tag === last.current.tag && now - last.current.at <= 1500 && past.current.length > 0;
    past.current = same ? [...past.current.slice(0, -1), joinSteps(past.current[past.current.length - 1], step)] : [...past.current, step].slice(-KEEP);
    last.current = { tag, at: now };
    future.current = [];
    edit(after);
    remember();
  }, []);

  /** Trocar de fazenda ou safra é só deste aparelho: não entra no histórico nem sincroniza. */
  const view = useCallback((patch: Partial<Pick<Data, 'farmId' | 'seasonId'>>) => show({ ...box.current.data, ...patch }), []);

  /** Volta uma ação e diz qual foi. O que outra pessoa mudou depois não é apagado. */
  const step = (from: typeof past, to: typeof past, redo: boolean): string => {
    const s = from.current[from.current.length - 1];
    if (!s || isHalted()) return '';
    from.current = from.current.slice(0, -1);
    last.current.tag = '';
    const d = undoStep(box.current.data, s);
    if (d) { to.current = [...to.current, flip(s)].slice(-KEEP); edit(d); }
    remember();
    return !d ? `${s.name}: não mudei. Outra pessoa, ou outro aparelho, mexeu nisso depois.` : redo ? `Refeito: ${s.name}.` : `Desfeito: ${s.name}. ${backTo(d, s)}`.trim();
  };

  async function run(u: User, tries = 0): Promise<boolean> {
    setSync('busy');
    try {
      const { data: auth } = await cloud!.auth.getSession();
      if (!auth.session) throw new TypeError('sem sessão');
      const { cursor } = box.current;
      // um minuto de sobreposição cobre gravações que terminaram fora de ordem
      const back = (c?: string | null) => (c ? new Date(Date.parse(c) - 60000).toISOString() : null);
      const newest = (list: Row[], c?: string | null) => list.reduce((t, r) => (Date.parse(r.updated_at) > Date.parse(t) ? r.updated_at : t), c ?? '1970-01-01T00:00:00Z');
      if (cursor && !reader && !box.current.farms) {
        const now = await pullFarms();
        // só serve de ponto de partida o que é igual ao que já tínhamos sincronizado
        box.current = { ...box.current, farms: Object.fromEntries(now.filter((r) => !r.deleted && hash(r.data) === box.current.base[`farms:${r.id}`]).map((r) => [r.id, { route: (r.data as Farm).route ?? [], at: r.updated_at }])) };
      }
      const [main, extra] = await Promise.all([pull('maps_items', back(cursor)), pull('maps_plugin_items', back(box.current.pluginCursor))]);
      if (!alive.current) return false;
      const rows = [...main, ...extra];
      const farms = { ...box.current.farms };
      const m = merge(box.current.data, box.current.base, rows, !cursor || reader, Object.fromEntries(Object.entries(farms).map(([id, f]) => [id, f.route])));
      for (const r of main) if (r.kind === 'farms') r.deleted ? delete farms[r.id] : (farms[r.id] = { route: (r.data as Farm).route ?? [], at: r.updated_at });
      // quem só consulta fica exatamente com o que está no servidor
      if (reader) for (const k of toItems(box.current.data).keys()) if (!m.base[k]) m.changes.set(k, null);
      box.current = { ...box.current, base: m.base, farms, cursor: newest(main, cursor), pluginCursor: newest(extra, box.current.pluginCursor) };
      show(m.changes.size ? normalize(applyItems(box.current.data, m.changes)) : box.current.data);
      // no primeiro acesso, abre uma fazenda que já tenha talhões
      const now = box.current.data;
      if (!cursor && now.fields.length && !now.fields.some((f) => f.farmId === now.farmId)) view({ farmId: now.fields[0].farmId });
      if (reader) {
        setSync('ok');
        return true;
      }

      const all = pending(box.current.data, box.current.base, places.current, routes.current);
      const checked = (p: (typeof all)[number]) => p.key.startsWith('farms:') && !p.deleted && !!box.current.farms?.[p.key.slice(6)];
      for (const p of all.filter(checked)) {
        const id = p.key.slice(6);
        const at = await pushFarm(u.empresa, id, p.data, box.current.farms![id].at);
        if (!alive.current) return false;
        box.current = { ...box.current, base: { ...box.current.base, [p.key]: p.hash }, farms: { ...box.current.farms, [id]: { route: (p.data as Farm).route ?? [], at } } };
        persist();
      }
      const out = all.filter((p) => !checked(p));
      for (let i = 0; i < out.length; i += 100) {
        const part = out.slice(i, i + 100);
        await push(u.empresa, part);
        if (!alive.current) return false;
        box.current = { ...box.current, base: { ...box.current.base, ...Object.fromEntries(part.map((p) => [p.key, p.hash])) } };
        persist();
      }
      const left = pending(box.current.data, box.current.base, places.current, routes.current).length > 0;
      setDirty(left);
      if (left) later();
      setSync('ok');
      return !left;
    } catch (e: any) {
      // alguém gravou a mesma fazenda agora: relê, junta e tenta de novo
      if (e instanceof Conflict && alive.current && tries < 5) return run(u, tries + 1);
      if (alive.current) setSync(!navigator.onLine || e instanceof TypeError || /fetch|network/i.test(e?.message ?? '') ? 'offline' : 'error');
      if (alive.current && navigator.onLine) timer.current = window.setTimeout(syncNow, 10000);
      return false;
    }
  }

  /** Verdadeiro quando não resta nada para enviar. */
  function syncNow(): Promise<boolean> {
    if (!user || !cloud || !alive.current) return Promise.resolve(true);
    clearTimeout(timer.current);
    running.current ??= run(user).finally(() => { running.current = null; });
    return running.current;
  }

  useEffect(() => {
    alive.current = true;
    if (!cloud || !user) return;
    syncNow();
    const wake = () => { if (document.visibilityState === 'visible') syncNow(); };
    const every = setInterval(wake, 60000);
    const down = () => setSync('offline');
    addEventListener('online', wake);
    addEventListener('offline', down);
    document.addEventListener('visibilitychange', wake);
    // aviso imediato de mudanças feitas em outro aparelho
    let t = 0;
    const channel = cloud.channel(`mapa-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maps_items', filter: `empresa=eq.${user.empresa}` }, () => {
        clearTimeout(t);
        t = window.setTimeout(syncNow, 400);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maps_plugin_items', filter: `empresa=eq.${user.empresa}` }, () => {
        clearTimeout(t);
        t = window.setTimeout(syncNow, 400);
      })
      // ao reconectar, busca o que mudou enquanto o canal estava fora
      .subscribe((status) => { if (status === 'SUBSCRIBED') syncNow(); });
    return () => {
      alive.current = false;
      clearTimeout(t);
      clearTimeout(timer.current);
      clearInterval(every);
      removeEventListener('online', wake);
      removeEventListener('offline', down);
      document.removeEventListener('visibilitychange', wake);
      cloud!.removeChannel(channel);
    };
  }, []);

  /** Leva para a empresa os desenhos feitos na demonstração deste navegador. */
  function adoptGuest() {
    if (!guest) return;
    const add = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
    change((d) => ({
      ...d, farms: add(d.farms, guest.farms), fields: add(d.fields, guest.fields), crops: add(d.crops, guest.crops), seasons: add(d.seasons, guest.seasons),
      plantings: { ...guest.plantings, ...d.plantings }, farmId: guest.fields[0].farmId,
    }));
    if (isData(read(keyOf(user!.id))?.data)) drop(GUEST);
    setGuest(null);
  }

  return {
    /** Aparelho novo: o mapa da empresa ainda está chegando. */ first: !!user && !!cloud && !box.current.cursor,
    data, saved, reader, unsent, forgetUnsent: () => setUnsent(null), change, view, sync, dirty, syncNow, guest, adoptGuest, skipGuest: () => setGuest(null),
    undo: () => step(past, future, false), redo: () => step(future, past, true), /** Da mais nova para a mais velha. */ steps: [...past.current].reverse(),
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
  };
}
