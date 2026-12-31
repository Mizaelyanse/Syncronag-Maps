import { truth } from '../blame';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Feature, Position } from 'geojson';
import type * as maplibregl from 'maplibre-gl';
import { cloud } from '../cloud';
import { MAP_FILES, readMapFile } from '../files';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import type { MapHandle } from '../MapView';
import { parseNum } from '../num';
import { makeGrid } from '../servico/paint';
import { readPaint, toMap } from '../servico/stroke';
import type { Crop, Farm, Field } from '../types';
import { widthOf } from '../width';
import { addPoint, angleOf, beside, clip, crossings, cutRoads, dropPoint, generate, grab, handles, held, keep, longSide, longestPass, metersOf, nearestRow, openRows, plane, plants, pull, roadsOf, slim, straightAt, totals, turned, unpack, type Grab, type P, type Road, type Row, type RowSet } from './rows';
import './linhas.css';

export type RowPick = { field: Field; crop: Crop; variety?: string; set?: RowSet; /** Já tem falha contada ou rua corrigida pelo número: a numeração não pode andar. */ marked?: boolean };
type Mode = 'gerar' | 'escolher' | 'varias' | 'mover' | 'por' | 'tirar' | 'curvar';
/** Tudo o que Desfazer devolve. */
type Work = { rows: Row[]; made: Row[]; base: P[]; dist: number; pes: number; curva: boolean; volta: number };
type Props = {
  map: RefObject<MapHandle | null>; farm: Farm; list: RowPick[]; /** Abre já neste talhão. */ start?: string | null;
  onSave: (set: RowSet) => void; onClose: () => void; /** Está desenhando: o resto da tela espera. */ onBusy: (field: string | null) => void;
  onNotice: (text: string) => void; ask: (title: string, text: ReactNode, ok: string, run: () => void) => void;
};
const say = (n: number, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }), BLUE = '#1f6fc4', RED = '#d42a2a', GREEN = '#2f6b2a', FIRST = '#ff7a00';
const LIMIT = 190000;

/** Linhas de plantio: escolhe o talhão perene, gera, ajusta e salva. Só no computador. */
export function RowsTool({ map, farm, list, start, onSave, onClose, onBusy, onNotice, ask }: Props) {
  const [on, setOn] = useState<string | null>(start ?? null), [open, setOpen] = useState(!!start), pick = list.find((p) => p.field.id === on);
  useEffect(() => { onBusy(open && pick ? pick.field.id : null); return () => onBusy(null); }, [open, !!pick, on]);
  // depois de a tela se arrumar: o mapa muda de tamanho e interromperia o movimento
  useEffect(() => { if (!open || !pick) return; const t = setTimeout(() => map.current?.fit([pick.field], [], [], 700, 19), 250); return () => clearTimeout(t); }, [open, on]);
  // escolher o talhão também clicando nele
  useEffect(() => {
    const m = map.current?.raw();
    if (!m || open) return;
    const src = () => m.getSource('rows-edit') as maplibregl.GeoJSONSource | undefined, click = (e: maplibregl.MapMouseEvent) => { const hit = list.find((p) => inside(p.field.geometry.coordinates[0], [e.lngLat.lng, e.lngLat.lat])); if (hit) setOn(hit.field.id); };
    src()?.setData({ type: 'FeatureCollection', features: pick ? [{ type: 'Feature', properties: { role: 'line', color: BLUE, w: 5 }, geometry: { type: 'LineString', coordinates: pick.field.geometry.coordinates[0] } }] : [] });
    m.on('click', click);
    return () => { m.off('click', click); src()?.setData({ type: 'FeatureCollection', features: [] }); };
  }, [open, on, list]);
  if (open && pick) return <Editor key={pick.field.id} {...{ map, farm, pick, onNotice, ask }} onClose={() => (start ? onClose() : setOpen(false))} onSave={(s) => { onSave(s); if (start) onClose(); else setOpen(false); }} />;
  const ready = list.filter((p) => p.set).length;
  return (
    <section className="rt-side rt-list" aria-label="Linhas de plantio">
      <h2>Linhas</h2>
      <p className="solo-soft">Só culturas perenes. Escolha o talhão.</p>
      {list.length ? <>
        <ul>{list.map((p) => <li key={p.field.id}><button aria-pressed={on === p.field.id} onClick={() => setOn(p.field.id)} onDoubleClick={() => { setOn(p.field.id); setOpen(true); }}><span><b>{p.field.number}</b><small>{p.crop.name}{p.variety ? `, ${p.variety}` : ''}</small></span><span>{formatHa(hectares(p.field.geometry))}</span><em className={p.set ? 'ok' : ''}>{p.set ? 'Pronto' : 'Falta'}</em></button></li>)}</ul>
        <button className="primary" disabled={!pick} onClick={() => setOpen(true)}>{!pick ? 'Escolha um talhão' : `${pick.set ? 'Editar' : 'Desenhar'} as linhas do ${pick.field.number}`}</button>
        <p className="solo-soft">{ready} de {list.length} {list.length === 1 ? 'talhão pronto' : 'talhões prontos'}</p>
      </> : <p>Nenhum talhão de café, laranja ou outra cultura perene nesta safra. Escolha a cultura na ficha do talhão, ou marque a cultura como perene em Propriedades.</p>}
      <button onClick={onClose}>Fechar</button>
    </section>
  );
}
const inside = (r: Position[], [x, y]: Position) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

function Editor({ map, farm, pick, onSave, onClose, onNotice, ask }: Pick<Props, 'map' | 'farm' | 'onNotice' | 'ask' | 'onSave' | 'onClose'> & { pick: RowPick }) {
  const { field, set } = pick, o = set?.o ?? field.geometry.coordinates[0][0], { to, back } = useMemo(() => plane(o), []), rings = useMemo(() => field.geometry.coordinates.map((r) => r.map(to)), [field.geometry]);
  const roadsAt = (volta: number) => { const route = farm.route ?? []; return roadsOf(o, field.geometry, route, route.map((l) => widthOf(farm, l)), volta); };
  /** A linha que caiu inteira na estrada não existe no campo: sai, e a contagem começa na 1. */
  const visible = (rows: Row[], road: Road[]): Row[] => (pick.marked ? rows : rows.filter((r) => cutRoads(r.parts, road).length).map((r, i) => ({ ...r, n: i + 1 })));
  /** Desenho de antes desta regra: a numeração anda para trás, e a primeira que aparece vira a 1. */
  const fromOne = (rows: Row[], road: Road[]) => { const lead = rows.findIndex((r) => cutRoads(r.parts, road).length); return lead > 0 ? rows[lead].n - 1 : 0; }, back1 = (rows: Row[], by: number) => (by ? rows.map((r) => ({ ...r, n: r.n - by })).filter((r) => r.n > 0) : rows);
  const first = useMemo((): Work => {
    if (!set) { const base = straightAt(rings, longSide(rings)), rows = visible(generate(rings, base, 3.6, false), roadsAt(0)); return { rows, made: rows, base, dist: 3.6, pes: 0.7, curva: true, volta: 0 }; }
    const fit = (l: Row[]) => l.map((r) => ({ ...r, parts: r.parts.flatMap((x) => clip(x, rings)) })).filter((r) => r.parts.length), rows = fit(openRows(set)), by = pick.marked ? 0 : fromOne(rows, roadsAt(set.volta ?? 0)), base = set.b ? unpack(set.b)[0] : null;
    return { rows: back1(rows, by), made: back1(fit(rows.map((r) => (set.g?.[r.n] ? { ...r, edited: false, parts: unpack(set.g[r.n]) } : { ...r, edited: false }))), by), base: base ?? straightAt(rings, set.angulo), dist: set.dist, pes: set.pes, curva: !!set.curva, volta: set.volta ?? 0 };
  }, []);
  const [w, setW] = useState(first), [past, setPast] = useState<Work[]>([]), [ahead, setAhead] = useState<Work[]>([]), [mode, setMode] = useState<Mode>(set ? 'escolher' : 'gerar'), [chosen, setChosen] = useState<Set<number>>(new Set());
  const [drawn, setDrawn] = useState<P[]>([]), [draft, setDraft] = useState(false), [busy, setBusy] = useState(false);
  const put = useCallback((n: Work) => { setPast((p) => [...p.slice(-99), live.current.w]); setAhead([]); setW(n); }, []);
  const roads = useMemo(() => roadsAt(w.volta), [farm, w.volta]);
  const cut = useMemo(() => w.rows.map((r) => ({ ...r, parts: cutRoads(r.parts, roads) })), [w.rows, roads]), sum = useMemo(() => totals(cut, w.pes), [cut, w.pes]), cross = useMemo(() => crossings(w.rows), [w.rows]);
  const live = useRef({ w, mode, chosen, drawn, draft, cut, cross });
  live.current = { w, mode, chosen, drawn, draft, cut, cross };

  // o que aparece no mapa: as linhas, as escolhidas com os quadradinhos, e a primeira linha sendo desenhada
  const paint = useCallback((rows: Row[], lead?: Position) => {
    const m = map.current?.raw(), { chosen, mode, drawn, draft, cross } = live.current, src = m?.getSource('rows-edit') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const out: Feature[] = [], line = (l: Position[][], color: string, wide: number, role = 'line') => out.push({ type: 'Feature', properties: { role, color, w: wide }, geometry: { type: 'MultiLineString', coordinates: l } });
    line([field.geometry.coordinates[0]], '#1d1712', 2.6);
    for (const r of rows) if (!chosen.has(r.n) && !cross.has(r.n)) line(r.parts.map((l) => l.map(back)), GREEN, draft ? 0.7 : 1.5);
    for (const r of rows) if (chosen.has(r.n) || cross.has(r.n)) { const color = cross.has(r.n) ? RED : BLUE; line(r.parts.map((l) => l.map(back)), color, 3); }
    for (const r of rows) { const p = r.parts[0]?.[0]; if (p && (r.n === 1 || r.n % 5 === 0 || chosen.size === 1 && chosen.has(r.n))) out.push({ type: 'Feature', properties: { role: 'num', t: String(r.n) }, geometry: { type: 'Point', coordinates: back(p) } }); }
    if (mode === 'mover' || mode === 'por' || mode === 'tirar' || mode === 'curvar') for (const r of live.current.w.rows) if (chosen.has(r.n)) for (const l of (rowsNow.current ?? live.current.w.rows).find((x) => x.n === r.n)!.parts) (mode === 'mover' ? handles(l) : mode === 'curvar' ? [l[0], l[l.length - 1]] : l).forEach((p) => out.push({ type: 'Feature', properties: { role: 'point', color: cross.has(r.n) ? RED : BLUE }, geometry: { type: 'Point', coordinates: back(p) } }));
    if (draft) { const pts = drawn.map(back); if (pts.length > 1) line([pts], FIRST, 4); if (pts.length && lead) line([[pts[pts.length - 1], lead]], FIRST, 2, 'next'); pts.forEach((p) => out.push({ type: 'Feature', properties: { role: 'point', color: FIRST }, geometry: { type: 'Point', coordinates: p } })); }
    if (sweep.current) line([sweep.current.map(back)], BLUE, 2, 'next');
    src.setData({ type: 'FeatureCollection', features: out });
  }, []);
  const rowsNow = useRef<Row[] | null>(null), sweep = useRef<P[] | null>(null);
  useEffect(() => paint(cut), [cut, chosen, mode, drawn, draft, cross]);

  useEffect(() => {
    const m = map.current?.raw();
    if (!m) return;
    m.doubleClickZoom.disable();
    let held0: { g: Grab; from: P; how: 'ponto' | 'final'; by: P } | null = null, swept = false;
    const at = (e: maplibregl.MapMouseEvent) => to([e.lngLat.lng, e.lngLat.lat]), reach = (px: number) => { const c = m.getCenter(), a = m.project(c), b = m.unproject([a.x + px, a.y]), p = to([c.lng, c.lat]), q = to([b.lng, b.lat]); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
    const roadsNow = () => roadsRef.current;
    const down = (e: maplibregl.MapMouseEvent) => {
      const { mode, chosen, w, draft } = live.current, p = at(e);
      if (draft || e.originalEvent.button) return;
      if (mode === 'varias') { e.preventDefault(); sweep.current = [p, p]; swept = false; return; }
      if ((mode !== 'mover' && mode !== 'curvar') || !chosen.size) return;
      const near = w.rows.some((r) => chosen.has(r.n) && r.parts.some((l) => (mode === 'mover' ? handles(l) : [l[0], l[l.length - 1]]).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < reach(14))));
      if (!near) return;
      const how = mode === 'mover' ? 'ponto' as const : 'final' as const, g = grab(w.rows, chosen, p, how);
      if (!g) return;
      e.preventDefault(); held0 = { g, from: p, how, by: [0, 0] };
    };
    const move = (e: maplibregl.MapMouseEvent) => {
      const p = at(e), { mode, draft, chosen } = live.current;
      if (sweep.current) { swept ||= Math.hypot(p[0] - sweep.current[0][0], p[1] - sweep.current[0][1]) > reach(6); sweep.current[1] = p; return paint(live.current.cut); }
      if (held0) { held0.by = [p[0] - held0.from[0], p[1] - held0.from[1]]; const rows = pull(held0.g, held0.by, held0.how); rowsNow.current = rows; return paint(rows.map((r) => (chosen.has(r.n) ? { ...r, parts: cutRoads(r.parts, roadsNow()) } : live.current.cut.find((x) => x.n === r.n)!))); }
      m.getCanvas().style.cursor = draft || mode === 'varias' || mode === 'por' ? 'crosshair' : mode === 'escolher' ? (nearestRow(live.current.cut, p, reach(9)) ? 'pointer' : '') : chosen.size ? 'pointer' : '';
      if (draft) paint(live.current.cut, [e.lngLat.lng, e.lngLat.lat]);
    };
    const up = () => {
      if (sweep.current) { const s = sweep.current; sweep.current = null; if (swept) { const hit = live.current.cut.filter((r) => r.parts.some((l) => l.some((p, i) => i > 0 && cuts(l[i - 1], p, s[0], s[1])))).map((r) => r.n); setChosen((c) => new Set([...c, ...hit])); } else paint(live.current.cut); }
      if (held0) { const h = held0; held0 = null; rowsNow.current = null; if (Math.hypot(...h.by) > 0.05) put({ ...live.current.w, rows: held(pull(h.g, h.by, h.how), rings) }); else paint(live.current.cut); }
    };
    const click = (e: maplibregl.MapMouseEvent) => {
      const { mode, chosen, w, draft, drawn, cut } = live.current, p = at(e);
      if (draft) { const z = drawn[drawn.length - 1]; if (!z || Math.hypot(z[0] - p[0], z[1] - p[1]) > 0.5) setDrawn([...drawn, p]); return; }
      if (mode === 'gerar' || swept) { swept = false; return; }
      if (mode === 'por' && chosen.size) return put({ ...w, rows: addPoint(w.rows, chosen, p) });
      if (mode === 'tirar' && chosen.size) { const next = dropPoint(w.rows, chosen, p); return next.every((r, i) => r === w.rows[i]) ? onNotice('Uma linha precisa de pelo menos dois pontos.') : put({ ...w, rows: next }); }
      const n = nearestRow(cut, p, reach(11));
      if (!n) { if (mode === 'escolher') setChosen(new Set()); return; }
      const many = mode === 'varias' || e.originalEvent.shiftKey || e.originalEvent.ctrlKey;
      setChosen((c) => { if (!many) return new Set([n]); const x = new Set(c); x.has(n) ? x.delete(n) : x.add(n); return x; });
    };
    const all = [['mousedown', down], ['mousemove', move], ['mouseup', up], ['click', click]] as const;
    for (const [t, f] of all) m.on(t, f as any);
    return () => { for (const [t, f] of all) m.off(t, f as any); m.doubleClickZoom.enable(); m.getCanvas().style.cursor = ''; (m.getSource('rows-edit') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: [] }); };
  }, []);
  const roadsRef = useRef(roads); roadsRef.current = roads;

  const undo = () => { if (draft && drawn.length) return setDrawn(drawn.slice(0, -1)); const p = past[past.length - 1]; if (!p) return; setPast(past.slice(0, -1)); setAhead([...ahead, w]); setW(p); }, redo = () => { const n = ahead[ahead.length - 1]; if (!n) return; setAhead(ahead.slice(0, -1)); setPast([...past, w]); setW(n); };
  /** Gera tudo outra vez com as medidas de agora. */
  const make = (x: Partial<Work>) => { const n = { ...w, ...x }, rows = generate(rings, n.base, n.dist, n.curva); if (!rows.length) return onNotice('Nenhuma linha coube no talhão. Confira a 1ª linha e a distância.'); if (rows.length > 1500) return onNotice('São linhas demais. Aumente a distância entre linhas.'); const kept = visible(rows, roadsAt(n.volta)); if (!kept.length) return onNotice('Nenhuma linha coube no talhão: a estrada ocupa tudo. Confira a largura da estrada.'); setChosen(new Set()); setDraft(false); setDrawn([]); put({ ...n, rows: kept, made: kept }); };
  const original = () => { const some = chosen.size > 0, rows = w.rows.map((r) => (!some || chosen.has(r.n) ? w.made.find((m) => m.n === r.n) ?? r : r)); put({ ...w, rows }); };
  const finish = () => {
    if (draft) return onNotice('Termine a 1ª linha primeiro: clique em Usar esta linha.');
    const base = { id: field.id, o: [+o[0].toFixed(7), +o[1].toFixed(7)] as Position, em: set?.em ?? new Date().toISOString(), dist: w.dist, pes: w.pes, angulo: angleOf(w.base), curva: w.curva, ...(w.volta > 0 && { volta: w.volta }) };
    // cabe no que o servidor aceita: talhão enorme e muito curvo perde só o que não se vê
    for (const slack of [0, 0.15, 0.4, 1]) { const lean = (l: Row[]) => (slack ? l.map((r) => ({ ...r, parts: r.parts.map((p) => slim(p, slack)) })) : l), s = keep(base, slim(w.base, slack || 0.05), lean(w.rows), lean(w.made)); if (JSON.stringify(s).length < LIMIT) return onSave(s); }
    onNotice('O desenho ficou grande demais para salvar. Divida o talhão, ou aumente a distância entre linhas.');
  };
  const close = () => (past.length ? ask('Sair sem salvar?', `As mudanças nas linhas do ${field.number} serão perdidas.`, 'Sair sem salvar', onClose) : onClose());
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input, select')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); } else if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); }
      else if (e.key === 'Escape') { if (draft) { setDraft(false); setDrawn([]); } else setChosen(new Set()); }
      else if (e.key === 'Enter' && draft && drawn.length > 1) { e.preventDefault(); make({ base: drawn }); }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });
  const importLine = async (f: File) => {
    try {
      const { lines } = await readMapFile(f), all = lines.map((l) => l.map(to)).filter((l) => l.length > 1), long = (l: P[]) => l.reduce((s, p, i) => (i && (insideP(rings[0], p) || insideP(rings[0], l[i - 1])) ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : s), 0), best = all.sort((a, b) => long(b) - long(a))[0];
      if (!best || long(best) < 5) return onNotice('O arquivo não tem uma linha dentro deste talhão.');
      make({ base: slim(best, 0.5), curva: true });
    } catch { onNotice('Não consegui ler o arquivo. Use GPX, KML, KMZ ou GeoJSON.'); }
  };
  /** A passada mais comprida de um serviço já feito aqui. O trator anda no meio da rua: a linha fica meia rua para o lado. */
  const fromTractor = async () => {
    setBusy(true);
    try {
      const { data, error } = await cloud!.from('servicos').select('id,contorno').eq('campo', field.id).not('inicio_em', 'is', null).order('inicio_em', { ascending: false }).limit(6);
      if (error) throw error;
      let best: P[] | null = null, long = 0;
      if (data?.length) { const { data: p, error: e } = await cloud!.from('servicos_pintura').select('servico,pintura').in('servico', data.map((x) => x.id)); if (e) throw e; for (const x of p as { servico: string; pintura: string }[]) { if (!x.pintura) continue; const g = makeGrid(data.find((d) => d.id === x.servico)!.contorno), l = longestPass(readPaint(x.pintura).strokes.map((s) => s.map((q) => to(toMap(g, q))))), n = l ? metersOf([l]) : 0; if (l && n > long) { best = l; long = n; } } }
      if (!best) return onNotice('Ainda não há caminho de trator gravado neste talhão.');
      make({ base: beside(best, w.dist / 2), curva: true });
    } catch { onNotice(truth('Não consegui buscar o caminho. Verifique a internet e tente de novo.')); } finally { setBusy(false); }
  };

  const names = [...chosen].sort((a, b) => a - b), run = names.length > 1 && names[names.length - 1] - names[0] === names.length - 1, bad = [...cross].find(([a]) => chosen.has(a)) ?? [...cross][0];
  const hint = draft ? <>{drawn.length ? 'Siga a planta e clique até o fim da linha. Depois, Usar esta linha.' : 'Clique em cima de uma linha de plantas da foto, no começo dela.'}</> : bad ? <><b className="rt-bad">A linha {Math.min(bad[0], bad[1])} cruza a {Math.max(bad[0], bad[1])}.</b> Puxe de volta, clique em Desfazer, ou salve assim mesmo.</>
    : mode === 'gerar' ? <>As linhas param nos carreadores. Para mudar alguma, clique em <b>Escolher</b>.</>
    : !chosen.size ? (mode === 'varias' ? 'Arraste um risco por cima das linhas que quer escolher.' : <>Clique em uma linha{mode === 'escolher' ? '' : ', com Escolher ou Várias'}.</>)
    : `${names.length === 1 ? `Linha ${names[0]} escolhida.` : `${names.length} linhas escolhidas${run ? ` (${names[0]} a ${names[names.length - 1]})` : ''}.`} ${mode === 'mover' ? `Puxe um quadradinho${names.length > 1 ? ': as escolhidas viram juntas' : ''}.` : mode === 'curvar' ? 'Puxe a ponta: só o final se curva.' : mode === 'por' ? 'Clique na linha para pôr um ponto.' : mode === 'tirar' ? 'Clique no ponto que quer tirar.' : 'Clique em Mover ponto ou em Curvar o final.'}`;
  const tool = (m: Mode, icon: string, label: string, needs = false) => <button aria-pressed={mode === m && !draft} className={mode === m && !draft ? 'on' : ''} disabled={needs && !chosen.size} title={needs && !chosen.size ? 'Escolha uma linha primeiro' : label} onClick={() => { setDraft(false); setDrawn([]); setMode(m); }}><Glyph d={icon} /><span>{label}</span></button>;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (names.length) body.current?.querySelector(`[data-n="${names[0]}"]`)?.scrollIntoView({ block: 'nearest' }); }, [names[0]]);
  return <>
    <div className="rt-bar" role="toolbar" aria-label="Linhas de plantio">
      {tool('gerar', G.gerar, 'Gerar')}<hr />{tool('escolher', G.escolher, 'Escolher')}{tool('varias', G.varias, 'Várias')}<hr />
      {tool('mover', G.mover, 'Mover ponto', true)}{tool('por', G.por, 'Pôr ponto', true)}{tool('tirar', G.tirar, 'Tirar ponto', true)}{tool('curvar', G.curvar, 'Curvar o final', true)}<hr />
      <button disabled={!past.length && !drawn.length} title="Desfazer (Ctrl+Z)" onClick={undo}><Icon name="undo" /><span>Desfazer</span></button><button disabled={!ahead.length} title="Refazer (Ctrl+Y)" onClick={redo}><Icon name="redo" /><span>Refazer</span></button>
      <button disabled={!w.rows.some((r) => r.edited && (!chosen.size || chosen.has(r.n)))} title={chosen.size ? 'As escolhidas voltam a como foram geradas' : 'Todas voltam a como foram geradas'} onClick={original}><Glyph d={G.volta} /><span>Voltar ao original</span></button><hr />
      <button className="save" onClick={finish}><Icon name="check" /><span>Salvar linhas</span></button><button onClick={close}><Icon name="close" /><span>Cancelar</span></button>
    </div>
    <section className="rt-side" aria-label={`Linhas do ${field.number}`}>
      {mode === 'gerar' && <Measures key={`${w.dist}|${w.pes}|${w.volta}|${angleOf(w.base)}|${w.curva}`} {...{ w, make, busy }} draft={draft} enough={drawn.length > 1} onDraw={() => { setDrawn([]); setDraft(!draft); }} onUse={() => make({ base: drawn, curva: true })} onFile={importLine} onTractor={cloud ? fromTractor : undefined} />}
      <h3>Linhas do {field.number}</h3>
      <div className="rt-table" ref={body}><table><thead><tr><th>Linha</th><th>Metros</th><th>Mudas</th><th>Situação</th></tr></thead><tbody>
        {cut.map((r) => <tr key={r.n} data-n={r.n} className={`${cross.has(r.n) ? 'bad' : ''}${chosen.has(r.n) ? ' on' : ''}`} onClick={(e) => { if (mode === 'gerar') setMode('escolher'); setDraft(false); const last = names[names.length - 1]; setChosen((c) => { if (e.shiftKey && last) { const x = new Set(c); for (let i = Math.min(last, r.n); i <= Math.max(last, r.n); i++) x.add(i); return x; } if (e.ctrlKey || e.metaKey || mode === 'varias') { const x = new Set(c); x.has(r.n) ? x.delete(r.n) : x.add(r.n); return x; } return new Set([r.n]); }); }}>
          <td>{r.n}</td><td>{say(metersOf(r.parts), 1)}</td><td>{say(plants(r.parts, w.pes))}</td><td>{cross.has(r.n) ? `Cruza a ${cross.get(r.n)}` : r.edited ? 'Ajustada' : ''}</td></tr>)}
      </tbody></table></div>
      <p className="rt-sum"><b>{sum.rows} linhas, {say(sum.meters)} m</b><b>{say(sum.plants)} mudas</b></p>
    </section>
    <p className="rt-foot" role="status"><span>{hint}</span><span>{field.number}, {pick.crop.name.toLowerCase()}, {formatHa(hectares(field.geometry))}</span></p>
  </>;
}
const cuts = (a: P, b: P, c: P, d: P) => { const o = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0; };
const insideP = (r: P[], p: P) => inside(r, p);

function Measures({ w, make, busy, draft, enough, onDraw, onUse, onFile, onTractor }: { w: Work; make: (x: Partial<Work>) => void; busy: boolean; draft: boolean; enough: boolean; onDraw: () => void; onUse: () => void; onFile: (f: File) => void; onTractor?: () => void }) {
  const [v, setV] = useState({ dist: say(w.dist, 2), pes: say(w.pes, 2), angulo: String(angleOf(w.base)).replace('.', ','), volta: String(w.volta).replace('.', ',') }), [curva, setCurva] = useState(w.curva);
  const n = { dist: parseNum(v.dist) ?? NaN, pes: parseNum(v.pes) ?? NaN, angulo: parseNum(v.angulo) ?? NaN, volta: parseNum(v.volta) ?? 0 }, ok = { dist: n.dist >= 0.5 && n.dist <= 30, pes: n.pes >= 0.1 && n.pes <= 30, angulo: n.angulo >= -360 && n.angulo <= 360, volta: n.volta >= 0 && n.volta <= 50 }, good = Object.values(ok).every(Boolean);
  const box = (k: keyof typeof v, label: string) => <label>{label}<input inputMode="decimal" maxLength={7} value={v[k]} aria-invalid={!ok[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>;
  return <form className="rt-form" onSubmit={(e) => { e.preventDefault(); if (good) make({ dist: n.dist, pes: n.pes, volta: n.volta, curva, base: Math.abs(n.angulo - angleOf(w.base)) > 0.05 ? turned(w.base, n.angulo) : w.base }); }}>
    <h3>Medidas</h3>
    {box('dist', 'Distância entre linhas (m)')}{box('pes', 'Distância entre pés (m)')}{box('angulo', 'Ângulo (graus)')}
    <label>Curvatura<select value={curva ? 'linha' : 'reta'} onChange={(e) => setCurva(e.target.value === 'linha')}><option value="linha">Da 1ª linha</option><option value="reta">Sem curva</option></select></label>
    {box('volta', 'Carreador na volta (m)')}
    {!good && <p className="warn" role="alert">Confira as medidas: há uma fora do normal.</p>}
    {ok.dist && n.dist < 3 && <p className="solo-soft">Com menos de 3 metros, o celular não garante a rua certa: a pintura continua como hoje.</p>}
    <div className="rt-first"><button type="button" aria-pressed={draft} onClick={onDraw}>{draft ? 'Parar de desenhar' : 'Desenhar 1ª linha'}</button>{draft ? <button type="button" className="primary" disabled={!enough} onClick={onUse}>Usar esta linha</button> : <>
      <label className="button">Importar 1ª linha<input type="file" hidden accept={MAP_FILES} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></label>
      {onTractor && <button type="button" disabled={busy} title="A passada mais comprida já gravada neste talhão" onClick={onTractor}>{busy ? 'Buscando' : 'Usar o caminho do trator'}</button>}</>}
      {!draft && <button className="again" disabled={!good}>Gerar de novo</button>}</div>
  </form>;
}
const G = { gerar: 'M8 4L4 20 M14 4l-4 16 M20 4l-4 16', escolher: 'M5 3l14 8-6 2-2 6z', varias: 'M6 5v14 M11 5v14 M16 5v14 M21 5v14 M3 12h20', mover: 'M4 20c2-6 5-8 8-9 M14 10l6-6 M12 8a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z', por: 'M3 17L12 6l6-2 M17 13v7 M13.500 16.500h7', tirar: 'M3 17L12 6l6-2 M13.500 16.500h7', curvar: 'M8 3v7c0 5 3 7 9 8 M13.500 14.500L17.500 18l-4 3', volta: 'M4 12a8 8 0 1 0 2.500-5.800L4 8.500 M4 4v4.500h4.500' };
const Glyph = ({ d }: { d: string }) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
