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

/** Prepara linhas importadas (GPS costuma ter pontos demais) e liga as que se cruzam ou quase se tocam. */
export function buildRoute(lines: Path[]): Path[] {
  let out = lines
    .map((coordinates) => simplify({ type: 'LineString', coordinates }, { tolerance: 0.000015, highQuality: true }).coordinates.map(round).filter((p, i, a) => !i || key(p) !== key(a[i - 1])))
    .filter((p) => p.length > 1);
  // pontas a menos de 8 m de outra linha encostam nela
  out = out.map((path, i) => {
    const others = out.filter((_, j) => j !== i);
    const fix = (p: Position) => { const n = nearest(others, p); return n && n.dist > 0 && n.dist < 8 ? n.point : p; };
    return [fix(path[0]), ...path.slice(1, -1), fix(path[path.length - 1])];
  });
  const cuts = new Map<string, { t: number; p: Position }[]>();
  const add = (l: number, s: number, t: number, p: Position) => cuts.set(`${l}:${s}`, [...(cuts.get(`${l}:${s}`) ?? []), { t, p }]);
  const segs = out.flatMap((path, l) => path.slice(1).map((b, s) => ({ l, s, a: path[s], b })));
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const x = segs[i], y = segs[j];
    if (Math.max(x.a[0], x.b[0]) < Math.min(y.a[0], y.b[0]) || Math.max(y.a[0], y.b[0]) < Math.min(x.a[0], x.b[0])
      || Math.max(x.a[1], x.b[1]) < Math.min(y.a[1], y.b[1]) || Math.max(y.a[1], y.b[1]) < Math.min(x.a[1], x.b[1])) continue;
    const m = meet(x.a, x.b, y.a, y.b);
    if (!m) continue;
    const p = mix(x.a, x.b, m.t);
    add(x.l, x.s, m.t, p);
    add(y.l, y.s, m.u, p);
  }
  return out.map((path, l) => path.flatMap((p, s) => [p, ...(cuts.get(`${l}:${s}`) ?? []).sort((a, b) => a.t - b.t).map((c) => c.p)]).filter((p, i, a) => !i || key(p) !== key(a[i - 1])));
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

function inRing(p: Position, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
