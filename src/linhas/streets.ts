import type { P, Row } from './rows';
import { lengthOf, near, spaced } from './rows';

/**
 * A rua certa. O GPS do celular erra alguns metros, e a lavoura não sai do lugar: cada passada inteira vai para a rua de que ficou mais perto, na média.
 * A rua `k` fica entre a linha `k` e a `k + 1`. Atravessar as linhas, ou manobrar na ponta, não trava.
 */
export type Street = { k: number; /** Metros de rua. */ meters: number; /** Quanto foi feito, de 0 a 1. */ done: number; /** Na dúvida: pinta mais claro, para conferir. */ doubt: boolean; /** Marcada pelo Escritório. */ by?: boolean };
export type Lanes = { streets: Street[]; percent: number; /** Faixas feitas, em metros: certas e em dúvida. */ sure: P[][]; unsure: P[][]; /** O que não é passada: pinta como sempre. */ loose: P[][]; /** As passadas, na ordem. */ went: { k: number; doubt: boolean; /** De qual celular. */ who: string; /** Metros andados até ela começar. */ m: number; /** Metros dela. */ long: number; /** Quantas ruas o operador disse que o GPS está para o lado. */ shift: number }[] };
/** O que o Escritório corrigiu, e quantas ruas cada folha estava para o lado. `folha@340`: dali em diante, aos 340 m, porque o operador disse a rua. */
export type Fixes = { marcas?: Record<number, boolean>; desvios?: Record<string, number> };
/** Mais apertado que isto, o celular sozinho não garante a rua. */
export const LEAST = 3;
/** Pesos medidos com passadas simuladas: erro da passada anterior, erro puro, rua já feita, salto de rua, e quanto o erro novo conta. */
export const TUNE = { a: 0.35, b: 0.45, c: 2, d: 0.1, e: 0.5 };
const STEP = 2, TURN = Math.cos((28 * Math.PI) / 180);

type Seg = { a: P; b: P; n: number; /** Metros da linha até o começo do trecho. */ s: number; /** Qual pedaço da linha. */ part: number; u: P };
/** As linhas em quadrados de 20 m, para achar a mais perto sem olhar todas. */
export function makeStreets(rows: Row[], dist: number) {
  const CELL = 20, grid = new Map<string, Seg[]>(), long = new Map<number, number>(), of = new Map(rows.map((r) => [r.n, r]));
  for (const r of rows) {
    let s = 0;
    for (const [part, l] of r.parts.entries()) for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, seg: Seg = { a, b, n: r.n, s, part, u: [(b[0] - a[0]) / d, (b[1] - a[1]) / d] };
      s += d;
      const pad = dist * 1.6;
      for (let x = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); x <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); x++) for (let y = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); y <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); y++) {
        // linha comprida e torta passa por poucos quadrados: só os que ela toca
        const c: P = [(x + 0.5) * CELL, (y + 0.5) * CELL]; if (near(c, a, b).d > CELL * 0.71 + pad) continue;
        const k = `${x},${y}`, g = grid.get(k); g ? g.push(seg) : grid.set(k, [seg]);
      }
    }
    long.set(r.n, s);
  }
  // para que lado da linha, olhando no sentido dela, os números sobem
  const up = new Map<number, number>();
  for (const r of rows) { const o = of.get(r.n + 1) ?? of.get(r.n - 1), l = r.parts[0]; if (!o || l.length < 2) { up.set(r.n, 1); continue; } const m: P = [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2]; let best = Infinity, side = 1; for (const q of o.parts) for (let i = 1; i < q.length; i++) { const x = near(m, q[i - 1], q[i]); if (x.d < best) { best = x.d; const c: P = [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * x.t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * x.t]; side = Math.sign((l[1][0] - l[0][0]) * (c[1] - l[0][1]) - (l[1][1] - l[0][1]) * (c[0] - l[0][0])) || 1; } } up.set(r.n, o.n > r.n ? side : -side); }
  /** Em que altura das linhas este ponto está: 4,5 é o meio da rua 4. */
  type Spot = { u: number; n: number; s: number; part: number };
  const place = (p: P, dir?: P): Spot | null => {
    let best = Infinity, out: Spot | null = null;
    for (const g of grid.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? []) {
      if (dir && Math.abs(dir[0] * g.u[0] + dir[1] * g.u[1]) < TURN) continue;
      const x = near(p, g.a, g.b);
      if (x.d >= best || x.d > dist * 1.5) continue;
      best = x.d;
      const side = Math.sign((g.b[0] - g.a[0]) * (p[1] - g.a[1]) - (g.b[1] - g.a[1]) * (p[0] - g.a[0])) || 1;
      out = { u: g.n + side * up.get(g.n)! * Math.min(x.d / dist, 1.5), n: g.n, s: g.s + x.t * Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), part: g.part };
    }
    return out;
  };
  const last = rows.length ? rows[rows.length - 1].n : 0, streets = rows.filter((r) => of.has(r.n + 1)).map((r) => ({ k: r.n, meters: Math.max(long.get(r.n)!, 0.1) }));

  /** Cada passada de um caminho, e o que ficou solto antes dela. */
  function passes(stroke: P[]) {
    type Pass = { at: P[]; u: number[]; /** Metros do risco até aqui. */ m: number; part: number; /** Solto entre a passada anterior e esta. */ gap: P[] };
    const pts = spaced(stroke, STEP), out: Pass[] = [], loose: P[][] = [];
    let now: Pass | null = null, free: P[] = [];
    const end = () => {
      if (!now) return;
      const p = now, z = out[out.length - 1]; now = null;
      if (p.at.length < 5) { free.push(...p.at); return; }
      // entre duas linhas de café não se troca de rua no meio: o que parece troca, no mesmo sentido e sem sair da linha, é o GPS balançando
      const a = z && way(z.at), b = way(p.at);
      if (z && a && z.part === p.part && a[0] * b[0] + a[1] * b[1] > 0.8 && free.length * STEP < 40 && Math.abs(median(z.u.slice(-15)) - median(p.u.slice(0, 15))) < 1.6 && free.every((q) => { const x = place(q); return x && Math.abs(x.u - median(z.u.slice(-15))) < 2; })) { z.at.push(...free, ...p.at); z.u.push(...p.u); free = []; return; }
      if (free.length > 1) loose.push(free);
      p.gap = free; free = []; out.push(p);
    };
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = pts.length > 1 ? place(pts[i], [(b[0] - a[0]) / d, (b[1] - a[1]) / d]) : null;
      if (!x) { end(); free.push(pts[i]); continue; }
      // foi para outra rua sem parar: é outra passada
      if (now && (now.part !== x.part || Math.abs(x.u - median(now.u.slice(-12))) > 0.85)) end();
      now ??= { at: [], u: [], m: i * STEP, part: x.part, gap: [] };
      now.at.push(pts[i]); now.u.push(x.u);
    }
    end(); if (free.length > 1) loose.push(free);
    return { out, loose };
  }
  return { streets, last, place, passes, of, long };
}
const way = (l: P[]): P => { const d: P = [l[l.length - 1][0] - l[0][0], l[l.length - 1][1] - l[0][1]], n = Math.hypot(d[0], d[1]) || 1; return [d[0] / n, d[1] / n]; };
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Os trechos de uma linha entre duas medidas, em metros do começo dela. */
function slice(r: Row, from: number, to: number): P[][] {
  const out: P[][] = [];
  let s = 0;
  for (const l of r.parts) { const now: P[] = []; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), x = Math.max(0, (from - s) / d), y = Math.min(1, (to - s) / d); if (y > x) { if (!now.length) now.push([a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x]); now.push([a[0] + (b[0] - a[0]) * y, a[1] + (b[1] - a[1]) * y]); } s += d; } if (now.length > 1) out.push(now); }
  return out;
}
/** Quanto a pintura para antes da linha de café, em metros: a linha fica à vista. */
const EDGE = (dist: number) => Math.min(0.5, dist * 0.12);
/** A faixa da rua, da linha `k` até a vizinha, sem encostar em nenhuma das duas. */
function band(l: P[], side: number, w: number): P[] {
  const e = EDGE(w), at = (x: number) => l.map((p, i): P => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / d) * side * x, p[1] + ((b[0] - a[0]) / d) * side * x]; }), near = at(e);
  return [...near, ...at(w - e).reverse(), near[0]];
}
/** O desenho de um pedaço da rua `k`, em metros do começo dela. */
export function streetShape(kit: ReturnType<typeof makeStreets>, dist: number, k: number, from = 0, to = Infinity): P[][] {
  const row = kit.of.get(k), next = kit.of.get(k + 1);
  if (!row || !next) return [];
  return slice(row, from, to).map((l) => {
    const c = l[l.length >> 1], e = l[(l.length >> 1) - 1] ?? l[0]; let side = 1, best = Infinity;
    for (const q of next.parts) for (let i = 1; i < q.length; i++) { const z = near(c, q[i - 1], q[i]); if (z.d < best) { best = z.d; const t: P = [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * z.t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * z.t]; side = Math.sign((c[0] - e[0]) * (t[1] - e[1]) - (c[1] - e[1]) * (t[0] - e[0])) || 1; } }
    return band(l, side, dist);
  });
}
/** Onde um caminho passa ao longo da linha, em metros do começo dela. */
function reach(r: Row, pts: P[], far: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const q of pts) { let s = 0, best = far, at = -1; for (const l of r.parts) for (let i = 1; i < l.length; i++) { const d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]), z = near(q, l[i - 1], l[i]); if (z.d < best) { best = z.d; at = s + z.t * d; } s += d; } if (at >= 0) { lo = Math.min(lo, at); hi = Math.max(hi, at); } }
  return [lo, hi];
}

/** Toda a pintura de um serviço, posta nas ruas. `folhas`: o caminho de cada celular. `largura`: o implemento largo faz mais de uma rua por vez. */
export function onStreets(kit: ReturnType<typeof makeStreets>, dist: number, folhas: { id: string; strokes: P[][] }[], largura: number, fix: Fixes = {}): Lanes {
  const lanes = Math.max(1, Math.round(largura / dist)), done = new Map<number, { ivs: [number, number][]; doubt: boolean }>(), bits = new Map<number, [number, number][]>(), loose: P[][] = [], went: Lanes['went'] = [];
  const meters = new Map(kit.streets.map((s) => [s.k, s.meters]));
  /** O que atravessa ou começa torto também pinta, cada pedaço dentro da rua em que caiu. Só fora das linhas é que pinta solto. */
  const scatter = (l: P[]) => {
    let out: P[] = [], k = -1, on: P[] = [];
    const end = () => { if (on.length) { const [lo, hi] = reach(kit.of.get(k)!, on, dist * 1.6), w = Math.min(largura, dist) / 2; if (hi >= lo) bits.set(k, [...(bits.get(k) ?? []), [Math.max(0, lo - w), Math.min(meters.get(k)!, hi + w)]]); } on = []; k = -1; };
    for (const p of l) { const x = kit.place(p), at = x ? Math.floor(x.u) : -1; if (!x || !meters.has(at)) { end(); out.push(p); continue; } if (out.length) { loose.push(out); out = []; } if (at !== k) { end(); k = at; } on.push(p); }
    end(); if (out.length) loose.push(out);
  };
  for (const f of folhas) {
    /** O que o operador respondeu, na ordem em que andou. */
    const said = Object.entries(fix.desvios ?? {}).filter(([k]) => k.startsWith(`${f.id}@`)).map(([k, v]) => ({ m: +k.slice(f.id.length + 1), shift: v })).sort((a, b) => a.m - b.m);
    let before: number | null = null, slip = 0, walked = 0;
    for (const stroke of f.strokes) {
      if (stroke.length < 2) { loose.push(stroke); continue; }
      const { out, loose: free } = kit.passes(stroke), start = walked; walked += lengthOf(stroke);
      free.forEach(scatter);
      for (const p of out) {
        const m = Math.round(start + p.m), told = said.filter((x) => x.m <= m + 15).at(-1), sure = !!told && Math.abs(told.m - m) <= 15, shift = told?.shift ?? fix.desvios?.[f.id] ?? 0;
        const c = median(p.u) - 0.5 + shift, half = (lanes - 1) / 2;
        // o erro do GPS muda devagar: a passada seguinte costuma errar parecido. Rua já feita, ou longe da anterior, pesa contra
        const mid = lanes % 2 ? 0 : 0.5, full = (x: number) => (done.get(x)?.ivs.reduce((n, i) => n + i[1] - i[0], 0) ?? 0) > (meters.get(x) ?? 1) * 0.6;
        const cost = (x: number) => { const e = c - x - mid; return ((e - slip) / TUNE.a) ** 2 + (e / TUNE.b) ** 2 + (full(x) ? TUNE.c : 0) + (before === null ? 0 : Math.min(3, Math.max(0, Math.abs(x - before) - 1)) * TUNE.d) + (meters.has(x) ? 0 : 3); };
        // ele disse a rua: vale o que ele disse, e o erro do GPS ali passa a ser conhecido
        const near3 = [Math.floor(c - mid) - 1, Math.floor(c - mid), Math.floor(c - mid) + 1, Math.floor(c - mid) + 2].map((x) => [cost(x), x]).sort((x, y) => x[0] - y[0]), k = near3[0][1], long = p.at.length * STEP;
        const doubt = !sure && (near3[1][0] - near3[0][0] < 1.5 || Math.abs(c - k - mid) > 0.75);
        // passada curta diz pouco sobre o erro
        const e = c - k - mid, weight = sure ? 1 : long > 40 ? TUNE.e : TUNE.e / 3; slip = slip * (1 - weight) + e * weight; went.push({ k, doubt, who: f.id, m, long, shift });
        before = k;
        const pts = p.at.filter((_, i) => i % 3 === 0 || i === p.at.length - 1), wide = Math.max(...p.u) - Math.min(...p.u); let drawn = false;
        for (let x = Math.ceil(k - half - 0.01); x <= Math.floor(k + half + (lanes % 2 ? 0 : 0.5) + 0.01); x++) {
          const row = kit.of.get(x); if (!row || !meters.has(x)) continue;
          // todos os pontos contam: com o GPS longe da linha, só as pontas deixavam meia rua sem pintar
          const [lo, hi] = reach(row, pts, dist * (Math.abs(shift) + half + 2.2 + wide));
          if (hi - lo < 4) continue;
          drawn = true;
          const o = done.get(x); if (o) { o.ivs.push([lo, hi]); o.doubt &&= doubt; } else done.set(x, { ivs: [[lo, hi]], doubt });
        }
        if (!drawn) scatter(p.at);
      }
    }
  }
  const sure: P[][] = [], unsure: P[][] = [], out: Street[] = [];
  let all = 0, made = 0;
  for (const { k, meters: m } of kit.streets) {
    const d = done.get(k), mark = fix.marcas?.[k], ivs: [number, number][] = [];
    if (mark === true) ivs.push([0, m]);
    else if (mark !== false) for (const [a, b] of [...(d?.ivs ?? []), ...(bits.get(k) ?? [])].sort((x, y) => x[0] - y[0])) { const z = ivs[ivs.length - 1]; if (z && a - z[1] < (d ? 12 : 2)) z[1] = Math.max(z[1], b); else ivs.push([a, b]); }
    // a cabeceira é onde ele manobra: 6 metros nas pontas não contam como falta
    for (const v of ivs) { if (v[0] < 6) v[0] = 0; if (m - v[1] < 6) v[1] = m; }
    const n = Math.min(m, ivs.reduce((x, v) => x + v[1] - v[0], 0)), doubt = mark === undefined && !!d?.doubt && n > 0;
    all += m; made += n;
    out.push({ k, meters: m, done: n / m, doubt, ...(mark !== undefined && { by: true }) });
    if (!ivs.length) continue;
    for (const [a, b] of ivs) (doubt ? unsure : sure).push(...streetShape(kit, dist, k, a, b));
  }
  return { streets: out, percent: all ? Math.floor((made / all) * 1000) / 10 : 0, sure, unsure, loose, went };
}
export const streetsDone = (l: Pick<Lanes, 'streets'>) => l.streets.filter((s) => s.done >= 0.9).length;
export { lengthOf };
