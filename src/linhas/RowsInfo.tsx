import type { Crop } from '../types';
import { summaryOf, type RowField } from './book';
import { gapReport, type Gap } from './gaps';
import './linhas.css';

const say = (n: number, d = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Na lista da fazenda: quantas mudas cabem, cultura por cultura. */
export function RowsCard({ rows, cropOf }: { rows: RowField[]; cropOf: (field: string) => Crop | undefined }) {
  const by = new Map<string, { crop: Crop; n: number; fields: number }>();
  for (const r of rows) { const crop = cropOf(r.set.id); if (!crop) continue; const x = by.get(crop.id) ?? { crop, n: 0, fields: 0 }; x.n += summaryOf(r).plants; x.fields++; by.set(crop.id, x); }
  return <>{[...by.values()].map(({ crop, n, fields }) => <div key={crop.id} className="rt-card"><span>Mudas de {crop.name.toLowerCase()} que cabem</span><strong>{say(n)}</strong><span>{fields === 1 ? 'em um talhão com linhas' : `em ${fields} talhões com linhas`}</span></div>)}</>;
}
/** Na ficha do talhão. */
export function RowsFieldInfo({ row, ha, planted, gaps = [], onGaps, onEdit, onFolder }: { row?: RowField; ha: number; /** Mudas já plantadas, pelas ordens. */ planted?: number; /** Falhas contadas. */ gaps?: Gap[]; onGaps?: () => void; onEdit?: () => void; onFolder?: () => void }) {
  if (!row) return onEdit || planted ? <section className="rt-info"><h3>Linhas de plantio</h3>{!!planted && <p><b>{say(planted)}</b> mudas plantadas.</p>}<p className="solo-soft">Este talhão ainda não tem linhas.</p>{onEdit && <div className="row"><button onClick={onEdit}>Desenhar as linhas</button></div>}</section> : null;
  const s = summaryOf(row), g = gapReport(gaps, row.set.id);
  return <section className="rt-info"><h3>Linhas de plantio</h3>
    <div className="rt-card"><span>Mudas que cabem</span><strong>{say(s.plants)}</strong><span>{say(s.plants / (ha || 1))} por hectare</span></div>
    <dl>{([['Mudas plantadas', planted ? say(planted) : ''], ['Linhas', say(s.rows)], ['Metros de linha', `${say(s.meters)} m`], ['Entre linhas', `${say(row.set.dist, 2)} m`], ['Entre pés', `${say(row.set.pes, 2)} m`], ['Mudas para repor', g.open.length ? `${say(g.open.length)} em ${g.lines.length} ${g.lines.length === 1 ? 'linha' : 'linhas'}` : g.all.length ? 'Nenhuma' : ''], ['Replantadas', g.done ? say(g.done) : ''], ['Carreador na volta', row.set.volta ? `${say(row.set.volta, 1)} m` : '']] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className="row">{onGaps && g.all.length > 0 && <button className="primary" onClick={onGaps}>Ver falhas</button>}{onEdit && <button onClick={onEdit}>Editar linhas</button>}{onFolder && <button onClick={onFolder}>Abrir a pasta do talhão</button>}</div>
  </section>;
}
