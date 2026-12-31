import { useEffect, useState, type RefObject } from 'react';
import type { Feature } from 'geojson';
import type * as maplibregl from 'maplibre-gl';
import { Icon } from '../Icon';
import type { MapHandle } from '../MapView';
import type { RowField } from './book';
import { gapReport, spot, type Gaps } from './gaps';
import { near, plane } from './rows';
import './linhas.css';
import { csvCell } from '../csv';

const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
/** O mapa das falhas, para o Escritório comprar as mudas e mandar replantar. */
export function GapsPanel({ row, number, gaps, map, onReplant, onClose, save }: { row: RowField; number: string; gaps: Gaps; map: RefObject<MapHandle | null>; /** Abre a OS de replantio já preenchida. */ onReplant?: () => void; onClose: () => void; save: (name: string, type: string, text: string) => void }) {
  const r = gapReport(gaps.gaps, row.set.id), [all, setAll] = useState(false), [on, setOn] = useState<number | null>(null), few = all ? r.lines : r.lines.slice(0, 8);
  useEffect(() => {
    const src = () => map.current?.raw()?.getSource('rows-edit') as maplibregl.GeoJSONSource | undefined, { back } = plane(row.set.o), bad = new Set(r.lines.map(([n]) => n)), out: Feature[] = [];
    for (const x of row.rows) if (bad.has(x.n)) out.push({ type: 'Feature', properties: { role: 'line', color: on === x.n ? '#ff7a00' : '#dc2f1f', w: on === x.n ? 6 : 3 }, geometry: { type: 'MultiLineString', coordinates: x.parts.map((l) => l.map(back)) } });
    for (const g of r.all) out.push({ type: 'Feature', properties: { role: 'gap', color: g.plantada_em ? '#1f9d4d' : '#dc2f1f' }, geometry: { type: 'Point', coordinates: spot(g) } });
    src()?.setData({ type: 'FeatureCollection', features: out });
    return () => { src()?.setData({ type: 'FeatureCollection', features: [] }); };
  }, [gaps.gaps, row, on]);
  /** Linha por linha, na ordem de quem anda: metros desde o começo da linha. */
  const list = () => {
    const { to } = plane(row.set.o), at = (n: number, p: [number, number]) => { let s = 0, best = Infinity, m = 0; for (const l of row.rows.find((x) => x.n === n)?.parts ?? []) for (let i = 1; i < l.length; i++) { const z = near(p, l[i - 1], l[i]), d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (z.d < best) { best = z.d; m = s + z.t * d; } s += d; } return m; };
    const lines = r.open.map((g) => ({ g, m: at(g.linha, to(spot(g))) })).sort((a, b) => a.g.linha - b.g.linha || a.m - b.m).map(({ g, m }) => [g.linha, m.toFixed(1).replace('.', ','), g.lat.toFixed(6).replace('.', ','), g.lng.toFixed(6).replace('.', ','), g.contada_nome, day(g.contada_em)].map(csvCell).join(';'));
    save(`falhas-${number.replace(/\W+/g, '-')}.csv`, 'text/csv;charset=utf-8', `\ufeffLinha;Metros do começo da linha;Latitude;Longitude;Contada por;Dia\r\n${lines.join('\r\n')}`);
  };
  return (
    <section className="rt-side rt-gaps" aria-label="Falhas do talhão">
      <div className="rt-head"><button onClick={onClose}><Icon name="back" />Voltar</button><h2>Falhas do talhão {number}</h2>{r.last && <p className="solo-soft">{r.names.length ? `Contado por ${r.names.map((n) => n.split(' ')[0]).join(' e ')}, ` : ''}{day(r.last)}</p>}</div>
      <div className="gp-red"><span>Mudas para repor</span><strong>{r.open.length.toLocaleString('pt-BR')}</strong><span>em {r.lines.length} de {row.rows.length} linhas{r.done > 0 && `. ${r.done.toLocaleString('pt-BR')} já ${r.done === 1 ? 'plantada' : 'plantadas'}`}</span></div>
      <ul>{few.map(([n, q]) => <li key={n}><button aria-pressed={on === n} onClick={() => setOn(on === n ? null : n)}><span>Linha {n}</span><b>{q} {q === 1 ? 'falha' : 'falhas'}</b></button></li>)}</ul>
      {r.lines.length > few.length && <button className="os-link" onClick={() => setAll(true)}>e mais {r.lines.length - few.length} linhas</button>}
      {r.open.length > 0 && <div className="gp-buy"><span>Mudas para comprar, com 10% de sobra</span><p><b>{r.buy.toLocaleString('pt-BR')}</b> mudas</p></div>}
      <div className="row">{onReplant && <button className="primary" disabled={!r.open.length} onClick={onReplant}>Mandar replantio</button>}<button disabled={!r.open.length} onClick={list}>Baixar lista</button></div>
    </section>
  );
}
