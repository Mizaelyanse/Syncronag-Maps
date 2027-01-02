import type { Occurrence } from '../ocorrencia/store';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Feature, Polygon, Position } from 'geojson';
import { cloud, SERVER, every } from '../cloud';
import { report } from '../errors';
import { isApp } from '../native';
import { hasPlugin } from '../pluginCatalog';
import type { Fix } from '../recorder';
import type { Level, Order } from '../os/store';
import { canEdit } from '../roles';
import type { User } from '../session';
import { chunks, merge, newest, oneByOne, since, spread } from '../fresh';
import { handKey, read, servicesKey, workingKey, write, drop } from '../storage';
import type { Crop } from '../types';
import { closed, makeGrid, reachOf } from './paint';
import { pct } from './paint';
export { pct };
import { brush, cover, extend, readPaint, share, slackOf, straighten, toLocal, signed, write as writePaint, type Paint, toMap } from './stroke';
import { fixesOf, lanesOf, rowsIn, setEnded, setFixes, toMapRing, type RowField } from '../linhas/book';
import { streetsDone, type Fixes, type Lanes } from '../linhas/streets';
import { keepSafe, missed, nativeField, newsSeen, painted, readSafe, record, stayAwake, watchNews } from './phone';
import { SITUATION, situationOf } from './situation';
import { average, mark as markSpan, markStop, newPace, speed, walk, type Pace, type Span } from './pace';
import { BLUR, whereabouts, newRun, settle, step, tick, type Phase, type Run } from './run';

export type Kind = 'preparo' | 'plantio' | 'adubacao' | 'pulverizacao' | 'colheita' | 'outro';
export type Service = { /** "4 de 42 ruas". Só na tela. */ ruas?: string; id: string; campo: string; safra: string; tipo: Kind; cultura: string | null; largura: number; contorno: Polygon; dia: string; status: 'programado' | 'andando' | 'parado' | 'feito'; feito: number; operador: string | null; /** Como a ordem chama: "Gradagem". Vazio usa o nome do tipo. */ nome?: string | null; /** O que o Escritório escreveu para o operador. */ recado?: string | null; /** Braçal: sem GPS e sem acompanhamento. A pessoa pede para finalizar, e o Escritório fecha. */ bracal?: boolean | null; prioridade?: Level | null; /** Todos que receberam. */ equipe?: { id: string; nome: string }[] | null; /** Quando não é em talhão. */ local?: string | null; /** Braçal: quem disse que começou. Só vale em andamento. */ fazendo?: { id: string; nome: string }[] | null; /** Braçal: quem pediu para finalizar. */ pediu?: string | null; /** Braçal: por que o Escritório devolveu. */ devolvido?: string | null; ordem: string | null; criado_em: string; inicio_em: string | null; fim_em: string | null; mudou_em: string; /** Quando a pessoa disse que terminou. Vazio em um parado: continua depois. */ terminou_em?: string | null; terminou_por?: string | null; /** Por que ficou para depois. */ parou_motivo?: string | null; /** Braçal: a primeira vez que alguém começou. */ comecou_em?: string | null; paradas?: { em: string; motivo: string | null; por: string }[] | null; /** Quem confirmou o EPI antes de começar, ou o que faltava. */ epi?: { por: string; em: string; itens?: string[]; falta?: string }[] | null };
export type Spot = { /** km/h, medida no celular. */ velocidade?: number | null; media?: number | null; metros?: number | null; minutos?: number | null; por: string; servico: string; nome: string; lng: number; lat: number; mudou_em: string };
export const KINDS: { id: Kind; name: string; color: string; hint: string; width: number }[] = [
  { id: 'preparo', name: 'Preparo do solo', color: '#8a5a34', hint: 'Grade, arado, subsolador, calcário', width: 4 },
  { id: 'plantio', name: 'Plantio', color: '#4f9a3a', hint: 'O caminho aparece com a cor da cultura', width: 6 },
  { id: 'adubacao', name: 'Adubação', color: '#a855c7', hint: 'Adubo e cobertura', width: 12 },
  { id: 'pulverizacao', name: 'Pulverização', color: '#2f8fe0', hint: 'Defensivo, dessecação e capina', width: 18 },
  { id: 'colheita', name: 'Colheita', color: '#8d8a86', hint: 'O caminho feito aparece em cinza', width: 7 },
  { id: 'outro', name: 'Outro serviço', color: '#6b7280', hint: 'Cerca, estrada, irrigação e o que mais precisar', width: 3 },
];
export const kindOf = (k: Kind) => KINDS.find((x) => x.id === k) ?? KINDS.at(-1)!;
export const titleOf = (s: Pick<Service, 'tipo' | 'nome'>) => s.nome || kindOf(s.tipo).name;
/** Cerca e estrada não cobrem o talhão: mostram o caminho, sem porcentagem. */
export const covers = (s: Pick<Service, 'tipo'>) => s.tipo !== 'outro';
export { handsOn } from './hands';
/** Quanto foi feito, em texto. Vazio quando não se mede. */
export const doneIn = (s: Pick<Service, 'tipo' | 'ruas'>, n: number) => (covers(s) ? `${pct(n)}${s.ruas ? `, ${s.ruas}` : ''}` : '');
/** "4 de 42 ruas", nos talhões com linhas de plantio. */
export const streetText = (l?: Pick<Lanes, 'streets'>) => (l ? `${streetsDone(l)} de ${l.streets.length} ruas` : undefined);
/** Terra sem nada plantado: colhida, ou esperando a plantadeira passar. */
export const BARE = '#a7a29b';
export const HAND_COLOR = '#7b5ea7';
export const colorOf = (s: Service, crops: Crop[]) => (s.bracal ? HAND_COLOR : s.tipo === 'plantio' ? crops.find((c) => c.id === s.cultura)?.color : s.tipo === 'colheita' ? BARE : undefined) ?? kindOf(s.tipo).color;

// o contorno é pesado e não muda: vem uma vez só, e apenas dos que vão ser pintados
const COLUMNS = 'id,campo,safra,tipo,cultura,largura,dia,status,feito,operador,ordem,nome,recado,bracal,prioridade,equipe,local,fazendo,pediu,devolvido,terminou_em,terminou_por,parou_motivo,comecou_em,paradas,epi,criado_em,inicio_em,fim_em,mudou_em';
/** Do mais novo para o mais velho, como o servidor manda. */
const byBirth = (a: { criado_em?: string | null }, b: { criado_em?: string | null }) => Date.parse(b.criado_em ?? '') - Date.parse(a.criado_em ?? '') || 0;
export { quietFor, quietText } from './quiet';
export const isOpen = (s: Service) => s.status !== 'feito';
const short = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
/** Em que dias foi feito. */
export const daysOf = (s: Service) => { if (!s.inicio_em) return s.dia.split('-').reverse().join('/'); const a = short(s.inicio_em), b = short(s.fim_em ?? s.mudou_em); return a === b ? a : `${a} a ${b}`; };
export const stateOf = (s: Service) => SITUATION[situationOf(s)].name;
const FAIL: Record<string, string> = {
  SERVICO_OUTRO: 'Este serviço é de outro operador.', SERVICO_OPERADOR: 'Este operador não tem mais acesso. Escolha outro.', SERVICO_ACESSO: 'Só o Escritório e a chefia, com o plugin ativo, podem fazer isto.', SERVICO_TALHAO: 'Este talhão não existe mais. Escolha outro.', SERVICO_LIMITE: 'Há serviços demais em aberto. Encerre ou exclua os antigos.',
};
type Refused = Error & { /** Foi a internet, e não o servidor. */ offline?: boolean; code?: string };
export async function call(name: string, args: Record<string, unknown>) {
  // sinal fraco pode deixar um pedido pendurado: desiste, para o próximo poder ir
  const stop = new AbortController(), late = { data: null, error: { message: 'network timeout' } };
  let t = 0;
  const { data, error } = await Promise.race([cloud!.rpc(name, args).abortSignal(stop.signal), new Promise<typeof late>((done) => { t = window.setTimeout(() => { done(late); stop.abort(); }, 25000); })]);
  clearTimeout(t);
  if (!error) return data;
  // só culpa a internet quando foi ela
  const offline = !navigator.onLine || /fetch|network|load failed|abort/i.test(error.message);
  if (!offline && !/SERVICO_/.test(error.message)) report(new Error(`${name}: ${error.message}`));
  const again = error.message.match(/SERVICO_REPETIDO\|(.*)/);
  throw Object.assign(new Error(again ? `O talhão ${again[1]} já tem este serviço em aberto.` : Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? (offline ? 'Não consegui gravar. Verifique a internet e tente de novo.' : 'O sistema não conseguiu gravar. O suporte já foi avisado.')), { offline, code: error.message.match(/SERVICO_[A-Z]+/)?.[0] });
}

type Area = Pick<Service, 'id' | 'contorno' | 'largura'>;
const textsOf = (rows: unknown) => (rows as { por: string; pintura: string }[]).filter((x) => x.pintura).map((x) => signed(x.pintura, x.por));
const kits = new Map<string, ReturnType<typeof makeKit>>();
function makeKit({ id, contorno, largura }: Area) {
  const grid = makeGrid(contorno), reach = reachOf(largura), draw = brush(grid, contorno, reach);
  /** Talhão com linhas: a pintura vai para a rua certa, e a conta é de ruas. O caminho do GPS continua guardado como veio. */
  const row = rowsIn(contorno, id), onRows = (all: Paint[]) => {
    const lanes = lanesOf(row!, all.map((p, i) => ({ id: p.who ?? String(i), strokes: p.strokes.map((s) => s.map((q) => toMap(grid, q))) })), largura, fixesOf(id)), small = Math.min(reach, row!.set.dist / 2); let shape: Position[][][] | undefined, faint: Position[][][] | undefined;
    return { percent: lanes.percent, lanes, row: row!, /** Na dúvida, mais claro. */ get faint() { return (faint ??= lanes.unsure.map((r) => [toMapRing(row!, r)])); },
      get shape() { if (!shape) { const loose = [{ strokes: lanes.loose.map((s) => toMapRing(row!, s).map((q) => toLocal(grid, q))), old: '' }], mask = cover(grid, contorno, loose, small); shape = [...lanes.sure.map((r) => [toMapRing(row!, r)]), ...brush(grid, contorno, small)(loose, mask, mask)]; } return shape; } };
  };
  /** O desenho e a porcentagem do que todos fizeram juntos. */
  const paint = (all: Paint[]): { percent: number; shape: Position[][][]; faint?: Position[][][]; lanes?: Lanes; row?: RowField } => { if (row && all.every((p) => !p.old)) return onRows(all); const mask = cover(grid, contorno, all, reach), full = closed(grid, mask); let shape: Position[][][] | undefined;
    // o desenho é a parte cara: só é feito para quem vai aparecer na tela
    return { percent: share(grid, full, all, reach), get shape() { return (shape ??= draw(all, mask, full)); } }; };
  return { grid, reach, paint };
}
/** A largura pode ser corrigida no meio do serviço: o molde é refeito. */
const kitOf = (s: Area) => { const f = fixesOf(s.id), id = `${s.id}|${s.largura}|${rowsIn(s.contorno, s.id)?.stamp ?? ''}|${f ? JSON.stringify(f) : ''}`; let k = kits.get(id); if (!k) kits.set(id, (k = makeKit(s))); return k; };
const kitId = (s: Area) => `${rowsIn(s.contorno, s.id)?.stamp ?? ''}${JSON.stringify(fixesOf(s.id) ?? '')}`;
const drawn = new Map<string, { key: string; out: ReturnType<ReturnType<typeof makeKit>['paint']> }>();
/** Pintura vinda do servidor: só refaz quando mudou. */
function paintOf(s: Area, texts: string[]) {
  const kit = kitOf(s), key = `${s.largura}|${kitId(s)}|${texts.join(' ')}`, old = drawn.get(s.id);
  if (old?.key === key) return old.out;
  const out = kit.paint(texts.map(readPaint));
  drawn.set(s.id, { key, out });
  return out;
}

type P = [number, number];
/** O talhão, a pintura e o caminho em metros, a partir do canto de cima, para desenhar dentro da OS. */
export function sketch(s: Area, texts: string[]) {
  const { grid } = kitOf(s), at = (p: Position) => toLocal(grid, p) as P;
  return { field: s.contorno.coordinates.map((r) => r.map(at)), shape: paintOf(s, texts).shape.map((g) => g.map((r) => r.map(at))), /** Ruas em dúvida, mais claras. */ faint: (paintOf(s, texts).faint ?? []).map((g) => g.map((r) => r.map(at))), lines: texts.flatMap((t) => readPaint(t).strokes) as P[][] };
}
export type Sketch = ReturnType<typeof sketch>;
/** A mesma conta de sempre, sem os riscos apagados. */
export const repaint = (s: Area, texts: string[]) => kitOf(s).paint(texts.map(readPaint)).percent;
/** As ruas que o Escritório corrigiu. Sem elas, o mapa abre do mesmo jeito. */
export async function loadFixes(ids: string[]) {
  if (!cloud || !ids.length) return;
  const { data } = await cloud.from('servicos_ruas').select('servico,marcas,desvios').in('servico', ids);
  if (data?.length) setFixes(Object.fromEntries((data as ({ servico: string } & Fixes)[]).map(({ servico, ...f }) => [servico, f])));
}
export async function fetchSketch(s: Service): Promise<Sketch> {
  await loadFixes([s.id]);
  const [a, p] = await Promise.all([s.contorno ? null : cloud!.from('servicos').select('contorno').eq('id', s.id).single(), cloud!.from('servicos_pintura').select('por,pintura').eq('servico', s.id)]);
  if (a?.error || p.error) throw new Error('Não consegui abrir o mapa. Verifique a internet e tente de novo.');
  return sketch({ id: s.id, largura: s.largura, contorno: s.contorno ?? (a!.data as { contorno: Polygon }).contorno }, textsOf(p.data));
}

/** As ruas de um serviço, para o Escritório conferir e corrigir. Nulo: o talhão não tem linhas. */
export async function fetchTexts(s: Service): Promise<{ contorno: Polygon; texts: string[] }> {
  await loadFixes([s.id]);
  const [a, p] = await Promise.all([s.contorno ? null : cloud!.from('servicos').select('contorno').eq('id', s.id).single(), cloud!.from('servicos_pintura').select('por,pintura').eq('servico', s.id)]);
  if (a?.error || p.error) throw new Error('Não consegui abrir as ruas. Verifique a internet e tente de novo.');
  return { contorno: s.contorno ?? (a!.data as { contorno: Polygon }).contorno, texts: textsOf(p.data) };
}
export const streetsOf = (s: Area, texts: string[]) => { const o = paintOf(s, texts); return o.lanes && o.row ? { lanes: o.lanes, row: o.row, shape: o.shape, faint: o.faint ?? [] } : null; };

/** Quanto a pintura cobre com outra largura, para quando o Escritório corrige a largura de um serviço começado. */
export async function remeasure(s: Service, largura: number): Promise<number> {
  await loadFixes([s.id]);
  const [a, p] = await Promise.all([cloud!.from('servicos').select('contorno').eq('id', s.id).single(), cloud!.from('servicos_pintura').select('por,pintura').eq('servico', s.id)]);
  if (a.error || p.error) throw new Error('Não consegui medir a pintura com a largura nova. Verifique a internet e tente de novo.');
  return Math.floor(makeKit({ id: s.id, largura, contorno: (a.data as { contorno: Polygon }).contorno }).paint(textsOf(p.data).map(readPaint)).percent);
}

/** Vários de uma vez, para a pasta do talhão mostrar todos os mapas. */
export async function fetchSketches(list: Service[]): Promise<Map<string, Sketch>> {
  const out = new Map<string, Sketch>();
  for (let i = 0; i < list.length; i += 40) {
    const part = list.slice(i, i + 40), ids = part.map((s) => s.id);
    const [a, p] = await Promise.all([cloud!.from('servicos').select('id,contorno').in('id', ids), cloud!.from('servicos_pintura').select('servico,por,pintura').in('servico', ids), loadFixes(ids)]);
    if (a.error || p.error) throw new Error('Não consegui abrir os mapas. Verifique a internet e tente de novo.');
    for (const s of part) { const c = (a.data as { id: string; contorno: Polygon }[]).find((x) => x.id === s.id)?.contorno; if (c) out.set(s.id, sketch({ id: s.id, largura: s.largura, contorno: c }, textsOf((p.data as { servico: string; por: string; pintura: string }[]).filter((x) => x.servico === s.id)))); }
  }
  return out;
}

/** Todos os serviços de um lugar. A lista ao vivo tem os 1.000 mais novos da fazenda: na pasta, os mapas antigos pareciam não existir. */
export function useOldWorks(list: Service[], campo: string | undefined, /** Sem talhão: as ordens da pasta. */ orders: string[]): Service[] {
  const [old, setOld] = useState<Service[]>([]), cut = list.length >= 1000, ids = campo ? '' : orders.join();
  useEffect(() => {
    setOld([]); if (!cloud || !cut || !(campo || ids)) return;
    let on = true;
    const byOrder = async () => { const all: Service[] = []; for (const part of chunks(ids.split(','))) { const { data } = await cloud!.from('servicos').select(COLUMNS).in('ordem', part); if (!data) return null; all.push(...(data as unknown as Service[])); } return all; };
    (campo ? every<Service>((x, y) => cloud!.from('servicos').select(COLUMNS).eq('campo', campo).order('criado_em', { ascending: false }).order('id').range(x, y)) : byOrder()).then((l) => { if (on && l) { setEnded(l); setOld(l); } });
    return () => { on = false; };
  }, [cut, campo, ids]);
  return useMemo(() => { if (!old.length) return list; const have = new Set(list.map((s) => s.id)); return [...list, ...old.filter((s) => !have.has(s.id))]; }, [list, old]);
}

const REST = 3 * 6e4;
/** Falso depois de 3 minutos com a tela escondida. */
function useAwake(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    let t = 0; const look = () => { clearTimeout(t); if (document.visibilityState === 'visible') setOn(true); else t = window.setTimeout(() => setOn(false), REST); };
    look(); document.addEventListener('visibilitychange', look);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', look); };
  }, []);
  return on;
}
/** Os serviços da empresa e quanto cada um já foi pintado, ao vivo. */
export function useServices(user: User | null, /** Muda quando as linhas de algum talhão mudam. */ stamp = '') {
  const on = !!user && user.papel !== 'SUPORTE' && hasPlugin(user, 'servico'), key = on ? servicesKey(user!.id) : '';
  const [list, setList] = useState<Service[]>(() => (key && Array.isArray(read(key)) ? read(key) : []));
  /** Por serviço, a pintura de cada pessoa. */
  const [paint, setPaint] = useState<Record<string, Record<string, string>>>({});
  const [crew, setCrew] = useState<Spot[]>([]);
  /** Já veio do servidor. */
  const [ready, setReady] = useState(false), /** Ruas corrigidas: a conta e o desenho se refazem. */ [fixed, setFixed] = useState(0);
  const now = useRef(list);
  now.current = list;
  const areas = useRef<Record<string, Polygon>>(Object.fromEntries(list.filter((s) => s.contorno).map((s) => [s.id, s.contorno])));
  const boss = on && (user!.papel === 'ADM' || user!.papel === 'EDITOR');
  /** Programa, fecha e exclui. Quem só assiste vê tudo, mas não mexe. */
  const manage = boss && canEdit(user!);
  /** Aba escondida há mais de 3 minutos para de ouvir. Ao voltar, pergunta o que mudou. */
  const awake = useAwake();
  /** Quando veio tudo pela última vez, e quantos havia no servidor. */
  const full = useRef(0), total = useRef(0), /** Até onde a lista foi conferida: não anda com os avisos ao vivo, porque um deles pode se perder. */ mark = useRef(''), asking = useRef(new Set<string>()), wait = useRef(0);
  /** O contorno dos que vão ser pintados, e a lista na tela e no aparelho. */
  const place = useCallback(async (raw: Omit<Service, 'contorno'>[]): Promise<boolean> => {
    const need = raw.filter((s) => s.status !== 'feito' && !s.local && !areas.current[s.id]).map((s) => s.id);
    for (const part of chunks(need)) {
      const r = await cloud!.from('servicos').select('id,contorno').in('id', part);
      if (r.error) return false;
      for (const x of r.data as { id: string; contorno: Polygon }[]) areas.current[x.id] = x.contorno;
    }
    const all = raw.map((s) => ({ ...s, contorno: areas.current[s.id] })) as Service[];
    setEnded(raw);
    now.current = all;
    setList((old) => (JSON.stringify(old) === JSON.stringify(all) ? old : all));
    if (!write(key, all)) drop(key);
    return true;
  }, [key]);
  const paintsOf = useCallback(async (open: string[], whole: boolean) => {
    if (!open.length) return void (whole && setPaint({}));
    await loadFixes(open); setFixed((n) => n + 1);
    const p = await cloud!.from('servicos_pintura').select('servico,por,pintura').in('servico', open);
    if (p.data) { const map: Record<string, Record<string, string>> = {}; for (const r of p.data as { servico: string; por: string; pintura: string }[]) (map[r.servico] ??= {})[r.por] = signed(r.pintura, r.por); setPaint((old) => (whole ? map : { ...old, ...map })); }
  }, []);
  const running = (l: { id: string; status: string }[]) => l.filter((s) => s.status === 'andando' || s.status === 'parado').map((s) => s.id);
  const load = useMemo(() => oneByOne(async () => {
    if (!on || !cloud) return;
    const at = Date.now(), { data, error, count } = await cloud.from('servicos').select(COLUMNS, { count: 'exact' }).order('criado_em', { ascending: false }).limit(1000);
    if (error) return;
    const raw = data as Omit<Service, 'contorno'>[];
    if (!(await place(raw))) return;
    full.current = at; total.current = count ?? 0; mark.current = newest(raw);
    setReady(true);
    const [, c] = await Promise.all([paintsOf(running(raw), true), boss ? cloud.from('servicos_posicao').select('por,servico,nome,lng,lat,mudou_em,velocidade,media,metros,minutos') : { data: [] }]);
    if (c.data) setCrew(c.data as Spot[]);
  }), [on, boss, place, paintsOf]);
  /** Quantos destes são novos. Os muito antigos, que ficaram fora dos 1.000 da lista, já foram contados. */
  const unseen = (rows: Omit<Service, 'contorno'>[]) => { const have = new Set(now.current.map((s) => s.id)), last = now.current.length >= 1000 ? now.current.at(-1) : null; return rows.filter((s) => !have.has(s.id) && (!last || byBirth(s, last) < 0)).length; };
  /** De tempo em tempo: só o que mudou. Tudo de novo, uma vez por meia hora ou quando a quantidade não bate. */
  const check = useMemo(() => oneByOne(async () => {
    if (!on || !cloud) return;
    if (!full.current || Date.now() - full.current > 30 * 6e4) return load();
    const [r, n] = await Promise.all([cloud.from('servicos').select(COLUMNS).gt('mudou_em', since(mark.current)).order('mudou_em').limit(1000), cloud.from('servicos').select('id', { count: 'exact', head: true })]);
    if (r.error || n.error) return;
    const rows = r.data as Omit<Service, 'contorno'>[], more = unseen(rows);
    if (n.count === null || n.count !== total.current + more) return load();
    total.current += more; mark.current = newest(rows, mark.current);
    const was = new Map(now.current.map((s) => [s.id, s.status]));
    await place(merge(now.current as Omit<Service, 'contorno'>[], rows, [], byBirth).slice(0, 1000));
    const begun = running(rows).filter((i) => was.get(i) !== 'andando' && was.get(i) !== 'parado');
    const see = boss ? begun : running(now.current);
    if (see.length) await paintsOf(see, false);
  }), [on, boss, load, place, paintsOf]);
  /** Mudou mais que o andamento: busca só este serviço, e a pintura dele. */
  const fetchThese = useCallback((id: string) => {
    asking.current.add(id);
    if (wait.current) return;
    wait.current = window.setTimeout(async () => {
      wait.current = 0;
      const ids = [...asking.current]; asking.current.clear();
      const rows: Omit<Service, 'contorno'>[] = [];
      for (const part of chunks(ids)) { const { data, error } = await cloud!.from('servicos').select(COLUMNS).in('id', part); if (error) return void check(); rows.push(...(data as Omit<Service, 'contorno'>[])); }
      const got = new Set(rows.map((s) => s.id));
      total.current += unseen(rows);
      await place(merge(now.current as Omit<Service, 'contorno'>[], rows, ids.filter((i) => !got.has(i)), byBirth).slice(0, 1000));
      const open = running(rows);
      if (open.length) await paintsOf(open, false);
    }, spread());
  }, [check, place, paintsOf]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    if (!awake) return;
    if (full.current) check(); else load();
    let up = false, before = false, heard = 0, closed = false;
    const mine = { schema: 'public', filter: `empresa=eq.${user!.empresa}` } as const;
    // o aviso já traz a linha: aparece na hora, e a conferência com o servidor vem depois
    const apply = ({ eventType, new: n, old }: { eventType: string; new: Partial<Service>; old: { id?: string } }) => {
      if (eventType === 'DELETE') { if (now.current.some((s) => s.id === old.id)) { total.current -= 1; now.current = now.current.filter((s) => s.id !== old.id); setList(now.current); } return; }
      if (!n?.id) return;
      if (n.contorno) areas.current[n.id] = n.contorno;
      const known = Object.fromEntries([...COLUMNS.split(',')].filter((k) => (n as any)[k] !== undefined).map((k) => [k, k === 'largura' || k === 'feito' ? Number((n as any)[k]) : (n as any)[k]])) as Partial<Service>;
      // a cada 10 segundos o trator manda só o quanto já fez: isso não pede nada ao servidor. O resto, sim
      const mine = now.current.find((s) => s.id === n.id);
      if (!mine || Object.entries(known).some(([k, v]) => k !== 'feito' && !/(^|_)em$/.test(k) && JSON.stringify(v ?? null) !== JSON.stringify((mine as any)[k] ?? null)) || (!!known.fim_em !== !!mine.fim_em) || (!!known.terminou_em !== !!mine.terminou_em)) fetchThese(n.id);
      setList((l) => (l.some((s) => s.id === n.id) ? l.map((s) => (s.id === n.id ? { ...s, ...known } : s)) : (n.contorno || n.local) && known.campo ? [{ ...known, contorno: n.contorno } as Service, ...l] : l));
    };
    let live = cloud.channel(`servicos:${user!.id}`).on('postgres_changes', { event: '*', table: 'servicos', ...mine }, (e: any) => { apply(e); });
    // a pintura de todos chega para quem acompanha. O operador recebe só a dos serviços dele, em outro canal
    if (boss) live = live.on('postgres_changes', { event: '*', table: 'servicos_pintura', ...mine }, ({ new: r }: any) => { heard = Date.now(); if (r?.servico) setPaint((old) => ({ ...old, [r.servico]: { ...old[r.servico], [r.por]: signed(r.pintura, r.por) } })); });
    live = live.on('postgres_changes', { event: '*', table: 'servicos_ruas', ...mine }, ({ new: r }: any) => { if (r?.servico) { setFixes({ [r.servico]: { marcas: r.marcas, desvios: r.desvios } }); setFixed((n) => n + 1); } });
    if (boss) live = live.on('postgres_changes', { event: '*', table: 'servicos_posicao', ...mine }, ({ new: r, old: gone, eventType }: any) => { heard = Date.now(); setCrew((l) => [...l.filter((x) => x.por !== (r?.por ?? gone?.por)), ...(eventType === 'DELETE' ? [] : [r as Spot])]); });
    // ao conectar de novo, pergunta o que mudou enquanto estava fora
    live.subscribe((s) => { up = s === 'SUBSCRIBED'; if (up) { if (before) check(); before = true; } });
    // o ao vivo não depende só da conexão permanente: se ela cair ou ficar muda com máquina ligada, pergunta
    const ask = setInterval(async () => {
      if (!boss || document.visibilityState !== 'visible') return;
      if (!up) return check();
      const doing = now.current.filter((s) => s.status === 'andando' && !s.bracal && Date.now() - Date.parse(s.mudou_em) < 18e5).map((s) => s.id);
      if (!doing.length || Date.now() - heard < 25000) return;
      const [p, c] = await Promise.all([cloud!.from('servicos_pintura').select('servico,por,pintura').in('servico', doing), cloud!.from('servicos_posicao').select('por,servico,nome,lng,lat,mudou_em,velocidade,media,metros,minutos')]);
      if (closed || Date.now() - heard < 5000) return;
      if (p.data) setPaint((old) => { const map = { ...old }; for (const r of p.data as { servico: string; por: string; pintura: string }[]) map[r.servico] = { ...map[r.servico], [r.por]: signed(r.pintura, r.por) }; return map; });
      if (c.data) setCrew(c.data as Spot[]);
    }, 20000);
    const wake = () => { if (document.visibilityState === 'visible') check(); }, every = setInterval(wake, 120000);
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { closed = true; cloud!.removeChannel(live); clearInterval(every); clearInterval(ask); clearTimeout(wait.current); wait.current = 0; removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, boss, load, check, fetchThese, awake]);
  /** Colega no mesmo serviço: a pintura dele aparece na hora. Dos outros serviços, de 2 em 2 minutos. */
  const mineIds = !on || boss ? '' : list.filter((s) => isOpen(s) && !s.local && (s.operador === user!.id || s.equipe?.some((x) => x.id === user!.id))).map((s) => s.id).sort().slice(0, 90).join();
  useEffect(() => {
    if (!cloud || !mineIds || !awake) return;
    const c = cloud.channel(`pintura:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'servicos_pintura', filter: `servico=in.(${mineIds})` }, ({ new: r }: any) => { if (r?.servico) setPaint((old) => ({ ...old, [r.servico]: { ...old[r.servico], [r.por]: signed(r.pintura, r.por) } })); }).subscribe();
    return () => { cloud!.removeChannel(c); };
  }, [mineIds, awake]);
  /** A pintura guardada de um serviço, encerrado ou não, para rever no mapa. */
  const recall = useCallback(async (s: Service): Promise<Feature> => {
    await loadFixes([s.id]);
    const [a, p] = await Promise.all([areas.current[s.id] ? null : cloud!.from('servicos').select('contorno').eq('id', s.id).single(), cloud!.from('servicos_pintura').select('por,pintura').eq('servico', s.id)]);
    if (a?.error || p.error) throw new Error('Não consegui abrir. Verifique a internet e tente de novo.');
    const contorno = areas.current[s.id] ?? (areas.current[s.id] = (a!.data as { contorno: Polygon }).contorno);
    const out = paintOf({ id: s.id, contorno, largura: s.largura }, textsOf(p.data));
    return { type: 'Feature', properties: { ruas: !!out.lanes, percent: out.percent }, geometry: { type: 'MultiPolygon', coordinates: [...out.shape, ...(out.faint ?? [])] } };
  }, []);
  /** Em aberto, a porcentagem sai da própria pintura: tem a casa decimal e anda ao vivo. */
  const exact = useMemo(() => list.map((s) => { const p = isOpen(s) && s.contorno && Object.values(paint[s.id] ?? {}).filter(Boolean); return p && p.length ? { ...s, feito: paintOf(s, p).percent, ruas: streetText(paintOf(s, p).lanes) } : s; }), [list, paint, stamp, fixed]);
  return useMemo(() => ({ on, boss, manage, list: exact, paint, crew, load, recall, ready, fixed }), [fixed, on, boss, manage, exact, paint, crew, load, recall, ready]);
}
export type Services = ReturnType<typeof useServices> & { /** A ordem que mandou este serviço. */ orderOf?: (s: Service) => Order | undefined; /** As ocorrências desta ordem. */ troublesOf?: (o: Order) => Occurrence[]; /** Imprimir a ordem inteira: com pintura, abre o relatório; sem pintura, a folha da ordem. */ print?: (o: Order, w?: Service) => void; /** Abre as ruas do serviço, para conferir. */ streets?: (s: Service) => void; /** Fecha a ordem, e a pintura junto. */ closeOrder?: (o: Order) => void; /** Abre o relatório do serviço. */ report?: (s: Service) => void; ready?: boolean };
export type Operator = { id: string; nome: string };
/** Quem é só da Pecuária não recebe mapa: a tela avisa antes de mandar um talhão. */
export function useHerdOnly(on: boolean): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => { if (on && cloud) cloud.rpc('pessoas_setor').then(({ data }) => { if (data) setList((data as { id: string; setor: string }[]).filter((p) => p.setor === 'pecuaria').map((p) => p.id)); }); }, [on]);
  return list;
}
export const herdOnlyText = (names: string[]) => `${names.join(' e ')} ${names.length === 1 ? 'é só da Pecuária e não recebe' : 'são só da Pecuária e não recebem'} o mapa dos talhões. Escolha outra pessoa, ou mude o setor em Usuários da empresa.`;
/** Quem pode receber serviço. Só ADM e Escritório recebem a lista. */
export function useOperators(on: boolean) {
  /** Nulo enquanto não chegou: sem a lista, nada pode ser dado como enviado. */
  const [list, setList] = useState<Operator[] | null>(null);
  useEffect(() => {
    if (!on || !cloud) return;
    let live = true, t = 0;
    const load = () => { cloud!.rpc('servico_operadores').then(({ data }) => { if (!live) return; if (data) setList(data as Operator[]); else t = window.setTimeout(load, 3000); }); };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [on]);
  return list;
}

/** O que o celular guarda enquanto a pessoa trabalha: sobrevive a fechar o app e a ficar sem internet. */
type Saved = { service: Service; paint: string; run: Run; folha?: string; nativa?: string; /** Hora e precisão de cada trecho, e quanto andou. */ times?: Span[]; went?: Pick<Pace, 'm' | 'ms'>; /** Hora do último ponto que entrou. */ heard?: number };
type Ending = { id: string; paint: string; /** Em qual folha está. Sem ela, é a de versões antigas. */ folha?: string; troca?: string[]; feito: number; estado: 'parado' | 'feito' | 'andando' | 'programado'; /** Braçal: não tem pintura. */ hand?: boolean; /** Braçal: quem fica fazendo depois do toque. */ by?: Service['fazendo'] };
type Store = { now: Saved | null; /** Fins que ainda não chegaram ao servidor. */ endings: Ending[]; /** O que esta pessoa já pintou nos serviços em aberto: continuar sem internet não pode começar do zero. */ mine: Record<string, string | Mine>; /** Só em versões até a 1.66. */ lack?: string[]; says?: Said[]; opens?: Opened[]; calls?: Queued[]; /** Quando foi guardado. */ at?: number };
type Mine = { paint: string; folha?: string; times?: Span[]; went?: Pick<Pace, 'm' | 'ms'> };
/** "Terminei" ou "Continuo depois", que ainda não chegou ao servidor. */
/** OS que o operador abriu e o servidor ainda não tem. `s` é como ela aparece na lista até lá. */
type Opened = { ordem: string; p: Record<string, unknown>; s: Service };
/** Outro pedido curto, como marcar uma rotina. O mais novo com a mesma chave vale. */
type Queued = { key: string; name: string; args: Record<string, unknown> };
type Said = { id: string; done: boolean; why: string | null; em: string };
const mineOf = (m: string | Mine | undefined): Mine | null => (typeof m === 'string' ? { paint: m } : m ?? null);
const safeName = (userId: string) => `executando-${userId}`;

/** O aparelho cria a chave, e o servidor guarda só o resumo dela. */
function handOf(userId: string): { k: string; ok?: boolean } {
  const old = read(handKey(userId));
  if (old?.k) return old;
  const made = { k: [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('') };
  write(handKey(userId), made);
  return made;
}
async function registerHand(userId: string) {
  const h = handOf(userId);
  if (h.ok) return;
  try { await call('servico_chave', { p_chave: h.k }); write(handKey(userId), { ...h, ok: true }); } catch { /* tenta no próximo envio */ }
}
const handOver = (userId: string, e: Pick<Ending, 'id' | 'paint' | 'folha' | 'feito'>) => call('servico_entregar', { p_chave: handOf(userId).k, p_id: e.id, p_folha: e.folha ?? userId, p_pintura: e.paint, p_estado: 'parado', p_feito: Math.floor(e.feito) });

/** Pintura que ficou de quem saiu da conta ou foi bloqueado: vai pela chave do aparelho, com qualquer pessoa ou ninguém na conta. */
/** Liga neste celular o aviso de serviço novo com o aplicativo fechado. A chave do aparelho pergunta por ele. */
export async function watchForNews(userId: string) {
  if (!nativeField()) return;
  await registerHand(userId);
  const h = handOf(userId);
  if (h.ok) { watchNews({ ...SERVER, chave: h.k }); newsSeen(); }
}
export async function deliverLeft(current?: string) {
  if (!cloud) return;
  const prefix = workingKey('');
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
    const userId = key.slice(prefix.length);
    if (userId === current || !read(handKey(userId))?.ok) continue;
    const disk = read(key) as Store | null, safe = (await readSafe(safeName(userId))) as Store | null, s = (safe?.at ?? 0) > (disk?.at ?? 0) ? safe : disk;
    if (!s) continue;
    const todo: Ending[] = [...(s.endings ?? []).filter((e) => !e.hand && e.paint), ...(s.now?.paint ? [{ id: s.now.service.id, paint: s.now.paint, folha: s.now.folha, feito: 0, estado: 'parado' as const }] : [])];
    try { for (const e of todo) await handOver(userId, e); } catch { continue; }
    drop(key);
    drop(handKey(userId));
    keepSafe(safeName(userId), null);
  }
}
/** Metros pintados que o servidor ainda não confirmou. */
export function unsentMeters(userId: string): number {
  const s = read(workingKey(userId)) as Store | null, long = (t: string) => readPaint(t).strokes.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
  return s ? Math.round((s.endings ?? []).filter((e) => !e.hand && e.paint).reduce((n, e) => n + long(e.paint), 0)) : 0;
}
/** Velocidade agora e média, em km/h; metros e minutos andando. */
export type Rhythm = { v: number; media: number; m: number; min: number };
const rhythmOf = (w: Pace): Rhythm => ({ v: speed(w), media: average(w), m: Math.round(w.m), min: Math.round(w.ms / 6e4) });
export type Working = { folha: string; rhythm: Rhythm; service: Service; phase: Phase; percent: number; shape: Position[][][]; faint?: Position[][][]; /** Talhão com linhas: as ruas. */ lanes?: Lanes; row?: RowField; /** Sem posição boa nos últimos segundos. */ blind: boolean; /** Faz tempo que nada chega ao servidor. */ late: boolean };

/** Executa um serviço: pinta pelo GPS, mesmo com o celular no bolso, e manda como está a cada 10 segundos. */
export function useWorking(user: User | null, services: Services, onNotice: (t: string) => void) {
  const key = user ? workingKey(user.id) : '';
  const [view, setView] = useState<Working | null>(null);
  const saved = useRef<Store>({ now: null, endings: [], mine: {} });
  const live = useRef<{ times: Span[]; pace: Pace; /** Quando a hora dos trechos foi enviada. */ timed: number; service: Service; paint: Paint; run: Run; folha: string; nativa: string; /** Hora do último ponto que entrou. */ heard: number; /** Quando ele entrou, no relógio. */ got: number; /** A página dormiu, e o Android enviou por ela. */ slept: boolean; /** Última posição boa. */ seen: number; /** Último envio que chegou. */ sent: number } | null>(null);
  const halt = useRef<(() => void) | null>(null), turn = useRef(0), others = useRef(services.paint);
  others.current = services.paint;
  const line = useRef<Promise<unknown>>(Promise.resolve()), sending = useRef(false), last = useRef(0), paced = useRef(0);
  /** Um envio de cada vez: um "andando" atrasado não pode chegar depois do "parou". */
  const inTurn = (job: () => Promise<void>) => { const p = line.current.then(job); line.current = p.catch(() => {}); return line.current; };
  const tidy = (w: { service: Service; paint: Paint }) => { const slack = slackOf(kitOf(w.service).reach) / 2; w.paint.strokes = w.paint.strokes.map((s, i, all) => (i < all.length - 1 ? straighten(s, slack) : s.length > 40 ? [...straighten(s.slice(0, -12), slack), ...s.slice(-12)] : s)); return writePaint(w.paint); };
  const safe = useRef(0);
  /** `sure`: vai também para o arquivo do Android, que não espera. Durante o serviço, a cada 10 segundos. */
  const keep = (sure = true) => {
    const w = live.current;
    saved.current.now = w ? { service: w.service, paint: tidy(w), run: w.run, folha: w.folha, nativa: w.nativa, heard: w.heard, times: w.times, went: { m: w.pace.m, ms: w.pace.ms } } : null;
    saved.current.at = Date.now();
    if (!key) return;
    const any = !!(saved.current.now || saved.current.endings.length || saved.current.says?.length || saved.current.opens?.length || saved.current.calls?.length || Object.keys(saved.current.mine).length);
    if (any) write(key, saved.current); else drop(key);
    if (sure || Date.now() - safe.current > 9500) { safe.current = Date.now(); keepSafe(safeName(user!.id), any ? saved.current : null); }
  };
  /** Com o que os colegas já fizeram no mesmo talhão. */
  const whole = () => { const w = live.current!; return kitOf(w.service).paint([{ ...w.paint, who: w.folha }, ...Object.entries(others.current[w.service.id] ?? {}).filter(([por]) => por !== w.folha).map(([, t]) => readPaint(t))]); };
  /** Com a tela apagada não há o que desenhar, e desenhar gasta bateria. */
  const show = () => { const w = live.current; if (!w) return setView(null); if (document.visibilityState === 'hidden') return; setView({ folha: w.folha, rhythm: rhythmOf(w.pace), service: w.service, phase: w.run.phase, ...whole(), blind: Date.now() - w.seen > 15000, late: Date.now() - w.sent > 45000 }); };

  const flushNow = async () => {
    // a ordem aberta sem sinal vai antes do que foi feito nela
    for (const o of [...(saved.current.opens ?? [])]) {
      try { await call('ordem_minha', { p_id: o.ordem, p: o.p }); } catch (e) { if ((e as Refused).offline) return; onNotice(`Não consegui abrir a OS "${titleOf(o.s)}". Fale com o Escritório.`); saved.current.endings = saved.current.endings.filter((x) => x.id !== o.s.id); }
      saved.current.opens = saved.current.opens!.filter((x) => x !== o);
      keep();
    }
    for (const e of [...saved.current.endings]) {
      try { await call('servico_enviar', { p_id: e.id, p_pintura: e.paint, p_feito: Math.floor(e.feito), p_estado: e.estado === 'programado' ? 'andando' : e.estado, ...(e.folha && { p_folha: e.folha, p_troca: e.troca ?? null }) }); } catch (x) {
        if ((x as Refused).offline) return;
        // recusado: não pode segurar os que vêm depois. Braçal que passou para outro não tem o que entregar; pintura vai pela chave do aparelho
        if (e.hand ? (x as Refused).code !== 'SERVICO_OUTRO' : !(await handOver(user!.id, e).then(() => true, () => false))) continue;
      }
      saved.current.endings = saved.current.endings.filter((x) => x !== e);
      keep();
    }
    // depois da pintura: o servidor precisa saber o quanto foi feito antes de avisar o Escritório
    for (const x of [...(saved.current.says ?? [])]) {
      if (saved.current.endings.some((e) => e.id === x.id)) continue;
      try { await call('servico_dizer', { p_id: x.id, p_terminou: x.done, p_motivo: x.why, p_em: x.em }); } catch (e) { if ((e as Refused).offline) return; }
      saved.current.says = saved.current.says!.filter((y) => y !== x);
      keep();
    }
    for (const x of [...(saved.current.calls ?? [])]) {
      try { await call(x.name, x.args); } catch (e) { if ((e as Refused).offline) return; onNotice('Não consegui gravar uma marcação. Confira na lista.'); }
      saved.current.calls = saved.current.calls!.filter((y) => y !== x);
      keep();
    }
  };
  const flush = useCallback(() => inTurn(flushNow), [key]);
  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    await inTurn(async () => {
      await flushNow();
      const w = live.current;
      if (!w) return;
      if (nativeField()) await catchUp();
      const until = w.heard;
      try {
        const r = await call('servico_enviar', { p_id: w.service.id, p_pintura: tidy(w), p_feito: Math.floor(whole().percent), p_estado: w.run.phase === 'fora' ? 'parado' : 'andando', ...whereabouts(w.run), p_folha: w.folha, p_troca: w.slept ? [w.nativa] : null });
        const rh = rhythmOf(w.pace);
        painted(until, rh.m, w.pace.ms);
        registerHand(user!.id);
        // o ritmo muda devagar: de meio em meio minuto basta, e cada envio é um aviso para quem acompanha
        if (w.run.phase === 'on' && Date.now() - paced.current > 28000 && (paced.current = Date.now())) call('servico_ritmo', { p_id: w.service.id, p_v: rh.v, p_media: rh.media, p_metros: rh.m, p_minutos: rh.min }).catch(() => {});
        if (Date.now() - w.timed > 6e4 && w.times.length) { w.timed = Date.now(); call('servico_tempos_guardar', timesOf(w)).catch(() => {}); }
        if (live.current !== w) return;
        w.sent = Date.now();
        // a pintura já chegou: só não há mais o que fazer neste serviço
        if (r === 'feito' || r === 'sumiu' || r === 'outro') { end(null); onNotice(r === 'feito' ? 'Este serviço foi encerrado pelo Escritório. O que você pintou está guardado.' : r === 'outro' ? 'Este serviço passou para outro operador. O que você pintou está guardado.' : 'Este serviço foi cancelado.'); }
      } catch { /* sem sinal ou recusado: fica aqui e tenta de novo */ }
    });
    sending.current = false;
    show();
  }, [key]);
  /** A cada 10 segundos. Com a tela apagada o Android atrasa os relógios da página, então o GPS também puxa. */
  const beat = async () => {
    last.current = Date.now();
    // antes de decidir se a pessoa foi embora, o que o GPS viu com a página dormindo
    if (live.current && nativeField()) await catchUp();
    const w = live.current;
    if (!w) { if (saved.current.endings.length || saved.current.says?.length || saved.current.opens?.length || saved.current.calls?.length) flush().then(services.load).then(showMarks); return; }
    const next = tick(w.run, Date.now());
    if (!next) { const inside = w.run.phase === 'on'; end('parado'); onNotice(inside ? 'O serviço foi parado: o trator ficou 2 horas sem andar. Toque em continuar quando voltar.' : 'O serviço foi parado: você saiu do talhão. Toque em iniciar quando voltar.'); return; }
    w.run = next;
    keep(false);
    send();
  };

  const take = useRef<(f: Fix) => boolean | undefined>(() => undefined), catching = useRef<Promise<void> | null>(null);
  /** Pinta o que o Android recebeu enquanto a página dormia. */
  const catchUp = () => (catching.current ??= (async () => {
    const w = live.current;
    // com os pontos chegando não falta nada, e o arquivo do dia inteiro é grande para ler à toa
    if (!w?.heard || Date.now() - w.got < 3500) return;
    const list = await missed(w.heard).catch(() => []);
    if (live.current !== w || !list.length) return;
    if (list.length > 4) w.slept = true;
    for (const f of list) take.current(f);
  })().finally(() => { catching.current = null; }));

  const timesOf = (w: { service: Service; folha: string; times: Span[]; pace: Pace }) => ({ p_id: w.service.id, p_folha: w.folha, p_trechos: w.times.map((t) => [t[0], t[1], t[2], Math.round((t[3] / t[2]) * 10) / 10, t[4], ...(t[5] ? [1] : [])]), p_metros: Math.round(w.pace.m), p_minutos: Math.round(w.pace.ms / 6e4) });
  /** `null` só desliga: o servidor já sabe. */
  function end(estado: Ending['estado'] | null, /** O celular tinha desligado no meio: não foi a pessoa que parou. */ died = false) {
    const w = live.current;
    if (w && !died) w.times = markStop(w.times);
    turn.current++;
    halt.current?.();
    halt.current = null;
    if (w?.run.hop) {
      const { grid } = kitOf(w.service), r = settle(w.run, w.service.contorno, covers(w.service) ? undefined : 80);
      for (const [a, b] of r.held ?? []) extend(w.paint, toLocal(grid, a), toLocal(grid, b));
      w.run = r.run;
    }
    if (w) saved.current.mine[w.service.id] = { paint: tidy(w), folha: w.folha, times: w.times, went: { m: w.pace.m, ms: w.pace.ms } };
    if (w?.times.length) saved.current.calls = [...(saved.current.calls ?? []).filter((x) => x.key !== `tempos:${w.folha}`), { key: `tempos:${w.folha}`, name: 'servico_tempos_guardar', args: timesOf(w) }];
    if (w && estado) saved.current.endings.push({ id: w.service.id, paint: tidy(w), folha: w.folha, ...(w.slept && { troca: [w.nativa] }), feito: whole().percent, estado });
    live.current = null;
    keep();
    setView(null);
    if (estado) flush().then(services.load);
  }

  async function begin(service: Service, from?: Saved) {
    halt.current?.();
    const me = ++turn.current, { grid } = kitOf(service);
    // continua a folha deste celular. Sem ela, começa outra: o que já está no servidor fica como está, e aparece junto
    const known = [from ? { paint: from.paint, folha: from.folha, times: from.times, went: from.went } : null, mineOf(saved.current.mine[service.id])].filter((m): m is Mine => !!m?.paint).map((m) => { const p = readPaint(m.paint); return { m, p, n: kitOf(service).paint([p]).percent, long: m.paint.length }; }).sort((a, b) => b.n - a.n || b.long - a.long)[0];
    live.current = { times: known?.m.times ?? [], pace: { ...newPace(), ...known?.m.went }, timed: Date.now(), service, paint: known?.p ?? { strokes: [], old: '' }, folha: known ? known.m.folha ?? user!.id : crypto.randomUUID(), nativa: from?.nativa ?? crypto.randomUUID(), heard: from?.heard ?? from?.run.last?.time ?? 0, slept: !!from, got: 0, run: from?.run ?? newRun(Date.now()), seen: Date.now(), sent: Date.now() };
    keep();
    show();
    let drawn = 0, kept = Date.now();
    take.current = (f) => {
      const w = live.current;
      if (me !== turn.current || !w || f.time <= w.heard) return;
      w.heard = f.time;
      w.got = Date.now();
      const before = w.run.phase, r = step(w.run, { p: [+f.longitude.toFixed(7), +f.latitude.toFixed(7)] as Position, accuracy: f.accuracy, time: f.time }, service.contorno, covers(service) ? undefined : 80);
      w.run = r.run;
      if (f.accuracy <= BLUR) w.seen = Date.now();
      for (const [a, b] of r.held ?? []) extend(w.paint, toLocal(grid, a), toLocal(grid, b));
      if (r.from) extend(w.paint, toLocal(grid, r.from), toLocal(grid, r.run.last!.p));
      // a hora fica à parte da pintura: só o Escritório e a chefia veem
      if (w.run.phase === 'on' && f.accuracy <= BLUR) { w.pace = walk(w.pace, f.time, [f.longitude, f.latitude]); w.times = markSpan(w.times, f.time, f.accuracy, Math.max(0, w.paint.strokes.length - 1)); }
      return before !== w.run.phase;
    };
    const ring = service.contorno.coordinates[0], xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    const stop = await record({
      servico: service.id, folha: live.current.nativa, titulo: titleOf(service), chave: handOf(user!.id).k, ...SERVER, oeste: grid.west, norte: grid.north, mx: grid.mx, my: grid.my,
      leste: Math.max(...xs), sul: Math.min(...ys), tolerancia: slackOf(kitOf(service).reach) / 2, folga: covers(service) ? 15 : 80, continua: !!from,
    }, async (f) => {
      const w = live.current;
      if (me !== turn.current || !w) return;
      // faltou um pedaço: a página estava dormindo, e o Android guardou. Entra na ordem, e este ponto vem junto
      if (nativeField() && w.heard && f.time - w.heard > 4000) { await catchUp(); if (live.current !== w) return; }
      if (take.current(f)) { keep(); send(); }
      else if (Date.now() - drawn > 1000) { drawn = Date.now(); show(); }
      if (Date.now() - last.current > 9500) beat();
      else if (Date.now() - kept > 3000) { kept = Date.now(); keep(false); } // se o aplicativo for fechado, perde no máximo isto
    }, () => {
      if (me !== turn.current) return;
      end(live.current?.paint.strokes.length ? 'parado' : null);
      onNotice('Ligue a localização do celular e permita o acesso preciso para executar o serviço.');
    }).catch(() => null);
    if (me !== turn.current) stop?.(); else halt.current = stop;
    send();
  }

  /** O que a pessoa tocou no serviço braçal e o servidor ainda não sabe. */
  const [marks, setMarks] = useState<Record<string, Partial<Service>>>({});
  const [fresh, setFresh] = useState<Service[]>([]), [queued, setQueued] = useState<Queued[]>([]);
  const showMarks = () => { setFresh((saved.current.opens ?? []).map((o) => o.s)); setQueued([...(saved.current.calls ?? [])]); setMarks({
    ...Object.fromEntries((saved.current.says ?? []).map((x) => [x.id, x.done ? { status: 'parado' as const, terminou_em: x.em, devolvido: null } : { terminou_em: null, parou_motivo: x.why, paradas: [{ em: x.em, motivo: x.why, por: '' }] }])),
    ...Object.fromEntries(saved.current.endings.filter((e) => e.hand).map((e) => [e.id, { status: e.estado, feito: e.feito, fazendo: e.by }])),
  }); };
  /** Ao parar: terminou, ou continua depois, e por quê. Sem internet fica guardado e vai depois da pintura. */
  function say(s: Service, done: boolean, why: string | null = null, at?: string) {
    saved.current.says = [...(saved.current.says ?? []).filter((x) => x.id !== s.id), { id: s.id, done, why, em: at ?? new Date().toISOString() }];
    keep();
    showMarks();
    flush().then(services.load).then(showMarks);
  }
  /** Braçal: começa, para, pede para finalizar ou desiste do pedido. Sem GPS. Sem internet fica guardado e vai depois. */
  function mark(s: Service, what: 'inicio' | 'pausa' | 'fim' | 'desiste') {
    const on = s.status === 'andando' || s.feito >= 100 ? s.fazendo ?? [] : [], others = on.filter((e) => e.id !== user!.id);
    // desistir volta para como estava: em andamento, se alguém tinha começado
    const word = what === 'desiste' ? (on.length ? 'inicio' : '') : what === 'fim' ? '' : what, by = word === 'inicio' ? [...others, { id: user!.id, nome: user!.nome }] : what === 'pausa' ? others : on;
    const estado = what === 'fim' ? 'parado' : by.length ? 'andando' : 'programado';
    saved.current.endings = [...saved.current.endings.filter((e) => e.id !== s.id), { id: s.id, paint: word, feito: what === 'fim' ? 100 : 0, estado, hand: true, by }];
    keep();
    showMarks();
    flush().then(services.load).then(showMarks);
  }

  /** O operador abriu a própria OS. Aparece na hora, com ou sem sinal. */
  function open(ordem: string, p: Record<string, unknown>, s: Service) {
    saved.current.opens = [...(saved.current.opens ?? []), { ordem, p, s }];
    keep();
    showMarks();
    return flush().then(services.load).then(showMarks);
  }
  /** Guarda e manda quando der. Pedido novo com a mesma chave troca o anterior. */
  function later(key: string, name: string, args: Record<string, unknown>) {
    saved.current.calls = [...(saved.current.calls ?? []).filter((x) => x.key !== key), { key, name, args }];
    keep();
    showMarks();
    return flush().then(showMarks);
  }

  const booting = useRef<Promise<void>>(Promise.resolve());
  // continua de onde estava se o app fechou no meio
  useEffect(() => {
    if (!key) return;
    let gone = false;
    const wake0 = async () => {
      const disk = read(key) as Store | null, file = (await readSafe(safeName(user!.id))) as Store | null;
      if (gone || live.current) return;
      // o arquivo do Android pode ser mais novo: o celular que desligou no meio não gravou o da página
      const s = (file?.at ?? 0) > (disk?.at ?? 0) ? file : disk;
      if (s) {
        // até a 1.66, começar sem internet deixava a pintura do servidor para juntar depois: agora ela vira outra folha
        const fresh = new Map((s.lack ?? []).map((id) => [id, crypto.randomUUID()] as const));
        saved.current = { now: null, says: s.says, opens: s.opens, calls: s.calls, endings: (s.endings ?? []).filter((e) => e.paint || e.hand).map((e) => (e.hand || e.folha ? e : { ...e, folha: fresh.get(e.id) })), mine: Object.fromEntries(Object.entries(s.mine ?? {}).map(([id, m]) => [id, { folha: fresh.get(id), ...mineOf(m)! }])) };
        if (s.now) s.now.folha ??= fresh.get(s.now.service.id);
      }
      if (s?.now && !s.now.paint) s.now = null; // guardado por versão anterior; o servidor já tem
      if (s?.now) {
        const alive = nativeField() && (await missed(s.now.heard ?? s.now.run.last?.time ?? 0).catch(() => [])).at(-1)?.time || 0;
        if (Date.now() - Math.max(alive, s.now.run.last?.time ?? s.now.run.since) < 2 * 36e5) begin(s.now.service, s.now);
        else { live.current = { times: s.now.times ?? [], pace: { ...newPace(), ...s.now.went }, timed: 0, service: s.now.service, paint: readPaint(s.now.paint), run: s.now.run, folha: s.now.folha ?? user!.id, nativa: s.now.nativa ?? crypto.randomUUID(), heard: s.now.heard ?? 0, slept: true, got: 0, seen: 0, sent: 0 }; end('parado', true); }
      } else flush();
      showMarks();
      // o que já foi encerrado não precisa ficar no celular
      for (const id of Object.keys(saved.current.mine)) if (!services.list.some((x) => x.id === id && isOpen(x)) && services.list.length) delete saved.current.mine[id];
    };
    booting.current = wake0();
    const every = setInterval(beat, 10000);
    const look = setInterval(() => { if (live.current) show(); }, 5000);
    // saindo do aplicativo: guarda na hora, porque ele pode ser fechado em seguida
    const leave = () => { if (live.current) keep(); };
    const wake = async () => { if (document.visibilityState === 'hidden') return leave(); if (live.current && nativeField()) await catchUp(); show(); send(); };
    addEventListener('pagehide', leave);
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { gone = true; clearInterval(every); clearInterval(look); removeEventListener('pagehide', leave); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); turn.current++; halt.current?.(); halt.current = null; };
  }, [key]);
  const running = !!view;
  useEffect(() => { if (!running) return; stayAwake(true); return () => stayAwake(false); }, [running]);
  // no navegador, com a tela apagada o GPS para
  useEffect(() => {
    if (!running || isApp) return;
    let lock: WakeLockSentinel | undefined, on = true;
    const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (on) lock = l; else l.release(); }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { on = false; document.removeEventListener('visibilitychange', ask); lock?.release(); };
  }, [running]);
  return { view, /** Voltou a trabalhar: o que ele tinha dito antes deixa de valer. */ start: (s: Service) => { saved.current.says = (saved.current.says ?? []).filter((x) => x.id !== s.id); showMarks(); return booting.current.then(() => begin(s)); }, stop: () => end('parado'), mark, say, marks, open, later, fresh, queued };
}

/** No plantio o caminho tem a cor da cultura, que já é a do talhão: um tom diferente, para aparecer. */
const apart = (hex: string) => {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), to = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11 < 110 ? 255 : 0;
  return '#' + rgb.map((v) => Math.round(v + (to - v) * 0.4).toString(16).padStart(2, '0')).join('');
};
/** O trajeto dos serviços em aberto. Quem mostra escolhe quais: no mapa parado, nenhum; só ao vivo, no histórico e no relatório. Nunca muda a cor da cultura: encerrou, o talhão volta ao normal. */
export const percentOf = (s: Area, texts: string[]) => paintOf(s, texts).percent;
export function workOf(services: Pick<Services, 'list' | 'paint'>, working: Working | null, safra: string, crops: Crop[], /** Só estes. Sem a lista, todos. */ only?: string[]) {
  const painted: Feature[] = [];
  // do mais antigo para o mais novo: o último serviço é o que aparece
  for (const s of [...services.list].reverse()) {
    if (s.safra !== safra || s.bracal || (only && !only.includes(s.id))) continue;
    const color = s.tipo === 'plantio' ? apart(colorOf(s, crops)) : colorOf(s, crops), mine = working?.service.id === s.id ? working : null;
    if (((s.status === 'feito' || s.status === 'programado') && !mine) || !s.contorno) continue;
    const out = mine ?? paintOf(s, Object.values(services.paint[s.id] ?? {}).filter(Boolean));
    painted.push({ type: 'Feature', properties: { color, servico: s.id }, geometry: { type: 'MultiPolygon', coordinates: out.shape } });
    if (out.faint?.length) painted.push({ type: 'Feature', properties: { color, servico: s.id, faint: true }, geometry: { type: 'MultiPolygon', coordinates: out.faint } });
  }
  return painted;
}
/** Quais aparecem no mapa: o que a própria pessoa executa e as máquinas vistas ao vivo. Com o mapa parado, nenhum. */
export const inView = (mine: string | undefined, live: string[]) => [mine ?? '', ...live].filter(Boolean);
