import type { Polygon, Position } from 'geojson';

/** O talhão visto como quadradinhos. É refeito igual em qualquer aparelho a partir do contorno guardado no serviço. */
export type Grid = { cell: number; cols: number; rows: number; west: number; north: number; mx: number; my: number; /** Posição de cada quadradinho de dentro. */ inside: Uint32Array; /** De volta: 0 é fora, n é o n-ésimo de dentro. */ index: Uint32Array };
/** Um byte por quadradinho de dentro. */
export type Mask = Uint8Array;

const inRing = (r: Position[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
};
export const within = (g: Polygon, [x, y]: Position) => inRing(g.coordinates[0], x, y) && !g.coordinates.slice(1).some((h) => inRing(h, x, y));

export function makeGrid(g: Polygon, /** Como era até a 1.31, para abrir o que foi guardado assim. */ old = false): Grid {
  const xs = g.coordinates[0].map((p) => p[0]), ys = g.coordinates[0].map((p) => p[1]);
  const west = Math.min(...xs), north = Math.max(...ys), mid = (north + Math.min(...ys)) / 2;
  const my = 110574, mx = 111320 * Math.cos((mid * Math.PI) / 180), w = (Math.max(...xs) - west) * mx, h = (north - Math.min(...ys)) * my;
  const size = (r: Position[]) => Math.abs(r.reduce((s, p, i) => (i ? s + (r[i - 1][0] - west) * (p[1] - north) - (p[0] - west) * (r[i - 1][1] - north) : 0), 0) / 2) * mx * my;
  // talhão grande usa quadradinho maior: o celular simples precisa dar conta. O comprido e torto não paga pelo vazio em volta
  const fit = old ? (w * h) / 90000 : Math.max(size(g.coordinates[0]) / 120000, (w * h) / 2000000);
  const cell = Math.max(2.5, Math.ceil(Math.sqrt(fit) * 2) / 2), cols = Math.max(1, Math.ceil(w / cell)), rows = Math.max(1, Math.ceil(h / cell));
  const index = new Uint32Array(cols * rows), list: number[] = [], edges = g.coordinates.flatMap((r) => r.slice(1).map((p, i) => [r[i], p]));
  for (let r = 0; r < rows; r++) {
    // onde a linha do meio desta fileira corta o contorno: entre um corte e outro é dentro
    const y = north - ((r + 0.5) * cell) / my, cuts = edges.filter(([a, b]) => a[1] > y !== b[1] > y).map(([a, b]) => ((((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] - west) * mx) / cell - 0.5).sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let c = Math.max(0, Math.ceil(cuts[k])); c < Math.min(cols, cuts[k + 1]); c++) { list.push(r * cols + c); index[r * cols + c] = list.length; }
  }
  return { cell, cols, rows, west, north, mx, my, inside: Uint32Array.from(list), index };
}
/** Um quadradinho de dentro e os vizinhos, também de dentro. */
export const pixels = (g: Grid, i: number) => { const at = g.inside[i], c = at % g.cols, out = [i]; for (const n of [c ? at - 1 : -1, c < g.cols - 1 ? at + 1 : -1, at - g.cols, at + g.cols]) if (n >= 0 && n < g.index.length && g.index[n]) out.push(g.index[n] - 1); return out; };
export const blank = (g: Grid): Mask => new Uint8Array(g.inside.length);

/** Quanto pinta para cada lado: a largura do implemento, mais 3 m de folga do GPS ao todo. Em implemento estreito, no máximo 90% a mais. */
export const reachOf = (width: number) => (width + Math.min(3, width * 0.9)) / 2;

/** Pinta o caminho de `a` até `b`. Devolve se algo mudou. */
export function stamp(g: Grid, m: Mask, a: Position, b: Position, reach: number): boolean {
  const p = (q: Position) => [((q[0] - g.west) * g.mx) / g.cell - 0.5, ((g.north - q[1]) * g.my) / g.cell - 0.5];
  const [ax, ay] = p(a), [bx, by] = p(b), r = reach / g.cell, dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
  let changed = false;
  for (let y = Math.max(0, Math.ceil(Math.min(ay, by) - r)); y <= Math.min(g.rows - 1, Math.floor(Math.max(ay, by) + r)); y++)
    for (let x = Math.max(0, Math.ceil(Math.min(ax, bx) - r)); x <= Math.min(g.cols - 1, Math.floor(Math.max(ax, bx) + r)); x++) {
      const at = g.index[y * g.cols + x];
      if (!at || m[at - 1]) continue;
      const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0, ex = x - ax - t * dx, ey = y - ay - t * dy;
      if (ex * ex + ey * ey <= r * r) { m[at - 1] = 1; changed = true; }
    }
  return changed;
}

/** Fecha as falhas pequenas, que são erro do GPS. Falha grande fica: é pedaço que não foi feito. */
export function closed(g: Grid, m: Mask, limit = 400): Mask {
  const out = m.slice(), seen = new Uint8Array(m.length), most = limit / (g.cell * g.cell);
  for (let s = 0; s < m.length; s++) {
    if (m[s] || seen[s]) continue;
    const hole = [s];
    seen[s] = 1;
    for (let i = 0; i < hole.length; i++) {
      const at = g.inside[hole[i]], c = at % g.cols;
      for (const n of [c ? at - 1 : -1, c < g.cols - 1 ? at + 1 : -1, at - g.cols, at + g.cols]) {
        const k = n < 0 || n >= g.index.length ? 0 : g.index[n];
        if (k && !m[k - 1] && !seen[k - 1]) { seen[k - 1] = 1; hole.push(k - 1); }
      }
    }
    if (hole.length <= most && hole.length < m.length) for (const k of hole) out[k] = 1;
  }
  return out;
}
export const percent = (m: Mask) => { let n = 0; for (const v of m) n += v; return m.length ? Math.floor((n / m.length) * 100) : 0; };
export const join = (a: Mask, b: Mask): Mask => { const o = a.slice(); for (let i = 0; i < b.length && i < o.length; i++) if (b[i]) o[i] = 1; return o; };

/** Vira texto curto: o tamanho de cada trecho pintado e não pintado, um depois do outro. */
export function pack(m: Mask): string {
  const bytes: number[] = [];
  for (let i = 0, v = 0; i < m.length; v ^= 1) {
    let n = 0;
    while (i < m.length && m[i] === v) { n++; i++; }
    for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) + 128);
    bytes.push(n);
  }
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
export function unpack(g: Grid, text: string): Mask {
  const m = blank(g);
  let s = '';
  try { s = atob(text); } catch { return m; }
  for (let i = 0, at = 0, v = 0; i < s.length && at < m.length; v ^= 1) {
    let n = 0, k = 1, b: number;
    do { b = s.charCodeAt(i++); n += (b & 127) * k; k *= 128; } while (b & 128 && i < s.length);
    if (v) m.fill(1, at, at + n);
    at += n;
  }
  return m;
}

/** Os pedaços pintados como desenho do mapa. Faixas iguais em linhas seguidas viram um retângulo só. */
export function shape(g: Grid, m: Mask): Position[][][] {
  const out: Position[][][] = [], lng = (c: number) => +(g.west + (c * g.cell) / g.mx).toFixed(7), lat = (r: number) => +(g.north - (r * g.cell) / g.my).toFixed(7);
  let open = new Map<string, [number, number, number]>();
  const put = ([c0, c1, r0]: [number, number, number], r1: number) => { const w = lng(c0), e = lng(c1), n = lat(r0), s = lat(r1); out.push([[[w, n], [w, s], [e, s], [e, n], [w, n]]]); };
  for (let r = 0; r <= g.rows; r++) {
    const now = new Map<string, [number, number, number]>();
    for (let c = 0; r < g.rows && c < g.cols; c++) {
      const on = (x: number) => { const k = g.index[r * g.cols + x]; return !!k && !!m[k - 1]; };
      if (!on(c)) continue;
      const from = c;
      while (c < g.cols && on(c)) c++;
      const key = `${from}|${c}`, old = open.get(key);
      now.set(key, old ?? [from, c, r]);
      open.delete(key);
    }
    for (const v of open.values()) put(v, r);
    open = now;
  }
  return out;
}

/** Distância até a borda do talhão, em metros. Zero para quem está dentro. */
export function away(g: Polygon, p: Position): number {
  if (within(g, p)) return 0;
  const mx = 111320 * Math.cos((p[1] * Math.PI) / 180), my = 110574, r = g.coordinates[0];
  let best = Infinity;
  for (let i = 1; i < r.length; i++) {
    const ax = (r[i - 1][0] - p[0]) * mx, ay = (r[i - 1][1] - p[1]) * my, dx = (r[i][0] - r[i - 1][0]) * mx, dy = (r[i][1] - r[i - 1][1]) * my;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

/** No começo, com uma casa: em talhão grande, 0% parece que travou. */
export const pct = (n: number) => (n > 0 && n < 10 && !Number.isInteger(n) ? `${(Math.floor(n * 10) / 10).toFixed(1).replace('.', ',')}%` : `${Math.floor(n)}%`);
