import type { Feature, Polygon, Position } from 'geojson';
import { widthOf } from '../width';
import type { Data, Path } from '../types';
import { finished, metersOf, plane, totals, type P, type Row, type RowSet } from './rows';
import { LEAST, makeStreets, onStreets, streetShape, type Fixes, type Lanes } from './streets';

/** Um talhão com linhas, pronto para mostrar, contar e pintar. */
export type RowField = { set: RowSet; geometry: Polygon; rows: Row[]; stamp: string; kit?: ReturnType<typeof makeStreets> };
let book: RowField[] = [];
const cache = new Map<string, RowField>();
const NONE: Path[] = [];
/** Refaz só o talhão que mudou: a linha, a divisa ou a estrada. */
export function rowBook(d: Pick<Data, 'rows' | 'fields' | 'farms'>): RowField[] {
  return (d.rows ?? []).flatMap((set) => {
    const f = d.fields.find((x) => x.id === set.id && !x.arquivado), farm = f && d.farms.find((x) => x.id === f.farmId);
    if (!f || !farm || !set.l.length) return [];
    const route = farm.route ?? NONE, widths = route.map((l) => widthOf(farm, l)), stamp = `${JSON.stringify(set).length}:${hashOf(JSON.stringify(set.l))}|${set.dist}|${set.pes}|${set.volta ?? 0}|${hashOf(JSON.stringify(f.geometry))}|${hashOf(JSON.stringify(route) + widths.join())}`, old = cache.get(set.id);
    if (old?.stamp === stamp) return [old.set === set ? old : Object.assign(old, { set })];
    const made = { set, geometry: f.geometry, rows: finished(set, f.geometry, route, widths), stamp };
    cache.set(set.id, made);
    return [made];
  });
}
const hashOf = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
/** A pintura pergunta aqui se o talhão tem linhas. */
export const setBook = (b: RowField[]) => { book = b; };
const inRing = (r: Position[], [x, y]: Position) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** O talhão com linhas que está dentro deste contorno. O serviço guarda o contorno, e não o número. */
/** Quando cada serviço encerrado acabou. */
const ended = new Map<string, string>();
export const setEnded = (l: { id: string; status: string; fim_em?: string | null }[]) => { for (const s of l) if (s.status === 'feito' && s.fim_em) ended.set(s.id, s.fim_em); else ended.delete(s.id); };
export function rowsIn(contorno: Polygon, id = ''): RowField | undefined {
  const end = ended.get(id);
  return book.find((b) => { if (b.set.dist < LEAST || b.rows.length < 3 || (end && b.set.em && Date.parse(end) < Date.parse(b.set.em))) return false; const l = b.rows[b.rows.length >> 1].parts[0], { back } = plane(b.set.o), i = l.length >> 1, p: P = [(l[i - 1][0] + l[i][0]) / 2, (l[i - 1][1] + l[i][1]) / 2]; return inRing(contorno.coordinates[0], back(p)); });
}
/** Correções do Escritório, por serviço. */
let fixes: Record<string, Fixes> = {};
export const setFixes = (f: Record<string, Fixes>) => { fixes = { ...fixes, ...f }; };
export const fixesOf = (servico: string) => fixes[servico];
/** Põe o caminho de cada celular nas ruas. Os caminhos chegam em graus. */
export function lanesOf(b: RowField, folhas: { id: string; strokes: Position[][] }[], largura: number, fix?: Fixes): Lanes {
  const { to } = plane(b.set.o); b.kit ??= makeStreets(b.rows, b.set.dist);
  return onStreets(b.kit, b.set.dist, folhas.map((f) => ({ id: f.id, strokes: f.strokes.map((s) => s.map(to)) })), largura, fix);
}
/** Uma rua inteira em verde: a que o operador, ou o Escritório, está olhando. */
export function greenOf(b: RowField, k: number): Feature { b.kit ??= makeStreets(b.rows, b.set.dist); return { type: 'Feature', properties: { color: '#1fae4b', rua: k }, geometry: { type: 'MultiPolygon', coordinates: streetShape(b.kit, b.set.dist, k).map((r) => [toMapRing(b, r)]) } }; }
export const toMapRing = (b: RowField, r: P[]): Position[] => { const { back } = plane(b.set.o); return r.map(back); };

/** O número das linhas só aparece no talhão aberto: em todos ao mesmo tempo, suja a beirada. */
export const endsOf = (ends: Feature[], open: (string | null | undefined)[]) => ends.filter((e) => open.includes(e.properties!.id));
/** Para o mapa: uma linha por muda enfileirada, com o número nas pontas. */
export function rowFeatures(b: RowField[]): { lines: Feature[]; ends: Feature[] } {
  const lines: Feature[] = [], ends: Feature[] = [];
  for (const f of b) { const { back } = plane(f.set.o); for (const r of f.rows) { lines.push({ type: 'Feature', properties: { n: r.n, id: f.set.id, pes: f.set.pes }, geometry: { type: 'MultiLineString', coordinates: r.parts.map((l) => l.map(back)) } }); const a = r.parts[0][0]; ends.push({ type: 'Feature', properties: { t: String(r.n), id: f.set.id, five: r.n === 1 || r.n % 5 === 0 }, geometry: { type: 'Point', coordinates: back(a) } }); } }
  return { lines, ends };
}
export const summaryOf = (b: RowField) => totals(b.rows, b.set.pes);
export { metersOf };
