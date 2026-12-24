import type { Position } from 'geojson';
import { simplify } from '@turf/turf';
import type { Path } from './types';

// Contas em metros num plano local: precisão de sobra para o tamanho de uma fazenda.
const KY = 110574;
const kx = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
type XY = [number, number];
const flat = (o: Position) => {
  const k = kx(o[1]);
  return (p: Position): XY => [(p[0] - o[0]) * k, (p[1] - o[1]) * KY];
};
const key = (p: Position) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;
const round = (p: Position): Position => [+p[0].toFixed(7), +p[1].toFixed(7)];
const mix = (a: Position, b: Position, t: number): Position => round([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);

export const meters = (a: Position, b: Position) => Math.hypot(...flat(a)(b));
export const pathLength = (path: Path) => path.reduce((s, p, i) => (i ? s + meters(path[i - 1], p) : 0), 0);
export const routeLength = (route: Path[] = []) => route.reduce((s, p) => s + pathLength(p), 0);
export const formatMeters = (m: number) => (m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);

export type Near = { line: number; seg: number; t: number; point: Position; dist: number };

/** Ponto do trajeto mais perto de `p`. */
export function nearest(route: Path[], p: Position): Near | null {
  const f = flat(p);
  let best: Near | null = null;
  route.forEach((path, line) => {
    for (let seg = 0; seg < path.length - 1; seg++) {
      const a = f(path[seg]), b = f(path[seg + 1]);
      const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
      const t = len ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy) / len)) : 0;
      const dist = Math.hypot(a[0] + dx * t, a[1] + dy * t);
      if (!best || dist < best.dist) best = { line, seg, t, dist, point: t === 0 ? path[seg] : t === 1 ? path[seg + 1] : mix(path[seg], path[seg + 1], t) };
    }
  });
  return best;
}

/** Onde os segmentos se encontram, em fração de cada um. */
function meet(a: Position, b: Position, c: Position, d: Position): { t: number; u: number } | null {
  const f = flat(a), B = f(b), C = f(c), D = f(d);
  const ex = D[0] - C[0], ey = D[1] - C[1], den = B[0] * ey - B[1] * ex;
  if (Math.abs(den) < 1e-9) return null;
  const t = (C[0] * ey - C[1] * ex) / den, u = (C[0] * B[1] - C[1] * B[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

/** Por que o próximo trecho (do fim de `path` até `to`) não pode ser feito, ou null se pode. */
export function blocked(route: Path[], path: Path, to: Position): string | null {
  const from = path[path.length - 1];
  const len = meters(from, to);
  if (len < 0.3) return 'curto';
  const inside = (t: number) => t * len > 0.3 && (1 - t) * len > 0.3;
  for (const line of route) for (let i = 0; i < line.length - 1; i++) {
    const m = meet(from, to, line[i], line[i + 1]);
    if (m && inside(m.t)) return 'O trajeto não pode cruzar a linha vermelha. Clique em cima dela para conectar.';
  }
  for (let i = 0; i < path.length - 2; i++) {
    const m = meet(from, to, path[i], path[i + 1]);
    if (m && m.t * len > 0.3) return 'O trajeto não pode cruzar ele mesmo.';
  }
  const mid = nearest(route, mix(from, to, 0.5));
  const ends = [nearest(route, from), nearest(route, to)];
  if (mid && mid.dist < 0.3 && ends.every((e) => e && e.dist < 0.3)) return 'Já existe trajeto neste trecho.';
  return null;
}

/** Cria um vértice no trajeto em cada ponto de `points` que toca nele, para as linhas ficarem ligadas. */
function joinAt(route: Path[], points: Position[]): Path[] {
  const out = route.map((p) => [...p]);
  for (const p of points) {
    const n = nearest(out, p);
    if (n && n.dist < 0.3 && key(out[n.line][n.seg]) !== key(p) && key(out[n.line][n.seg + 1]) !== key(p)) out[n.line].splice(n.seg + 1, 0, round(p));
  }
  return out;
}

export const addPath = (route: Path[] = [], path: Path): Path[] => [...joinAt(route, path), path.map(round)];

/** Tira um segmento. Os dois lados da linha continuam. */
export function removeSegment(route: Path[], line: number, seg: number): Path[] {
  return route.flatMap((p, i) => (i === line ? [p.slice(0, seg + 1), p.slice(seg + 1)].filter((x) => x.length > 1) : [p]));
}

const NEAR = 8; // mesma estrada: o GPS erra alguns metros
const REACH = 25; // início e fim do percurso encostam na linha até esta distância
const thin = (path: Path): Path => simplify({ type: 'LineString', coordinates: path }, { tolerance: 0.000025, highQuality: true }).coordinates.map(round);

function dense(path: Path, step: number): Path {
  return path.flatMap((p, i) => {
    if (!i) return [p];
    const n = Math.max(1, Math.ceil(meters(path[i - 1], p) / step));
    return Array.from({ length: n }, (_, k) => (k === n - 1 ? p : mix(path[i - 1], p, (k + 1) / n)));
  });
}

/** Junta um percurso ao trajeto. Onde passa por cima do que já existe não duplica; onde encosta ou cruza, liga. */
function mergeTrack(base: Path[], track: Path): { route: Path[]; touched: boolean; added: boolean } {
  let out = base, touched = false, added = false;
  const commit = (piece: Path) => {
    if (piece.length < 2 || pathLength(piece) < 5) return;
    out = [...joinAt(out, [piece[0], piece[piece.length - 1]]), thin(piece)];
    added = true;
  };
  const points = dense(track, 6);
  let piece: Path = [], anchor: Position | null = null;
  points.forEach((p, i) => {
    const n = nearest(out, p);
    if (n && n.dist < (i === 0 ? REACH : NEAR)) {
      touched = true;
      if (piece.length) commit([...piece, n.point]);
      piece = i === 0 && n.dist > NEAR ? [n.point, p] : [];
      anchor = n.point;
      return;
    }
    if (!piece.length && anchor) piece = [anchor];
    // voltou a passar pelo próprio percurso, fora os últimos metros
    let back = 0, k = piece.length - 1;
    while (k > 0 && back < 40) { back += meters(piece[k], piece[k - 1]); k--; }
    const own = k > 0 ? nearest([piece.slice(0, k + 1)], p) : null;
    if (own && own.dist < NEAR) {
      commit([...piece.slice(0, own.seg + 1), own.point].filter((q, x, a) => !x || key(q) !== key(a[x - 1])));
      commit([own.point, ...piece.slice(own.seg + 1), own.point].filter((q, x, a) => !x || key(q) !== key(a[x - 1])));
      piece = [];
      anchor = own.point;
      return;
    }
    piece.push(round(p));
  });
  if (piece.length) {
    const end = nearest(out, piece[piece.length - 1]);
    if (end && end.dist < REACH && pathLength(piece) > REACH) { piece.push(end.point); touched = true; }
    commit(piece);
  }
  return { route: out, touched, added };
}

/**
 * Junta percursos gravados ou importados num trajeto só.
 * `gap`: maior distância entre um percurso e o resto, quando ele não encosta. Com `link`, liga em linha reta.
 */
export function mergeTracks(base: Path[], tracks: Path[], link = false): { route: Path[]; gap: number; added: boolean } {
  let route = base, gap = 0, added = false;
  for (const track of tracks) {
    if (track.length < 2) continue;
    const before = route;
    const m = mergeTrack(before, track);
    route = m.route;
    added ||= m.added;
    if (!m.added || m.touched || !before.length) continue;
    const fresh = route.slice(before.length);
    let best: { p: Position; n: Near } | null = null;
    for (const p of fresh.flat()) { const n = nearest(before, p)!; if (!best || n.dist < best.n.dist) best = { p, n }; }
    gap = Math.max(gap, best!.n.dist);
    if (link) route = [...joinAt(route, [best!.n.point]), [best!.p, best!.n.point]];
  }
  return { route, gap, added };
}

export type Guide = { path: Path; remaining: number; off: number; gap: number };

/**
 * Caminho pelo trajeto entre a posição e um talhão.
 * `off`: distância até a linha. `gap`: do fim do caminho até o talhão, quando o trajeto não chega nele.
 */
export function guideTo(route: Path[], from: Position, ring: Position[]): Guide | null {
  const step = Math.max(20, routeLength(route) / 3000);
  const nodes: Position[] = [], index = new Map<string, number>(), links: { to: number; m: number }[][] = [];
  const node = (p: Position) => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) { i = nodes.length; index.set(k, i); nodes.push(p); links.push([]); }
    return i;
  };
  const link = (a: Position, b: Position) => {
    const i = node(a), j = node(b), m = meters(a, b);
    links[i].push({ to: j, m });
    links[j].push({ to: i, m });
  };
  const start = nearest(route, from);
  if (!start) return null;
  for (const path of joinAt(route, [start.point])) for (let i = 1; i < path.length; i++) {
    const n = Math.max(1, Math.ceil(meters(path[i - 1], path[i]) / step));
    let last = path[i - 1];
    for (let k = 1; k <= n; k++) {
      const p = k === n ? path[i] : mix(path[i - 1], path[i], k / n);
      link(last, p);
      last = p;
    }
  }
  const first = nodes.reduce((b, p, i) => (meters(p, start.point) < meters(nodes[b], start.point) ? i : b), 0);
  const cost = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false);
  cost[first] = 0;
  for (;;) {
    let at = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] < cost[at])) at = i;
    if (at < 0) break;
    done[at] = true;
    for (const l of links[at]) if (cost[at] + l.m < cost[l.to]) { cost[l.to] = cost[at] + l.m; prev[l.to] = at; }
  }
  const gapOf = (p: Position) => (inRing(p, ring) ? 0 : nearest([ring], p)!.dist);
  const gaps = nodes.map((p, i) => (done[i] ? gapOf(p) : Infinity));
  const min = Math.min(...gaps);
  let end = first;
  for (let i = 0, best = Infinity; i < nodes.length; i++) if (gaps[i] <= min + 15 && cost[i] < best) { best = cost[i]; end = i; }
  const path: Path = [];
  for (let i = end; i >= 0; i = prev[i]) path.unshift(nodes[i]);
  return { path, remaining: cost[end], off: start.dist, gap: gaps[end] };
}

export function inRing(p: Position, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
