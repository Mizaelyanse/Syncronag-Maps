import type { Polygon, Position } from 'geojson';
import { featureCollection, intersect, polygon } from '@turf/turf';
import { blank, closed, makeGrid, pixels, shape, stamp, unpack, type Grid, type Mask } from './paint';

/** Ponto em metros, contado do canto noroeste do talhão. */
type P = [number, number];
/** Uma pincelada: o meio do caminho, sem hora. */
export type Stroke = P[];
/** Tudo o que uma pessoa pintou. `old` são os quadradinhos de antes da 1.32. */
export type Paint = { strokes: Stroke[]; old: string; /** A folha: de qual celular veio. Só na memória. */ who?: string };
/** Marca de quem é a pintura que chegou do servidor. */
export const signed = (text: string, who: string) => (text.startsWith('L|') ? `${text}|${who}` : text);

export const toLocal = (g: Grid, p: Position): P => [(p[0] - g.west) * g.mx, (g.north - p[1]) * g.my];
export const toMap = (g: Grid, [x, y]: P): Position => [+(g.west + x / g.mx).toFixed(7), +(g.north - y / g.my).toFixed(7)];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const toLine = (p: P, a: P, b: P) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };

/** Acrescenta um trecho: continua a última pincelada, ou começa outra. */
export function extend(paint: Paint, a: P, b: P) {
  const s = paint.strokes.at(-1), end = s?.at(-1);
  if (s && end && dist(end, a) < 0.2) { if (dist(end, b) >= 0.8) s.push(b); return; }
  paint.strokes.push(dist(a, b) >= 0.2 ? [a, b] : [a]);
}

/** Tira o tremor do GPS: o que é quase reto fica reto. */
export function straighten(s: Stroke, slack: number): Stroke {
  if (s.length < 3) return s;
  const keep = new Uint8Array(s.length), todo: [number, number][] = [[0, s.length - 1]];
  keep[0] = keep[s.length - 1] = 1;
  while (todo.length) {
    const [i, j] = todo.pop()!;
    let far = slack, at = -1;
    for (let k = i + 1; k < j; k++) { const d = toLine(s[k], s[i], s[j]); if (d > far) { far = d; at = k; } }
    if (at > 0) { keep[at] = 1; todo.push([i, at], [at, j]); }
  }
  return s.filter((_, i) => keep[i]);
}
/** Quanto o caminho pode ser endireitado, conforme a largura. */
export const slackOf = (reach: number) => Math.max(0.5, Math.min(2.5, reach * 0.21));
/** Arredonda as curvas, sem mexer nas retas. */
export function curve(s: Stroke): Stroke {
  let out = s;
  for (let n = 0; n < 2 && out.length > 2; n++) {
    const next: Stroke = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1], p = out[i], b = out[i + 1], cut = (q: P): P => { const d = dist(p, q), t = Math.min(0.3, 12 / (d || 1)); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
      next.push(cut(a), cut(b));
    }
    next.push(out.at(-1)!);
    out = next;
  }
  return out;
}

/** Vira texto curto: cada ponto é a diferença para o anterior, em decímetros. */
export function write(paint: Paint): string {
  const bytes: number[] = [];
  const put = (v: number) => { let n = v < 0 ? -v * 2 - 1 : v * 2; for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) + 128); bytes.push(n); };
  let x = 0, y = 0;
  for (const s of paint.strokes) {
    put(s.length);
    for (const p of s) { const a = Math.round(p[0] * 10), b = Math.round(p[1] * 10); put(a - x); put(b - y); x = a; y = b; }
  }
  let t = '';
  for (const b of bytes) t += String.fromCharCode(b);
  return `L|${btoa(t)}|${paint.old}`;
}
export function readPaint(text: string): Paint {
  if (!text.startsWith('L|')) return { strokes: [], old: text };
  const [, lines, old = '', who] = text.split('|'), out: Stroke[] = [];
  let s = '';
  try { s = atob(lines); } catch { return { strokes: [], old }; }
  let i = 0, x = 0, y = 0;
  const take = () => { let n = 0, k = 1, b: number; do { b = s.charCodeAt(i++) || 0; n += (b & 127) * k; k *= 128; } while (b & 128 && i < s.length); return n % 2 ? -(n + 1) / 2 : n / 2; };
  while (i < s.length) { const n = take(), line: Stroke = []; for (let k = 0; k < n && i < s.length; k++) { x += take(); y += take(); line.push([x / 10, y / 10]); } if (line.length) out.push(line); }
  return { strokes: out, old, ...(who && { who }) };
}

/** Os quadradinhos cobertos: servem para a porcentagem e para achar as falhas. */
export function cover(g: Grid, area: Polygon, paints: Paint[], reach: number): Mask {
  const m = blank(g);
  for (const p of paints) {
    for (const s of p.strokes) for (let i = 0; i < s.length; i++) stamp(g, m, toMap(g, s[i]), toMap(g, s[Math.min(i + 1, s.length - 1)]), Math.max(reach, g.cell * 0.72));
    if (p.old) { const o = makeGrid(area, true), k = unpack(o, p.old); for (let i = 0; i < k.length; i++) if (k[i]) { const at = o.inside[i], c = toMap(o, [((at % o.cols) + 0.5) * o.cell, (Math.floor(at / o.cols) + 0.5) * o.cell]); stamp(g, m, c, c, o.cell * 0.6); } }
  }
  return m;
}
/** Porcentagem feita, com uma casa. Quando o quadradinho é maior que o implemento, a conta pelo comprimento não deixa exagerar. */
export function share(g: Grid, filled: Mask, paints: Paint[], reach: number): number {
  let n = 0, long = 0;
  for (const v of filled) n += v;
  const total = filled.length * g.cell ** 2 || 1;
  if (g.cell > reach && paints.every((p) => !p.old)) { for (const p of paints) for (const s of p.strokes) for (let i = 1; i < s.length; i++) long += dist(s[i - 1], s[i]); return Math.floor(Math.min(n * g.cell ** 2, long * 2 * reach) / total * 1000) / 10; }
  return filled.length ? Math.floor((n / filled.length) * 1000) / 10 : 0;
}

/** A faixa de um trecho reto, já com as pontas redondas. */
function band(a: P, b: P, r: number): P[] {
  const ROUND = r < 1.6 ? 8 : r < 4 ? 12 : 20; // faixa estreita não precisa de ponta tão redonda, e o celular desenha metade dos pontos
  const at = Math.atan2(b[1] - a[1], b[0] - a[0]), out: P[] = [];
  for (let i = 0; i <= ROUND / 2; i++) { const t = at + Math.PI / 2 + (i / (ROUND / 2)) * Math.PI; out.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]); }
  for (let i = 0; i <= ROUND / 2; i++) { const t = at - Math.PI / 2 + (i / (ROUND / 2)) * Math.PI; out.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]); }
  out.push(out[0]);
  return out;
}
/** O pedaço do talhão que cai dentro da faixa. A faixa não tem reentrância, então basta cortar o contorno por um lado dela de cada vez: centenas de vezes mais rápido que o recorte geral. */
function trim(field: P[], ring: P[]): P[] {
  let out = field.slice(0, -1);
  const turn = Math.sign(ring.reduce((s, p, i) => (i ? s + ring[i - 1][0] * p[1] - p[0] * ring[i - 1][1] : 0), 0));
  for (let i = 1; i < ring.length && out.length; i++) {
    const a = ring[i - 1], b = ring[i], side = (p: P) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * turn, next: P[] = [];
    let p = out[out.length - 1], d = side(p);
    for (const q of out) {
      const e = side(q);
      if (d >= 0 !== e >= 0) { const t = d / (d - e); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      if (e >= 0) next.push(q);
      p = q; d = e;
    }
    out = next;
  }
  return out.length > 2 ? [...out, out[0]] : [];
}
const crosses = (a: P, b: P, c: P, d: P) => { const o = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };

/** As pinceladas prontas para o mapa, recortadas na divisa. Trecho que não mudou não é recalculado. */
export function brush(g: Grid, area: Polygon, reach: number) {
  const rings = area.coordinates.map((r) => r.map((p) => toLocal(g, p))), whole = polygon(rings), done = new Map<string, Position[][][]>();
  const near = (a: P, b: P) => rings.some((r) => r.some((p, i) => i > 0 && (crosses(a, b, r[i - 1], p) || Math.min(toLine(a, r[i - 1], p), toLine(b, r[i - 1], p), toLine(p, a, b), toLine(r[i - 1], a, b)) <= reach + 0.1)));
  const inside = ([x, y]: P) => { let on = false; for (const r of rings) for (let i = 1; i < r.length; i++) { const p = r[i - 1], q = r[i]; if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) on = !on; } return on; };
  const piece = (a: P, b: P): Position[][][] => {
    const key = `${a[0].toFixed(1)},${a[1].toFixed(1)},${b[0].toFixed(1)},${b[1].toFixed(1)}`, old = done.get(key);
    if (old) return old;
    const ring = band(a, b, reach);
    let out: P[][][] = inside(a) ? [[ring]] : []; // longe da divisa: ou está todo dentro, ou todo fora
    if (near(a, b) && rings.length === 1) { const cut = trim(rings[0], ring); out = cut.length ? [[cut]] : []; }
    else if (near(a, b)) {
      try { const cut = intersect(featureCollection([whole, polygon([ring])])); out = !cut ? [] : ((cut.geometry.type === 'Polygon' ? [cut.geometry.coordinates] : cut.geometry.coordinates) as P[][][]); } catch { out = []; }
    }
    const map = out.map((p) => p.map((r) => r.map((q) => toMap(g, q))));
    if (done.size > 20000) done.clear();
    done.set(key, map);
    return map;
  };
  return (paints: Paint[], mask: Mask, filled: Mask): Position[][][] => {
    const out: Position[][][] = [];
    // as falhas pequenas, por baixo, para as pinceladas darem o acabamento
    const gap = blank(g);
    let any = false;
    for (let i = 0; i < gap.length; i++) if (filled[i] && !mask[i]) { any = true; for (const k of pixels(g, i)) if (filled[k]) gap[k] = 1; }
    if (any) out.push(...shape(g, gap));
    for (const p of paints) {
      if (p.old) { const o = makeGrid(area, true); out.push(...shape(o, closed(o, unpack(o, p.old)))); }
      for (const s of p.strokes) { const line = straighten(curve(straighten(s, slackOf(reach))), Math.max(0.12, reach * 0.06)); if (line.length === 1) out.push(...piece(line[0], line[0])); for (let i = 1; i < line.length; i++) out.push(...piece(line[i - 1], line[i])); }
    }
    return out;
  };
}
