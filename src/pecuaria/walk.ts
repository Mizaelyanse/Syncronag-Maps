import type { Polygon, Position } from 'geojson';
import { inRing } from '../route';

/** Um lugar qualquer dentro da área. */
export function spotIn(p: Polygon, rnd = Math.random): Position {
  const ring = p.coordinates[0], xs = ring.map((c) => c[0]), ys = ring.map((c) => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  for (let i = 0; i < 80; i++) { const q: Position = [x0 + w * (0.08 + 0.84 * rnd()), y0 + h * (0.08 + 0.84 * rnd())]; if (inRing(q, ring)) return q; }
  return [ring.reduce((s, c) => s + c[0], 0) / ring.length, ring.reduce((s, c) => s + c[1], 0) / ring.length];
}
/** No máximo estes pontinhos: com mais, o mapa pesa no celular e não se vê diferença. */
export const MOST = 60;
const WALK = 10500, SPREAD = 4500, STAY = 1800;
/** Onde está cada animal em um instante do giro, e quanto aparece: longitude, latitude e opacidade. */
export function walkers(from: Polygon, to: Polygon, n: number, rnd = Math.random) {
  const all = Array.from({ length: Math.max(1, Math.min(n, MOST)) }, (_, i, l = Math.max(1, Math.min(n, MOST))) => ({ a: spotIn(from, rnd), b: spotIn(to, rnd), wait: 500 + (SPREAD * i) / l + rnd() * 350, pace: 0.86 + rnd() * 0.14, turn: rnd() * 6.3, side: (rnd() - 0.5) * 0.12 }));
  const time = 500 + SPREAD + 350 + WALK + STAY;
  return { time, at: (t: number): [number, number, number][] => all.map(({ a, b, wait, pace, turn, side }) => {
    const k = Math.min(1, Math.max(0, (t - wait) / (WALK * pace))), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, dx = b[0] - a[0], dy = b[1] - a[1], off = Math.sin(k * Math.PI) * side + Math.sin(k * 22 + turn) * 0.006 * Math.sin(k * Math.PI);
    return [a[0] + dx * e - dy * off, a[1] + dy * e + dx * off, Math.min(1, t / 400, (time - t) / 900)];
  }) };
}
