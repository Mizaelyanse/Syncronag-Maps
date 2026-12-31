import type { Feature, Polygon, Position } from 'geojson';
import type { Place } from './types';

/** Rede de energia: uma linha, e não uma área. Fica guardada como um contorno que vai e volta pelo mesmo caminho, para a versão antiga do aplicativo continuar abrindo o mapa. */
export const POWER = 'energia';
export const isPower = (p: Pick<Place, 'type' | 'geometry'>) => p.type === POWER && p.geometry.type === 'Polygon';
export const fold = (l: Position[]): Polygon => ({ type: 'Polygon', coordinates: [[...l, ...l.slice(0, -1).reverse()].map((p) => [+p[0].toFixed(7), +p[1].toFixed(7)])] });
const same = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1];
const unfold = (r: Position[]) => (r.length >= 3 && r.length % 2 === 1 && r.every((p, i) => same(p, r[r.length - 1 - i])) ? r.slice(0, (r.length + 1) / 2) : null);

type P = [number, number];
const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const long = (l: P[]) => l.slice(1).reduce((n, p, i) => n + gap(l[i], p), 0);
/** O ponto a uma parte do caminho, de 0 a 1. */
const along = (l: P[], t: number): P => { let left = long(l) * t; for (let i = 1; i < l.length; i++) { const d = gap(l[i - 1], l[i]); if (left <= d || i === l.length - 1) { const k = d ? Math.min(1, left / d) : 0; return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k]; } left -= d; } return l[l.length - 1]; };

/** O caminho da rede. A faixa comprida e fina, desenhada antes de existir a linha, vira a linha do meio dela. Nulo: é uma área de verdade, como uma subestação. */
export function powerLine(g: Polygon): Position[] | null {
  const ring = g.coordinates[0], own = unfold(ring);
  if (own) return own;
  const [x, y] = ring[0], my = 110574, mx = 111320 * Math.cos((y * Math.PI) / 180), pts = ring.slice(0, -1).map((p): P => [(p[0] - x) * mx, (p[1] - y) * my]), n = pts.length, all = [...pts, pts[0]];
  const round = long(all), area = Math.abs(all.slice(1).reduce((s, p, i) => s + all[i][0] * p[1] - p[0] * all[i][1], 0)) / 2, width = (2 * area) / (round || 1);
  if (n < 4 || width * 20 > round) return null;
  let a = 0, b = 0, far = -1;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = gap(pts[i], pts[j]); if (d > far) { far = d; a = i; b = j; } }
  // os dois lados da faixa, de uma ponta à outra; a linha passa no meio
  const go = pts.slice(a, b + 1), back = [...pts.slice(b), ...pts.slice(0, a + 1)].reverse(), steps = Math.max(go.length, back.length) * 2, out: P[] = [];
  for (let i = 0; i <= steps; i++) { const p = along(go, i / steps), q = along(back, i / steps); out.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); }
  // tira os pontos que quase não mudam a linha
  const keep = new Set([0, out.length - 1]), todo: [number, number][] = [[0, out.length - 1]];
  while (todo.length) { const [i, j] = todo.pop()!, u = out[i], v = out[j], d = gap(u, v) || 1; let most = 0.8, at = -1; for (let k = i + 1; k < j; k++) { const e = Math.abs((v[0] - u[0]) * (out[k][1] - u[1]) - (v[1] - u[1]) * (out[k][0] - u[0])) / d; if (e > most) { most = e; at = k; } } if (at > 0) { keep.add(at); todo.push([i, at], [at, j]); } }
  const line = out.filter((_, i) => keep.has(i));
  return line.map((p) => [+(x + p[0] / mx).toFixed(7), +(y + p[1] / my).toFixed(7)]);
}
/** O caminho de um local de energia. Nulo: é área, ou não é energia. */
export const wireOf = (p: Pick<Place, 'type' | 'geometry' | 'forma'>): Position[] | null => (isPower(p) && p.forma !== 'area' ? powerLine(p.geometry as Polygon) : null);
/** Para o mapa: a linha, ou a área de painel e transformador. */
export const powerFeatures = (places: Place[], selectedId: string | null): Feature[] => places.filter(isPower).map((p) => { const l = wireOf(p); return { type: 'Feature', properties: { id: p.id, area: !l, selected: p.id === selectedId }, geometry: l ? { type: 'LineString', coordinates: l } : p.geometry }; });
