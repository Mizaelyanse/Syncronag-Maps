import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { LineString, Polygon } from 'geojson';
import { MapView, type MapField, type MapHandle } from './MapView';
import { FieldForm } from './FieldForm';
import { Icon } from './Icon';
import { Account } from './Account';
import { LoginScreen, PasswordDialog, SupportScreen, TeamDialog } from './Access';
import { useSession, type User } from './session';
import { cloud } from './cloud';
import { isApp } from './native';
import { cleanPolygon, formatHa, hectares, parseGeoJson, parseKml, splitPolygon, toKml, type Imported } from './geo';
import { isData, useStore } from './store';
import { NO_CROP, NO_CROP_COLOR, plantingKey, uid, type Data, type Field, type Planting, type Tool } from './types';

type Dialog = { title: string; label?: string; value?: string; text?: string; ok: string; run: (value: string) => void };
type Toast = { text: string; undo?: boolean };

const nextNumber = (fields: Field[]) => String(fields.reduce((m, f) => Math.max(m, parseInt(f.number) || 0), 0) + 1);
const byNumber = (a: Field, b: Field) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true });

const HELP: Record<Exclude<Tool, 'pan'>, string> = {
  draw: 'Clique para marcar os cantos do talhão. Para fechar, clique no primeiro ponto ou tecle Enter.',
  edit: 'Arraste os pontos laranja. Arraste um ponto branco para criar um canto. Botão direito apaga um canto.',
  split: 'Clique de um lado ao outro do talhão, cruzando-o. Clique de novo no último ponto ou tecle Enter para dividir.',
};

export function App() {
  const session = useSession();
  const { user } = session;
  const [demo, setDemo] = useState(!cloud);
  const [password, setPassword] = useState(false);

  let screen;
  if (user?.papel === 'SUPORTE') screen = <SupportScreen key={user.id} me={user} onSignOut={session.signOut} onPassword={() => setPassword(true)} />;
  else if (user) screen = <MapApp key={user.id + user.papel} user={user} onSignOut={session.signOut} onPassword={() => setPassword(true)} onLogin={() => {}} />;
  else if (demo) screen = <MapApp key="demo" user={null} onSignOut={session.signOut} onPassword={() => {}} onLogin={() => setDemo(false)} />;
  else screen = <LoginScreen notice={session.notice} onDemo={() => setDemo(true)} />;

  const done = () => { setPassword(false); session.refresh(); };
  return <>
    {screen}
    {user && (user.trocarSenha || password) && <PasswordDialog key={String(user.trocarSenha)} forced={user.trocarSenha} onDone={done} onClose={() => setPassword(false)} />}
  </>;
}

type MapAppProps = { user: User | null; onSignOut: () => Promise<void>; onPassword: () => void; onLogin: () => void };

function MapApp({ user, onSignOut, onPassword, onLogin }: MapAppProps) {
  const store = useStore(user);
  const { data, change } = store;
  const reader = store.reader || isApp;
  const map = useRef<MapHandle>(null);
  const file = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<Tool>('pan');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [only, setOnly] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(0.8);
  const [places, setPlaces] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [query, setQuery] = useState('');
  const [team, setTeam] = useState(false);
  const [searching, setSearching] = useState(false);

  const farm = data.farms.find((f) => f.id === data.farmId)!;
  const fields = useMemo(() => data.fields.filter((f) => f.farmId === data.farmId).sort(byNumber), [data.fields, data.farmId]);
  const selected = fields.find((f) => f.id === selectedId) ?? null;
  const plantingOf = (f: Field): Planting => data.plantings[plantingKey(f.id, data.seasonId)] ?? {};
  const cropOf = (f: Field) => data.crops.find((c) => c.id === plantingOf(f).cropId);

  const items = useMemo<MapField[]>(() => fields.map((field) => {
    const crop = cropOf(field);
    return {
      field,
      color: crop?.color ?? NO_CROP_COLOR,
      dim: !!only && (crop?.id ?? NO_CROP) !== only,
      title: `Talhão ${field.number}${field.name ? ` (${field.name})` : ''} · ${crop?.name ?? 'Sem cultura'} · ${formatHa(hectares(field.geometry))}`,
    };
  }), [fields, data.plantings, data.crops, data.seasonId, only]);

  const legend = useMemo(() => {
    const sum = new Map<string, { ha: number; n: number }>();
    for (const f of fields) {
      const id = cropOf(f)?.id ?? NO_CROP;
      const s = sum.get(id) ?? { ha: 0, n: 0 };
      sum.set(id, { ha: s.ha + hectares(f.geometry), n: s.n + 1 });
    }
    return [...data.crops, { id: NO_CROP, name: 'Sem cultura', color: NO_CROP_COLOR, unit: '' }]
      .map((c) => ({ ...c, ha: 0, n: 0, ...sum.get(c.id) }))
      .sort((a, b) => b.ha - a.ha);
  }, [fields, data.plantings, data.crops, data.seasonId]);
  const total = legend.reduce((s, c) => s + c.ha, 0);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // o talhão em edição pode sumir ao desfazer ou trocar de fazenda
  useEffect(() => { if (!selected && (tool === 'edit' || tool === 'split')) setTool('pan'); }, [selected, tool]);

  // os talhões da empresa podem chegar depois de o mapa abrir
  const empty = !fields.length;
  const wasEmpty = useRef(empty);
  useEffect(() => {
    if (wasEmpty.current && !empty && !selectedId) map.current?.fit(fields);
    wasEmpty.current = empty;
  }, [empty, data.farmId]);

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (dialog || document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (menu) setMenu(false);
      else if (tool !== 'pan') setTool('pan');
      else setSelectedId(null);
      return;
    }
    if ((e.target as HTMLElement).closest('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z' && tool === 'pan') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
      if (k === 'y' && tool === 'pan') { e.preventDefault(); store.redo(); }
    } else if (e.key === 'Delete' && selected && tool === 'pan' && !reader) removeField(selected);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  function addField(g: Polygon) {
    const geometry = cleanPolygon(g);
    setTool('pan');
    if (!geometry) return setToast({ text: 'O contorno cruza a si mesmo. Desenhe de novo sem cruzar as linhas.' });
    const id = uid();
    change((d) => ({ ...d, fields: [...d.fields, { id, farmId: d.farmId, number: nextNumber(fields), name: '', soil: '', geometry }] }));
    setOnly(null);
    setSelectedId(id);
  }

  function finishEdit() {
    const g = map.current?.edited();
    if (!g || !selected) return setTool('pan');
    const geometry = cleanPolygon({ type: 'Polygon', coordinates: [g.coordinates[0], ...selected.geometry.coordinates.slice(1)] });
    if (!geometry) return setToast({ text: 'O contorno cruza a si mesmo. Ajuste os pontos antes de concluir.' });
    patchField(selected.id, { geometry });
    setTool('pan');
  }

  function splitField(line: LineString) {
    setTool('pan');
    if (!selected) return;
    const parts = splitPolygon(selected.geometry, line);
    if (parts.length < 2) return setToast({ text: 'A linha não cruzou o talhão. Tente de novo, de um lado ao outro.' });
    const base = selected;
    const made = parts.map((geometry, i): Field => ({ ...base, id: uid(), number: base.number + String.fromCharCode(65 + i), geometry }));
    change((d) => {
      const plantings = { ...d.plantings };
      for (const s of d.seasons) {
        const p = plantings[plantingKey(base.id, s.id)];
        if (p) for (const f of made) plantings[plantingKey(f.id, s.id)] = { ...p };
        delete plantings[plantingKey(base.id, s.id)];
      }
      return { ...d, plantings, fields: [...d.fields.filter((f) => f.id !== base.id), ...made] };
    });
    setSelectedId(made[0].id);
    setToast({ text: `Talhão ${base.number} dividido em ${made.length}.`, undo: true });
  }

  function patchField(id: string, patch: Partial<Field>, tag?: string) {
    change((d) => ({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }), tag);
  }

  function patchPlanting(id: string, patch: Partial<Planting>, tag?: string) {
    change((d) => {
      const key = plantingKey(id, d.seasonId);
      return { ...d, plantings: { ...d.plantings, [key]: { ...d.plantings[key], ...patch } } };
    }, tag);
  }

  function removeField(f: Field) {
    change((d) => ({ ...d, fields: d.fields.filter((x) => x.id !== f.id), plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => !k.startsWith(f.id + '|'))) }));
    setSelectedId(null);
    setToast({ text: `Talhão ${f.number} excluído.`, undo: true });
  }

  function openFarm(id: string, d: Data = data) {
    store.view({ farmId: id });
    setSelectedId(null);
    setOnly(null);
    setTool('pan');
    if (id === data.farmId) map.current?.fit(d.fields.filter((f) => f.farmId === id));
  }

  const newFarm = () => setDialog({
    title: 'Nova fazenda', label: 'Nome da fazenda', ok: 'Criar fazenda',
    run: (name) => {
      const id = uid();
      change((d) => ({ ...d, farms: [...d.farms, { id, name }], farmId: id }));
      setSelectedId(null);
      setOnly(null);
      setToast({ text: 'Busque o município ou as coordenadas e desenhe o primeiro talhão.' });
    },
  });
  const renameFarm = () => setDialog({
    title: 'Renomear fazenda', label: 'Nome da fazenda', value: farm.name, ok: 'Renomear',
    run: (name) => change((d) => ({ ...d, farms: d.farms.map((f) => (f.id === farm.id ? { ...f, name } : f)) })),
  });
  const deleteFarm = () => setDialog({
    title: `Excluir ${farm.name}?`, text: `Os ${fields.length} talhões dela e o histórico de safras serão excluídos.`, ok: 'Excluir fazenda',
    run: () => {
      const rest = data.farms.filter((f) => f.id !== farm.id);
      const gone = new Set(fields.map((f) => f.id));
      change((d) => ({
        ...d, farms: rest, farmId: rest[0].id, fields: d.fields.filter((f) => !gone.has(f.id)),
        plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => !gone.has(k.split('|')[0]))),
      }));
      openFarm(rest[0].id);
      setToast({ text: 'Fazenda excluída.', undo: true });
    },
  });
  const newSeason = () => setDialog({
    title: 'Nova safra', label: 'Nome da safra', ok: 'Criar safra',
    run: (name) => {
      const id = uid();
      change((d) => ({ ...d, seasons: [...d.seasons, { id, name }], seasonId: id }));
    },
  });
  const newCrop = () => setDialog({
    title: 'Nova cultura', label: 'Nome da cultura', ok: 'Criar cultura',
    run: (name) => change((d) => ({ ...d, crops: [...d.crops, { id: uid(), name, color: '#c94f7c', unit: 'sc/ha' }] })),
  });

  function download(name: string, type: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMenu(false);
  }

  async function importFile(f: File) {
    setMenu(false);
    try {
      const text = await f.text();
      let found: Imported[];
      if (/\.kml$/i.test(f.name)) found = parseKml(text);
      else {
        const json = JSON.parse(text);
        if (isData(json)) {
          return setDialog({
            title: 'Restaurar backup?', text: 'As fazendas e os talhões atuais serão substituídos pelos do arquivo.', ok: 'Restaurar',
            run: () => { change(() => json); openFarm(json.farmId, json); setToast({ text: 'Backup restaurado.', undo: true }); },
          });
        }
        found = parseGeoJson(json);
      }
      if (!found.length) return setToast({ text: 'Nenhum polígono encontrado no arquivo.' });
      let n = Number(nextNumber(fields));
      const made = found.map((x): Field => ({ id: uid(), farmId: data.farmId, ...(x.name && x.name.length <= 8 ? { number: x.name, name: '' } : { number: String(n++), name: x.name }), soil: '', geometry: x.geometry }));
      change((d) => ({ ...d, fields: [...d.fields, ...made] }));
      map.current?.fit(made);
      setToast({ text: `${made.length} ${made.length === 1 ? 'talhão importado' : 'talhões importados'}.`, undo: true });
    } catch {
      setToast({ text: 'Não consegui ler o arquivo. Use KML, GeoJSON ou um backup deste app.' });
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const c = q.match(/^(-?\d+(?:\.\d+)?)[\s,;]+(-?\d+(?:\.\d+)?)$/);
    if (c && Math.abs(+c[1]) <= 90 && Math.abs(+c[2]) <= 180) return map.current?.goTo([+c[2], +c[1]], 15);
    setSearching(true);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(q)}`);
      if (!r.ok) throw new Error();
      const [hit] = await r.json();
      if (!hit) return setToast({ text: 'Local não encontrado. Tente "município, UF" ou "latitude, longitude".' });
      map.current?.goTo([+hit.lon, +hit.lat], 12.5);
    } catch {
      setToast({ text: 'A busca de locais está fora do ar. Use as coordenadas: -12.68, -55.72' });
    } finally {
      setSearching(false);
    }
  }

  const toolButton = (t: Tool, icon: ReactNode, label: string, disabled = false) => (
    <button className={tool === t ? 'on' : ''} aria-pressed={tool === t} disabled={disabled} title={disabled ? 'Selecione um talhão primeiro' : label} onClick={() => setTool(tool === t ? 'pan' : t)}>
      {icon}<span>{label}</span>
    </button>
  );

  return (
    <div className={reader ? 'app reader' : 'app'}>
      <header>
        <img src="./icon.svg" alt="" width="30" height="30" />
        <h1>Syncronag Maps</h1>
        <label className="pick"><span>Fazenda</span>
          <select value={data.farmId} onChange={(e) => (e.target.value === '+' ? newFarm() : openFarm(e.target.value))}>
            {data.farms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            {!reader && <option value="+">+ Nova fazenda</option>}
          </select>
        </label>
        <label className="pick"><span>Safra</span>
          <select value={data.seasonId} onChange={(e) => (e.target.value === '+' ? newSeason() : store.view({ seasonId: e.target.value }))}>
            {data.seasons.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            {!reader && <option value="+">+ Nova safra</option>}
          </select>
        </label>
        <form className="search" onSubmit={search}>
          <input aria-label="Buscar local" placeholder="Município ou coordenadas" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button aria-label="Buscar" disabled={searching}><Icon name="search" /></button>
        </form>
        <div className="menu desk">
          <button aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="file" /> Arquivo</button>
          {menu && <>
            <div className="shade" onClick={() => setMenu(false)} />
            <div className="menu-list">
              <button onClick={() => file.current?.click()}>Importar KML, GeoJSON ou backup</button>
              <button onClick={() => download('talhoes.kml', 'application/vnd.google-earth.kml+xml', toKml(data, fields, (f) => cropOf(f)?.color ?? NO_CROP_COLOR, (f) => cropOf(f)?.name ?? 'Sem cultura'))}>Exportar KML para o Google Earth</button>
              <button onClick={() => download('syncronag-maps-backup.json', 'application/json', JSON.stringify(data))}>Baixar backup completo</button>
              <hr />
              <button onClick={() => { setMenu(false); renameFarm(); }}>Renomear esta fazenda</button>
              <button disabled={data.farms.length < 2} onClick={() => { setMenu(false); deleteFarm(); }}>Excluir esta fazenda</button>
            </div>
          </>}
          <input ref={file} type="file" accept=".kml,.json,.geojson" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        </div>
        <Account user={user} sync={store.sync} dirty={store.dirty} onSync={store.syncNow} onSignOut={onSignOut} onLogin={onLogin} onTeam={() => setTeam(true)} onPassword={onPassword} notify={(text) => setToast({ text })} />
      </header>

      <main>
        <MapView ref={map} items={items} selectedId={selectedId} tool={tool} opacity={opacity} places={places} onSelect={setSelectedId} onDraw={addField} onSplit={splitField} onCancel={() => setTool('pan')} />

        <nav className="tools desk" aria-label="Ferramentas">
          {toolButton('pan', <Icon name="cursor" />, 'Navegar')}
          {toolButton('draw', <Icon name="draw" />, 'Desenhar')}
          {toolButton('edit', <Icon name="edit" />, 'Contorno', !selected)}
          {toolButton('split', <Icon name="split" />, 'Dividir', !selected)}
          <hr />
          <button disabled={!store.canUndo || tool !== 'pan'} title="Desfazer (Ctrl+Z)" onClick={store.undo}><Icon name="undo" /><span>Desfazer</span></button>
          <button disabled={!store.canRedo || tool !== 'pan'} title="Refazer (Ctrl+Y)" onClick={store.redo}><Icon name="redo" /><span>Refazer</span></button>
          <hr />
          <button disabled={!fields.length} title="Enquadrar a fazenda" onClick={() => map.current?.fit(fields)}><Icon name="fit" /><span>Enquadrar</span></button>
        </nav>

        {tool !== 'pan' && (
          <div className="help" role="status">
            <p>{HELP[tool]}</p>
            {tool === 'edit' && <button className="primary" onClick={finishEdit}>Salvar contorno</button>}
            <button onClick={() => setTool('pan')}>Cancelar</button>
          </div>
        )}
        {toast && (
          <div className="toast" role="status">
            <p>{toast.text}</p>
            {toast.undo && <button onClick={() => { store.undo(); setToast(null); }}>Desfazer</button>}
          </div>
        )}
      </main>

      <aside>
        {!store.saved && <p className="warn">O navegador não está salvando. Baixe um backup em Arquivo antes de fechar.</p>}
        {selected ? (
          <FieldForm
            key={selected.id + data.seasonId}
            field={selected} planting={plantingOf(selected)} crops={data.crops}
            season={data.seasons.find((s) => s.id === data.seasonId)!.name}
            history={data.seasons.filter((s) => s.id !== data.seasonId).flatMap((s) => {
              const p = data.plantings[plantingKey(selected.id, s.id)];
              const crop = data.crops.find((c) => c.id === p?.cropId);
              return crop ? [{ season: s.name, crop, yield: p.yield }] : [];
            })}
            locked={reader}
            duplicate={fields.some((f) => f.id !== selected.id && f.number === selected.number)}
            onField={(p, tag) => patchField(selected.id, p, tag)}
            onPlanting={(p, tag) => patchPlanting(selected.id, p, tag)}
            onClose={() => setSelectedId(null)} onDelete={() => removeField(selected)}
          />
        ) : <>
          <section>
            <h2>Culturas</h2>
            <p className="total"><b>{formatHa(total)}</b> em {fields.length} {fields.length === 1 ? 'talhão' : 'talhões'}</p>
            <ul className="legend">
              {legend.map((c) => (
                <li key={c.id} className={(only && only !== c.id ? 'off ' : '') + (c.n ? '' : 'unused')}>
                  {c.id === NO_CROP ? <i style={{ background: c.color }} /> : (
                    <input type="color" aria-label={`Cor de ${c.name}`} title={reader ? undefined : 'Trocar a cor'} disabled={reader} value={c.color} onChange={(e) => { const color = e.target.value; change((d) => ({ ...d, crops: d.crops.map((x) => (x.id === c.id ? { ...x, color } : x)) }), 'color' + c.id); }} />
                  )}
                  <button aria-pressed={only === c.id} disabled={!c.n} title="Destacar no mapa" onClick={() => setOnly(only === c.id ? null : c.id)}>
                    <span>{c.name}</span><span>{c.n ? formatHa(c.ha) : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="row">
              <button className="desk" onClick={newCrop}>Nova cultura</button>
              {only && <button onClick={() => setOnly(null)}>Mostrar todas</button>}
            </div>
          </section>
          <section>
            <h2>Mapa</h2>
            <label className="slider">Intensidade das cores<input type="range" min="0" max="1" step="0.05" value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={places} onChange={(e) => setPlaces(e.target.checked)} />Estradas e nomes de lugares</label>
          </section>
          <section>
            <h2>Talhões</h2>
            {fields.length ? (
              <ul className="list">
                {fields.map((f) => (
                  <li key={f.id}><button onClick={() => { setSelectedId(f.id); map.current?.fit([f]); }}>
                    <i style={{ background: cropOf(f)?.color ?? NO_CROP_COLOR }} /><b>{f.number}</b><span>{f.name || cropOf(f)?.name || 'Sem cultura'}</span><span>{formatHa(hectares(f.geometry))}</span>
                  </button></li>
                ))}
              </ul>
            ) : <p className="empty">{reader ? 'O administrador ainda não desenhou os talhões.' : 'Nenhum talhão ainda. Use Desenhar ou importe um KML em Arquivo.'}</p>}
          </section>
        </>}
      </aside>

      {team && user && <TeamDialog me={user} onClose={() => setTeam(false)} />}
      {store.guest && !isApp && !user?.trocarSenha && <AskDialog title="Levar seus desenhos?" text={`Há ${store.guest.fields.length} talhões desenhados na demonstração deste navegador. Eles podem ir para ${user?.empresaNome}.`} ok="Levar para a empresa" run={() => store.adoptGuest()} onClose={store.skipGuest} />}
      {dialog && <AskDialog {...dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

function AskDialog({ title, label, value = '', text, ok, run, onClose }: Dialog & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [v, setV] = useState(value);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (label && !v.trim()) return; run(v.trim()); onClose(); }}>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
        {label && <label>{label}<input autoFocus required maxLength={60} value={v} onChange={(e) => setV(e.target.value)} /></label>}
        <div className="row"><button className="primary">{ok}</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </dialog>
  );
}
