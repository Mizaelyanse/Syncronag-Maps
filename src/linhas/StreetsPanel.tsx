import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Feature } from 'geojson';
import { Icon } from '../Icon';
import type { MapHandle } from '../MapView';
import { call, fetchTexts, pct, streetsOf, titleOf, daysOf, type Service } from '../servico/store';
import { fixesOf, setFixes } from './book';
import { nearestRow, plane } from './rows';
import { streetsDone, type Street } from './streets';
import './linhas.css';

const NAME = (s: Street) => (s.done >= 0.9 ? (s.doubt ? 'Conferir' : 'Feita') : s.done > 0.05 ? `${Math.round(s.done * 100)}%` : 'Não feita');
/** As ruas de um serviço: o que o celular entendeu, e o que o Escritório corrige. O caminho do GPS fica como veio. */
export function StreetsPanel({ s, number, color, map, live, onShape, onClose, onSaved }: { s: Service; number: string; color: string; map: RefObject<MapHandle | null>; /** Muda quando chega pintura nova. */ live: unknown; onShape: (f: Feature[] | null) => void; onClose: () => void; onSaved: () => void }) {
  const [got, setGot] = useState<Awaited<ReturnType<typeof fetchTexts>> | null>(null), [bad, setBad] = useState(''), [turn, setTurn] = useState(0), [only, setOnly] = useState(false);
  useEffect(() => { let on = true; fetchTexts(s).then((x) => on && setGot(x), (e) => on && setBad((e as Error).message)); return () => { on = false; }; }, [s.id, live]);
  const view = useMemo(() => (got ? streetsOf({ id: s.id, largura: s.largura, contorno: got.contorno }, got.texts) : null), [got, turn]), now = useRef(view);
  now.current = view;
  const at = (faint: boolean, coordinates: any): Feature => ({ type: 'Feature', properties: { color, servico: s.id, ...(faint && { faint: true }) }, geometry: { type: 'MultiPolygon', coordinates } });
  useEffect(() => { onShape(view ? [at(false, view.shape), at(true, view.faint)] : null); }, [view]);
  useEffect(() => () => onShape(null), []);
  /** Toca na rua, ou no botão dela: feita vira não feita, e o contrário. */
  const flip = (k: number, to?: boolean | null) => {
    const v = now.current, street = v?.lanes.streets.find((x) => x.k === k);
    if (!v || !street || !got) return;
    const old = fixesOf(s.id) ?? {}, value = to === undefined ? !(street.done >= 0.9 && !street.doubt) : to, marcas = { ...old.marcas } as Record<number, boolean>;
    if (value === null) delete marcas[k]; else marcas[k] = value;
    setFixes({ [s.id]: { ...old, marcas } }); setTurn((n) => n + 1); setBad('');
    const feito = Math.floor(streetsOf({ id: s.id, largura: s.largura, contorno: got.contorno }, got.texts)?.lanes.percent ?? s.feito);
    call('ruas_corrigir', { p_servico: s.id, p_marcas: { [k]: value }, p_desvios: {}, p_feito: feito }).then(onSaved, (e) => { setFixes({ [s.id]: old }); setTurn((n) => n + 1); setBad((e as Error).message); });
  };
  useEffect(() => {
    const m = map.current?.raw();
    if (!m) return;
    const click = (e: { lngLat: { lng: number; lat: number } }) => {
      const v = now.current; if (!v) return;
      const { to } = plane(v.row.set.o), p = to([e.lngLat.lng, e.lngLat.lat]), n = nearestRow(v.row.rows, p, v.row.set.dist * 1.2);
      if (!n) return;
      const far = (x: number) => { const r = v.row.rows.find((y) => y.n === x); return r && nearestRow([r], p, v.row.set.dist * 3) ? r.parts.reduce((b, l) => Math.min(b, ...l.slice(1).map((q, i) => { const a = l[i], d = [q[0] - a[0], q[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); })), Infinity) : Infinity; };
      const k = far(n - 1) < far(n + 1) ? n - 1 : n; if (v.lanes.streets.some((x) => x.k === k)) flip(k);
    };
    m.on('click', click as any); return () => { m.off('click', click as any); };
  }, []);
  const list = view?.lanes.streets.filter((x) => !only || x.doubt || x.done < 0.9) ?? [], doubt = view?.lanes.streets.filter((x) => x.doubt).length ?? 0;
  return (
    <section className="rt-side rt-streets" aria-label="Ruas do serviço">
      <div className="rt-head"><button onClick={onClose}><Icon name="back" />Voltar</button><h2>Ruas do {number}</h2><p className="solo-soft">{titleOf(s)}, {daysOf(s)}</p>
        {view && <p><b>{streetsDone(view.lanes)} de {view.lanes.streets.length} ruas</b>, {pct(view.lanes.percent)} feito{doubt > 0 && `. ${doubt} para conferir, mais ${doubt === 1 ? 'clara' : 'claras'} no mapa`}.</p>}
        {bad && <p className="warn" role="alert">{bad}</p>}{!view && !bad && <p>{got ? 'Este talhão não tem linhas de plantio.' : 'Abrindo as ruas.'}</p>}
        {view && <><p className="solo-soft">Clique na rua, no mapa ou aqui, para corrigir. O caminho do GPS continua guardado.</p><label className="check"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} />Só as que faltam ou estão em dúvida</label></>}
      </div>
      <div className="rt-table"><table><thead><tr><th>Rua</th><th>Situação</th><th></th></tr></thead><tbody>
        {list.map((x) => <tr key={x.k} className={x.doubt ? 'doubt' : ''}><td><b>{x.k}</b><small>linhas {x.k} e {x.k + 1}</small></td><td>{NAME(x)}{x.by && <small>corrigida</small>}</td><td>{x.by ? <button onClick={() => flip(x.k, null)}>Desfazer</button> : x.done >= 0.9 ? <>{x.doubt && <button onClick={() => flip(x.k, true)}>Está certa</button>}<button onClick={() => flip(x.k, false)}>Não foi feita</button></> : <button onClick={() => flip(x.k, true)}>Foi feita</button>}</td></tr>)}
      </tbody></table>{view && !list.length && <p className="empty">Nenhuma rua em falta.</p>}</div>
    </section>
  );
}

/** No começo, o operador diz em qual rua está: o celular pode errar uma rua inteira para o lado. */
export function StreetAsk({ k, last, onSay }: { /** Onde o celular acha que ele está. */ k: number; last: number; onSay: (k: number) => void }) {
  const [n, setN] = useState(k), moved = useRef(false);
  useEffect(() => { if (!moved.current) setN(k); }, [k]);
  const go = (d: number) => { moved.current = true; setN((x) => Math.max(1, Math.min(last, x + d))); };
  return <div className="rt-ask" role="group" aria-label="Em qual rua você está?"><p>Você está entre a <b>linha {n}</b> e a <b>linha {n + 1}</b>?</p><div><button aria-label="Uma linha para trás" disabled={n <= 1} onClick={() => go(-1)}>−</button><button className="yes" onClick={() => onSay(n)}>Sim</button><button aria-label="Uma linha para a frente" disabled={n >= last} onClick={() => go(1)}>+</button></div></div>;
}
