import type { Polygon, Position } from 'geojson';
import type { Path } from '../types';

/** Ponto em metros, a leste e ao norte da origem. */
export type P = [number, number];
/** Como fica guardado: os pontos em centímetros, um a diferença do outro. Cada linha pode ter mais de um pedaço, quando o talhão faz uma volta. */
export type RowSet = {
  /** É o talhão. */ id: string; o: Position; dist: number; pes: number; angulo: number; /** Seguem a curva da 1ª linha. */ curva?: boolean; /** A primeira linha, para gerar de novo. */ b?: string; /** Carreador na volta, em metros, além do que a estrada já abre. */ volta?: number;
  l: { n: number; p: string; /** Mudada à mão. */ a?: 1 }[]; /** Como saiu ao gerar, para voltar ao original. Só das ajustadas. */ g?: Record<number, string>;
  /** Quando as linhas nasceram: serviço encerrado antes continua como foi pintado. */ em?: string;
};
/** Uma linha aberta para trabalhar. */
export type Row = { n: number; parts: P[][]; edited: boolean };

const MY = 110574, mxAt = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);
export const plane = (o: Position) => { const mx = mxAt(o[1]); return { to: (p: Position): P => [(p[0] - o[0]) * mx, (p[1] - o[1]) * MY], back: (p: P): Position => [+(o[0] + p[0] / mx).toFixed(7), +(o[1] + p[1] / MY).toFixed(7)] }; };
/** Vira texto curto: em cada pedaço, quantos pontos, e cada ponto é a diferença para o anterior, em centímetros. */
export function pack(parts: P[][]): string {
  let t = '', x = 0, y = 0;
  const put = (v: number) => { let n = v < 0 ? -v * 2 - 1 : v * 2; for (; n > 127; n = Math.floor(n / 128)) t += String.fromCharCode((n % 128) + 128); t += String.fromCharCode(n); };
  for (const p of parts) { put(p.length); for (const [a, b] of p) { const c = Math.round(a * 100), d = Math.round(b * 100); put(c - x); put(d - y); x = c; y = d; } }
  return btoa(t);
}
export function unpack(text: string): P[][] {
  const out: P[][] = [];
  let s = '', i = 0, x = 0, y = 0;
  try { s = atob(text); } catch { return out; }
  const take = () => { let n = 0, k = 1, b: number; do { b = s.charCodeAt(i++) || 0; n += (b & 127) * k; k *= 128; } while (b & 128 && i < s.length); return n % 2 ? -(n + 1) / 2 : n / 2; };
  while (i < s.length) { const n = take(), l: P[] = []; for (let k = 0; k < n && i < s.length; k++) { x += take(); y += take(); l.push([x / 100, y / 100]); } if (l.length > 1) out.push(l); }
  return out;
}
export const openRows = (s: RowSet): Row[] => s.l.map((r) => ({ n: r.n, parts: unpack(r.p), edited: !!r.a }));

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]], len = (a: P) => Math.hypot(a[0], a[1]), gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]), mixP = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const lengthOf = (l: P[]) => { let n = 0; for (let i = 1; i < l.length; i++) n += gap(l[i - 1], l[i]); return n; };
/** Distância de um ponto a um trecho, e onde cai nele. */
export const near = (p: P, a: P, b: P): { d: number; t: number } => { const d = sub(b, a), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return { d: gap(p, mixP(a, b, t)), t }; };
const toLine = (p: P, l: P[]) => { let m = Infinity; for (let i = 1; i < l.length; i++) m = Math.min(m, near(p, l[i - 1], l[i]).d); return m; };

/** Pontos a cada `step` metros, com as pontas. */
export function spaced(l: P[], step: number): P[] {
  const out: P[] = [l[0]];
  let left = step;
  for (let i = 1; i < l.length; i++) { const d = gap(l[i - 1], l[i]); let at = left; while (at < d) { out.push(mixP(l[i - 1], l[i], at / d)); at += step; } left = at - d; }
  if (gap(out[out.length - 1], l[l.length - 1]) > 0.05) out.push(l[l.length - 1]);
  return out;
}
/** Tira os pontos que não mudam a linha. */
export function slim(l: P[], slack = 0.08): P[] {
  if (l.length < 3) return l;
  const keep = new Uint8Array(l.length), todo: [number, number][] = [[0, l.length - 1]];
  keep[0] = keep[l.length - 1] = 1;
  while (todo.length) { const [i, j] = todo.pop()!; let far = slack, at = -1; for (let k = i + 1; k < j; k++) { const { d } = near(l[k], l[i], l[j]); if (d > far) { far = d; at = k; } } if (at > 0) { keep[at] = 1; todo.push([i, at], [at, j]); } }
  return l.filter((_, i) => keep[i]);
}
/** Ângulo do norte, em graus, de 0 a 180. */
export const angleOf = (l: P[]) => { const d = sub(l[l.length - 1], l[0]), a = (Math.atan2(d[0], d[1]) * 180) / Math.PI; return Math.round((((a % 180) + 180) % 180) * 10) / 10 % 180; };

const inside = (rings: P[][], [x, y]: P) => { let on = false; for (const r of rings) for (let i = 1; i < r.length; i++) { const p = r[i - 1], q = r[i]; if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) on = !on; } return on; };
/** Os pedaços da linha que caem dentro do talhão. */
export function clip(l: P[], rings: P[][]): P[][] {
  const out: P[][] = [];
  let now: P[] = [];
  const end = () => { if (now.length > 1 && lengthOf(now) > 0.5) out.push(now); now = []; };
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], d = sub(b, a), cuts = [0, 1];
    for (const r of rings) for (let k = 1; k < r.length; k++) { const p = r[k - 1], e = sub(r[k], p), det = d[0] * e[1] - d[1] * e[0]; if (Math.abs(det) < 1e-9) continue; const w = sub(p, a), t = (w[0] * e[1] - w[1] * e[0]) / det, u = (w[0] * d[1] - w[1] * d[0]) / det; if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t); }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) { if (cuts[k] - cuts[k - 1] < 1e-9) continue; if (inside(rings, mixP(a, b, (cuts[k] + cuts[k - 1]) / 2))) { const s = mixP(a, b, cuts[k - 1]), t = mixP(a, b, cuts[k]); if (!now.length || gap(now[now.length - 1], s) > 0.02) { end(); now = [s]; } now.push(t); } else end(); }
  }
  end();
  return out;
}

/** Uma estrada por onde a linha não passa: a linha do meio, e até onde vai para cada lado. */
export type Road = { line: P[]; reach: number };
/** Folga entre a muda e o carreador, em metros. */
export const SLACK = 0.8;
/** Abre os carreadores: o que fica a menos de `reach` da estrada sai. */
export function cutRoads(parts: P[][], roads: Road[]): P[][] {
  if (!roads.length) return parts;
  const segs = roads.flatMap((r) => r.line.slice(1).map((b, i) => { const a = r.line[i]; return { a, b, r: r.reach, w: Math.min(a[0], b[0]) - r.reach, e: Math.max(a[0], b[0]) + r.reach, s: Math.min(a[1], b[1]) - r.reach, n: Math.max(a[1], b[1]) + r.reach }; }));
  const out: P[][] = [];
  for (const l of parts) {
    let now: P[] = [];
    const end = () => { if (now.length > 1 && lengthOf(now) > 0.5) out.push(now); now = []; };
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], gone: [number, number][] = [], w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]), s = Math.min(a[1], b[1]), n = Math.max(a[1], b[1]);
      for (const g of segs) {
        if (g.w > e || g.e < w || g.s > n || g.n < s) continue;
        // a distância entre os dois trechos desce até um ponto e volta a subir: acha o fundo, e depois as duas beiradas
        const f = (t: number) => near(mixP(a, b, t), g.a, g.b).d - g.r;
        let lo = 0, hi = 1;
        for (let k = 0; k < 40; k++) { const x = lo + (hi - lo) / 3, y = hi - (hi - lo) / 3; if (f(x) <= f(y)) hi = y; else lo = x; }
        const m = (lo + hi) / 2;
        if (f(m) >= 0) continue;
        const edge = (from: number, to: number) => { if (f(to) < 0) return to; let x = from, y = to; for (let k = 0; k < 30; k++) { const c = (x + y) / 2; if (f(c) < 0) x = c; else y = c; } return x; };
        gone.push([edge(m, 0), edge(m, 1)]);
      }
      gone.sort((x, y) => x[0] - y[0]);
      let at = 0;
      const keep = (t0: number, t1: number) => { if (t1 - t0 < 1e-9) return; const p = mixP(a, b, t0), q = mixP(a, b, t1); if (!now.length || gap(now[now.length - 1], p) > 0.02) { end(); now = [p]; } now.push(q); };
      for (const [x, y] of gone) { if (x > at) keep(at, x); if (y > at) { if (y > x) end(); at = Math.max(at, y); } }
      keep(at, 1);
    }
    end();
  }
  return out;
}

/** Uma linha igual, `d` metros para o lado. Curva fechada demais não dobra em cima dela mesma. */
export function beside(base: P[], d: number): P[] {
  if (!d) return base;
  const out: P[] = [];
  for (let i = 0; i < base.length; i++) {
    const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)], v = sub(b, a), n = len(v) || 1, p: P = [base[i][0] + (v[1] / n) * d, base[i][1] - (v[0] / n) * d];
    if (toLine(p, base) >= Math.abs(d) - 0.05 - Math.abs(d) * 0.004) out.push(p);
  }
  return out;
}
const reachOf = (rings: P[][]) => Math.max(...rings[0].map((p) => len(p))) * 2 + 50;

/**
 * Todas as linhas do talhão, lado a lado, a partir da primeira. Sempre dentro da divisa.
 * `base` reta vale pelo ângulo; com curva, as outras acompanham.
 */
export function generate(rings: P[][], base: P[], dist: number, curved: boolean): Row[] {
  const far = reachOf(rings), a = base[0], z = base[base.length - 1];
  let first: P[];
  if (!curved || base.length < 3) { const v = sub(z, a), n = len(v) || 1, u: P = [v[0] / n, v[1] / n]; first = [[a[0] - u[0] * far, a[1] - u[1] * far], [a[0] + u[0] * far, a[1] + u[1] * far]]; }
  else {
    // um ponto a cada 4 m, amaciado, e as pontas seguem reto até sair do talhão
    let l = spaced(base, 4);
    for (let k = 0; k < 3; k++) l = l.map((p, i) => (i && i < l.length - 1 ? [(l[i - 1][0] + p[0] * 2 + l[i + 1][0]) / 4, (l[i - 1][1] + p[1] * 2 + l[i + 1][1]) / 4] : p));
    const out = (p: P, q: P): P => { const v = sub(p, q), n = len(v) || 1; return [p[0] + (v[0] / n) * far, p[1] + (v[1] / n) * far]; }, back = Math.min(3, l.length - 1);
    first = [out(l[0], l[back]), ...l, out(l[l.length - 1], l[l.length - 1 - back])];
  }
  const lines = new Map<number, P[][]>(), most = Math.ceil(far / dist);
  for (const side of [1, -1]) for (let k = side === 1 ? 0 : 1, none = 0; k <= most && none < 60; k++) { const l = beside(first, k * side * dist), parts = l.length > 1 ? clip(l, rings).map((x) => slim(x)) : []; if (parts.length) { lines.set(k * side, parts); none = 0; } else none++; }
  // a número 1 é a mais a oeste; em linha deitada, a mais ao norte
  const keys = [...lines.keys()].sort((x, y) => x - y), mid = (k: number) => lines.get(k)![0][0];
  if (keys.length > 1) { const p = mid(keys[0]), q = mid(keys[keys.length - 1]); if (Math.abs(q[0] - p[0]) >= Math.abs(q[1] - p[1]) ? q[0] < p[0] : q[1] > p[1]) keys.reverse(); }
  return keys.map((k, i) => ({ n: i + 1, parts: lines.get(k)!, edited: false }));
}
/** Uma reta que passa no meio do talhão, no ângulo pedido. */
export const straightAt = (rings: P[][], angle: number): P[] => { const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]), c: P = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], r = (angle * Math.PI) / 180, u: P = [Math.sin(r), Math.cos(r)]; return [[c[0] - u[0] * 100, c[1] - u[1] * 100], [c[0] + u[0] * 100, c[1] + u[1] * 100]]; };

export const plants = (parts: P[][], pes: number) => parts.reduce((n, l) => n + (pes > 0 ? Math.floor(lengthOf(l) / pes + 1e-6) + 1 : 0), 0);
export const metersOf = (parts: P[][]) => parts.reduce((n, l) => n + lengthOf(l), 0);
/** Com qual linha cada uma cruza. Só olha as vizinhas de perto. */
export function crossings(rows: Row[]): Map<number, number> {
  const out = new Map<number, number>(), o = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), hit = (a: P, b: P, c: P, d: P) => o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
  const box = (r: Row) => { const f = r.parts.flat(); return [Math.min(...f.map((p) => p[0])), Math.max(...f.map((p) => p[0])), Math.min(...f.map((p) => p[1])), Math.max(...f.map((p) => p[1]))]; };
  // as geradas nunca se cruzam: só se olha a partir das mexidas
  const boxes = rows.map(box);
  rows.forEach((r, i) => { if (!r.edited) return; for (let j = 0; j < rows.length; j++) { if (j === i || boxes[i][0] > boxes[j][1] || boxes[i][1] < boxes[j][0] || boxes[i][2] > boxes[j][3] || boxes[i][3] < boxes[j][2]) continue; const s = rows[j]; if (r.parts.some((l) => l.some((p, x) => x > 0 && s.parts.some((k) => k.some((q, y) => y > 0 && hit(l[x - 1], p, k[y - 1], q)))))) { if (!out.has(r.n)) out.set(r.n, s.n); if (!out.has(s.n)) out.set(s.n, r.n); } } });
  return out;
}

/** Estradas perto do talhão, em metros. `volta`: carreador em toda a borda. */
export function roadsOf(o: Position, field: Polygon, route: Path[], widths: number[], volta = 0): Road[] {
  const { to } = plane(o), xs = field.coordinates[0].map((p) => to(p)), w = Math.min(...xs.map((p) => p[0])) - 40, e = Math.max(...xs.map((p) => p[0])) + 40, s = Math.min(...xs.map((p) => p[1])) - 40, n = Math.max(...xs.map((p) => p[1])) + 40;
  const roads = route.map((l, i) => ({ line: l.map(to), reach: (widths[i] ?? 4) / 2 + SLACK })).filter((r) => r.line.some((p, i) => { const q = r.line[Math.max(0, i - 1)]; return Math.max(p[0], q[0]) > w && Math.min(p[0], q[0]) < e && Math.max(p[1], q[1]) > s && Math.min(p[1], q[1]) < n; }));
  return volta > 0 ? [...roads, ...field.coordinates.map((r) => ({ line: r.map(to), reach: volta }))] : roads;
}
/** As linhas prontas para mostrar e contar: dentro da divisa de hoje, e paradas nos carreadores. */
export function finished(set: RowSet, field: Polygon, route: Path[], widths: number[]): Row[] {
  const { to } = plane(set.o), rings = field.coordinates.map((r) => r.map(to)), roads = roadsOf(set.o, field, route, widths, set.volta ?? 0);
  return openRows(set).map((r) => ({ ...r, parts: cutRoads(r.parts.flatMap((l) => clip(l, rings)), roads) })).filter((r) => r.parts.length);
}
export const totals = (rows: Row[], pes: number) => { let m = 0, n = 0; for (const r of rows) { m += metersOf(r.parts); n += plants(r.parts, pes); } return { rows: rows.length, meters: m, plants: n }; };

/** Os quadradinhos de uma linha: os pontos dela, ou alguns a mais quando é quase reta, para ter onde pegar. */
export function handles(l: P[]): P[] {
  if (l.length >= 4) return l;
  const step = Math.max(12, lengthOf(l) / 3), out: P[] = [l[0]];
  for (let i = 1; i < l.length; i++) { const n = Math.max(1, Math.round(gap(l[i - 1], l[i]) / step)); for (let k = 1; k <= n; k++) out.push(k === n ? l[i] : mixP(l[i - 1], l[i], k / n)); }
  return out;
}
/** Quem foi pego em cada linha escolhida: o pedaço e o ponto. As linhas quase retas ganham os quadradinhos. */
export type Grab = { rows: Row[]; at: Map<number, { part: number; i: number }>; last: boolean };
export function grab(rows: Row[], chosen: Set<number>, from: P, how: 'ponto' | 'final'): Grab | null {
  const full = rows.map((r) => (chosen.has(r.n) ? { ...r, parts: r.parts.map(handles) } : r)), at: Grab['at'] = new Map();
  let lead: { d: number; n: number; part: number; i: number } | null = null;
  for (const r of full) if (chosen.has(r.n)) r.parts.forEach((l, part) => l.forEach((p, i) => { const d = gap(p, from); if (!lead || d < lead.d) lead = { d, n: r.n, part, i }; }));
  const g = lead as { d: number; n: number; part: number; i: number } | null;
  if (!g) return null;
  const own = full.find((r) => r.n === g.n)!.parts[g.part], frac = g.i / Math.max(1, own.length - 1), v = sub(own[own.length - 1], own[0]);
  for (const r of full) {
    if (!chosen.has(r.n)) continue;
    // o pedaço mais perto, e nele o ponto na mesma altura da linha
    let part = 0, best = Infinity;
    r.parts.forEach((l, k) => { const d = toLine(from, l); if (d < best) { best = d; part = k; } });
    const l = r.parts[part], w = sub(l[l.length - 1], l[0]), same = v[0] * w[0] + v[1] * w[1] >= 0;
    at.set(r.n, { part, i: Math.round((same ? frac : 1 - frac) * (l.length - 1)) });
  }
  if (how === 'final') { const last = frac >= 0.5; for (const r of full) { const x = at.get(r.n); if (!x) continue; const l = r.parts[x.part], w = sub(l[l.length - 1], l[0]), same = v[0] * w[0] + v[1] * w[1] >= 0; x.i = last === same ? l.length - 1 : 0; } }
  return { rows: full, at, last: frac >= 0.5 };
}
/** Puxa o que foi pego, todas juntas. No final, a linha se curva cada vez mais até a ponta. */
export function pull(g: Grab, by: P, how: 'ponto' | 'final'): Row[] {
  return g.rows.map((r) => {
    const x = g.at.get(r.n);
    if (!x) return r;
    const parts = r.parts.map((l, k) => {
      if (k !== x.part) return l;
      if (how === 'ponto') return l.map((p, i): P => (i === x.i ? [p[0] + by[0], p[1] + by[1]] : p));
      const total = lengthOf(l), last = x.i > 0, s = spaced(l, Math.max(4, total / 24)), bend = Math.min(total * 0.4, 60);
      let run = 0;
      const along = s.map((p, i) => (i ? (run += gap(s[i - 1], p)) : 0));
      return slim(s.map((p, i): P => { const q = last ? total - along[i] : along[i], t = Math.max(0, 1 - q / bend); return [p[0] + by[0] * t * t, p[1] + by[1] * t * t]; }), 0.05);
    });
    return { ...r, parts, edited: true };
  });
}
/** Linha puxada para fora volta a parar na divisa. */
export const held = (rows: Row[], rings: P[][]): Row[] => rows.map((r) => { if (!r.edited) return r; const parts = r.parts.flatMap((l) => clip(l, rings)); return parts.length ? { ...r, parts } : r; });
/** Gira a primeira linha para o ângulo pedido, em volta do meio dela. */
export function turned(l: P[], angle: number): P[] { const a = ((angle - angleOf(l)) * Math.PI) / 180, m = mixP(l[0], l[l.length - 1], 0.5), c = Math.cos(-a), s = Math.sin(-a); return l.map(([x, y]): P => [m[0] + (x - m[0]) * c - (y - m[1]) * s, m[1] + (x - m[0]) * s + (y - m[1]) * c]); }
/** O lado mais comprido do talhão: por onde quase sempre se planta. */
export function longSide(rings: P[][]): number { const turn = new Map<number, number>(); for (let i = 1; i < rings[0].length; i++) { const l = [rings[0][i - 1], rings[0][i]] as P[], a = Math.round(angleOf(l) / 6) % 30; turn.set(a, (turn.get(a) ?? 0) + lengthOf(l)); } let best = 0, at = 0; for (const [a, n] of turn) if (n > best) { best = n; at = a; } const own = rings[0].slice(1).map((p, i) => [rings[0][i], p] as P[]).filter((l) => Math.round(angleOf(l) / 6) % 30 === at).sort((x, y) => lengthOf(y) - lengthOf(x))[0]; return own ? angleOf(own) : 0; }
/** A passada mais comprida de um trator, sem as manobras: serve de primeira linha. */
export function longestPass(strokes: P[][]): P[] | null {
  let best: P[] | null = null, long = 25;
  for (const s of strokes) { if (s.length < 2) continue; const pts = spaced(s, 5); let from = 0; for (let i = 2; i <= pts.length; i++) { const v = i < pts.length ? sub(pts[i], pts[i - 1]) : null, w = sub(pts[i - 1], pts[Math.max(from, i - 4)]); if (!v || (i - from > 3 && v[0] * w[0] + v[1] * w[1] < 0.75 * len(v) * len(w))) { const l = pts.slice(from, i), n = lengthOf(l); if (n > long) { long = n; best = l; } from = i - 1; } } }
  return best && slim(best, 0.8);
}
/** Põe um ponto onde tocou, nas escolhidas. */
export const addPoint = (rows: Row[], chosen: Set<number>, at: P): Row[] => rows.map((r) => { if (!chosen.has(r.n)) return r; let best = { d: Infinity, part: 0, i: 1, t: 0 }; r.parts.forEach((l, part) => { for (let i = 1; i < l.length; i++) { const x = near(at, l[i - 1], l[i]); if (x.d < best.d) best = { d: x.d, part, i, t: x.t }; } }); return { ...r, edited: true, parts: r.parts.map((l, k) => (k === best.part && best.t > 0.01 && best.t < 0.99 ? [...l.slice(0, best.i), mixP(l[best.i - 1], l[best.i], best.t), ...l.slice(best.i)] : l)) }; });
/** Tira o ponto mais perto. A linha nunca fica com menos de dois. */
export const dropPoint = (rows: Row[], chosen: Set<number>, at: P): Row[] => rows.map((r) => { if (!chosen.has(r.n)) return r; let best = { d: Infinity, part: -1, i: 0 }; r.parts.forEach((l, part) => { if (l.length > 2) l.forEach((p, i) => { const d = gap(p, at); if (d < best.d) best = { d, part, i }; }); }); return best.part < 0 ? r : { ...r, edited: true, parts: r.parts.map((l, k) => (k === best.part ? l.filter((_, i) => i !== best.i) : l)) }; });
/** A linha mais perto de um ponto, até `most` metros. */
export function nearestRow(rows: Row[], p: P, most: number): number | null { let best = most, n: number | null = null; for (const r of rows) for (const l of r.parts) { const d = toLine(p, l); if (d < best) { best = d; n = r.n; } } return n; }
export function keep(set: Omit<RowSet, 'l' | 'g'>, base: P[], rows: Row[], made: Row[]): RowSet {
  const g = Object.fromEntries(rows.filter((r) => r.edited).flatMap((r) => { const m = made.find((x) => x.n === r.n); return m ? [[r.n, pack(m.parts)]] : []; }));
  return { ...set, b: pack([base]), l: rows.map((r) => ({ n: r.n, p: pack(r.parts), ...(r.edited && { a: 1 as const }) })), ...(Object.keys(g).length && { g }) };
}
