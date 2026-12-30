import type { Position } from 'geojson';

/** Ritmo do trator: quanto andou, em quanto tempo e a velocidade de agora. A parada não derruba a média. */
export type Pace = { /** Metros andando. */ m: number; /** Milissegundos andando. */ ms: number; /** Posições dos últimos segundos. */ near: { t: number; p: Position }[] };
/** Trecho gravado: início e fim em segundos, quantas posições, soma da precisão e em que traço da pintura está. */
export type Span = [number, number, number, number, number, /** 1: a pessoa tocou em Parar ali. O que vem depois não é falha. */ number?];
/** Mais devagar que isto, em metros por segundo, está parado. */
const MOVING = 0.4;
/** Sem posição por mais que isto, em segundos, o trecho acabou: o que falta aparece como não gravado. */
export const GAP = 60;
export const newPace = (): Pace => ({ m: 0, ms: 0, near: [] });
const dist = (a: Position, b: Position) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 110574);

/** Uma posição nova dentro do talhão. */
export function walk(w: Pace, t: number, p: Position): Pace {
  const last = w.near.at(-1), near = [...w.near.filter((x) => t - x.t <= 10000), { t, p }];
  if (!last || t <= last.t || t - last.t > 30000) return { ...w, near: [{ t, p }] };
  const d = dist(last.p, p), dt = t - last.t, v = d / (dt / 1000);
  return v >= MOVING && v < 25 ? { m: w.m + d, ms: w.ms + dt, near } : { ...w, near };
}
/** Velocidade de agora, em km/h, pelos últimos segundos. */
export function speed(w: Pace, now = Date.now()): number {
  const a = w.near[0], b = w.near.at(-1);
  if (!a || !b || b.t <= a.t || now - b.t > 15000) return 0;
  const v = dist(a.p, b.p) / ((b.t - a.t) / 1000);
  return v < MOVING ? 0 : Math.round(v * 36) / 10;
}
export const average = (w: Pick<Pace, 'm' | 'ms'>) => (w.ms > 20000 ? Math.round((w.m / (w.ms / 1000)) * 36) / 10 : 0);

/** Acrescenta uma posição ao trecho aberto, ou começa outro. */
export function mark(list: Span[], t: number, accuracy: number, stroke: number): Span[] {
  const s = Math.round(t / 1000), last = list.at(-1);
  if (last && last[4] === stroke && !last[5] && s - last[1] <= GAP) return [...list.slice(0, -1), [last[0], Math.max(last[1], s), last[2] + 1, last[3] + accuracy, stroke]];
  return [...list, [s, s, 1, accuracy, stroke]];
}
/** Parou porque quis: marca no último trecho. */
export const markStop = (list: Span[]): Span[] => (list.length ? [...list.slice(0, -1), [list.at(-1)![0], list.at(-1)![1], list.at(-1)![2], list.at(-1)![3], list.at(-1)![4], 1]] : list);
