import { PAPER_BRAND, paperName } from '../paperBrand';
import type { Polygon, Position } from 'geojson';
import { fitLabel } from '../label';
import type { RowField } from '../linhas/book';
import { lengthOf, plane, type P } from '../linhas/rows';
import { wireOf } from '../power';
import { isEdge } from '../placeTypes';
import type { Field, Path, Place } from '../types';

/** Tudo o que a folha mostra. Só texto pronto e desenho: nada de custo. */
export type PlantaInput = {
  field: Field; farm: string; season: string; ha: number; crop?: string; /** Linhas da tabela, já escritas. */ facts: [string, string][];
  rows?: RowField; route: Path[]; widths: number[]; others: Field[]; places: Place[]; /** Dia da folha. */ day: string;
};
const SCALES = [250, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 12500, 15000, 20000, 25000, 40000, 50000];
const n = (v: number, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const esc = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const within = (rings: P[][], [x, y]: P) => { let c = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** 50°30'15,5"O */
export const dms = (v: number, plus: string, minus: string) => { const t = Math.round(Math.abs(v) * 36000), s = t % 600; return `${Math.floor(t / 36000)}°${String(Math.floor((t % 36000) / 600)).padStart(2, '0')}'${(s / 10).toFixed(1).padStart(4, '0').replace('.', ',')}"${v < 0 ? minus : plus}`; };
/** Nomes curtos, para a legenda em duas colunas. */
const SHORT: Record<string, string> = { 'Estrada e carreador': 'Carreador', 'Divisa da propriedade': 'Divisa', 'Vértice, com a medida do lado': 'Vértice e medida', 'Talhões vizinhos': 'Vizinhos' };
const FONT = 'Inter, Arial, Helvetica, sans-serif';
/** Largura aproximada de um texto, em mm, para não encavalar. */
const wide = (t: string, size: number) => t.length * size * 0.56;

const rose = (x: number, y: number, r: number) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#fff" stroke="#222" stroke-width=".35"/><circle r="${r * 0.78}" fill="none" stroke="#222" stroke-width=".18"/>${Array.from({ length: 36 }, (_, i) => `<path d="M0 ${-r * 0.78}V${-r * (i % 9 ? 0.86 : 0.94)}" transform="rotate(${i * 10})" stroke="#222" stroke-width=".18"/>`).join('')}${[0, 90, 180, 270].map((a) => `<g transform="rotate(${a})"><path d="M0 ${-r * 0.72}L${r * 0.15} ${-r * 0.15}L0 0Z" fill="${a ? '#222' : '#c02318'}"/><path d="M0 ${-r * 0.72}L${-r * 0.15} ${-r * 0.15}L0 0Z" fill="#fff" stroke="#222" stroke-width=".2"/></g>`).join('')}${([['N', 0, -r - 1.2, 5], ['S', 0, r + 4, 4], ['L', r + 2.8, 1.4, 4], ['O', -r - 3, 1.4, 4]] as const).map(([t, a, b, z]) => `<text x="${a}" y="${b}" font-size="${z}" font-weight="700" text-anchor="middle" fill="${t === 'N' ? '#c02318' : '#222'}">${t}</text>`).join('')}</g>`;

/** Medidas do quadro do desenho, em mm. */
const W = 200, H = 184, LEFT = 13.5, TOP = 14, SIDE = 222, SIDE_W = 67;

/** A planta de um talhão em uma folha A4 deitada, em SVG: 1 mm no papel vale `scale` milímetros no campo. */
export function plantaSheet(i: PlantaInput): { svg: string; scale: number; perimeter: number } {
  const g = i.field.geometry, o = g.coordinates[0][0], { to } = plane(o), rings = g.coordinates.map((r) => r.map(to)), ring = rings[0], xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, scale = SCALES.find((s) => ((x1 - x0) * 1000) / s <= W - 34 && ((y1 - y0) * 1000) / s <= H - 34) ?? 100000, k = 1000 / scale;
  const X = (p: P) => W / 2 + (p[0] - cx) * k, Y = (p: P) => H / 2 - (p[1] - cy) * k, f = (v: number) => v.toFixed(2), path = (l: P[], z = false) => l.map((p, a) => `${a ? 'L' : 'M'}${f(X(p))} ${f(Y(p))}`).join('') + (z ? 'Z' : '');
  const shown = (l: P[]) => l.some((p, a) => { const q = l[Math.max(0, a - 1)]; return Math.max(X(p), X(q)) > 0 && Math.min(X(p), X(q)) < W && Math.max(Y(p), Y(q)) > 0 && Math.min(Y(p), Y(q)) < H; });
  const boxes: [number, number, number, number][] = [], taken = (x: number, y: number, w: number, h: number) => x - w / 2 < 1 || x + w / 2 > W - 1 || y - h / 2 < 1 || y + h / 2 > H - 1 || boxes.some((b) => Math.abs(b[0] - x) < (b[2] + w) / 2 && Math.abs(b[1] - y) < (b[3] + h) / 2), hold = (x: number, y: number, w: number, h: number) => boxes.push([x, y, w, h]);
  const halo = 'stroke="#fff" stroke-width=".9" stroke-linejoin="round" paint-order="stroke"', legend: [string, string][] = [['<rect width="9" height="4" fill="#efe6d8" stroke="#111" stroke-width=".6"/>', 'Limite do talhão']];
  // a barra da escala tem lugar certo: nada escreve por cima
  const unit = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => v * k * 4 > 40) ?? 1000, bw = unit * k; hold(4 + (bw * 4 + 14) / 2, H - 8, bw * 4 + 16, 14);

  let m = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  // em volta: vizinhos, mata e água, apagados para o talhão aparecer
  const near = i.others.map((x) => ({ x, r: x.geometry.coordinates.map((r) => r.map(to)) })).filter((x) => shown(x.r[0]));
  for (const { r } of near) m += `<path d="${r.map((l) => path(l, true)).join('')}" fill="#f4f3f0" fill-rule="evenodd" stroke="#9a958c" stroke-width=".3"/>`;
  const zone = (types: string[], fill: string, stroke: string, name: string) => { const l = i.places.filter((p) => types.includes(p.type) && p.geometry.type === 'Polygon').map((p) => (p.geometry as Polygon).coordinates[0].map(to)).filter(shown); for (const r of l) m += `<path d="${path(r, true)}" fill="${fill}" stroke="${stroke}" stroke-width=".3"/>`; return l.length ? [`<rect width="9" height="4" fill="${fill}" stroke="${stroke}" stroke-width=".3"/>`, name] as [string, string] : null; };
  const woods = zone(['mata', 'app'], '#e6ece4', '#7f9a80', 'Mata'), water = zone(['represa'], '#dcebf4', '#6f9fbe', 'Represa');
  m += `<path d="${rings.map((r) => path(r, true)).join('')}" fill="#efe6d8" fill-rule="evenodd"/>`;
  const roads = i.route.map((l, a) => ({ l: l.map(to), w: i.widths[a] ?? 4 })).filter((r) => shown(r.l));
  for (const r of roads) m += `<path d="${path(r.l)}" fill="none" stroke="#8a7047" stroke-width="${f(Math.max(0.5, r.w * k) + 0.5)}" stroke-linejoin="round" stroke-linecap="round"/>`;
  for (const r of roads) m += `<path d="${path(r.l)}" fill="none" stroke="#e3cfa8" stroke-width="${f(Math.max(0.5, r.w * k))}" stroke-linejoin="round" stroke-linecap="round"/>`;

  // linhas de plantio: a cada tantas, uma mais forte com o número nas duas pontas
  const rows = i.rows ? (() => { const { back } = plane(i.rows!.set.o); return i.rows!.rows.map((r) => ({ n: r.n, parts: r.parts.map((l) => l.map((p) => to(back(p)))) })); })() : [], every = [1, 2, 5, 10, 20, 50, 100].find((v) => v * (i.rows?.set.dist ?? 1) * k >= 4) ?? 100, strong = (v: number) => v === 1 || v % every === 0;
  for (const r of rows) for (const l of r.parts) m += `<path d="${path(l)}" fill="none" stroke="#5a8a50" stroke-width="${strong(r.n) ? 0.32 : 0.16}"/>`;
  if (rows.length) legend.push(['<path d="M0 1H9M0 2.200H9M0 3.400H9" stroke="#5a8a50" stroke-width=".35"/>', 'Linhas de plantio']);
  m += `<path d="${rings.map((r) => path(r, true)).join('')}" fill="none" stroke="#111" stroke-width=".7" stroke-linejoin="round"/>`;

  // energia e divisa por cima
  const wires = i.places.flatMap((p) => { const l = wireOf(p); return l ? [l.map(to)] : []; }).filter(shown);
  for (const l of wires) m += `<path d="${path(l)}" fill="none" stroke="#5a4300" stroke-width=".9"/><path d="${path(l)}" fill="none" stroke="#ffd21f" stroke-width=".6" stroke-dasharray="2 1.300"/>`;
  const edges = i.places.filter((p) => isEdge(p) && p.geometry.type === 'Polygon').map((p) => (p.geometry as Polygon).coordinates[0].map(to)).filter(shown);
  for (const l of edges) m += `<path d="${path(l, true)}" fill="none" stroke="#111" stroke-width=".55" stroke-dasharray="3.500 1.200 .8 1.200"/>`;
  if (roads.length) legend.push(['<path d="M0 2H9" stroke="#8a7047" stroke-width="2.600"/><path d="M0 2H9" stroke="#e3cfa8" stroke-width="2"/>', 'Estrada e carreador']);
  if (near.length) legend.push(['<rect width="9" height="4" fill="#f4f3f0" stroke="#9a958c" stroke-width=".3"/>', 'Talhões vizinhos']);
  for (const x of [woods, water]) if (x) legend.push(x);
  if (wires.length) legend.push(['<path d="M0 2H9" stroke="#5a4300" stroke-width=".9"/><path d="M0 2H9" stroke="#ffd21f" stroke-width=".6" stroke-dasharray="2 1.300"/>', 'Rede de energia']);
  if (edges.length) legend.push(['<path d="M0 2H9" stroke="#111" stroke-width=".55" stroke-dasharray="3.500 1.200 .8 1.200"/>', 'Divisa da propriedade']);

  // coordenadas só na borda, com um risquinho para fora: nada passa por cima do desenho
  const step = [25, 50, 100, 200, 250, 500, 1000, 2000].find((v) => v * k > 20) ?? 5000, ky = 110574, kx = 111320 * Math.cos((o[1] * Math.PI) / 180), lon = (x: number) => o[0] + x / kx, lat = (y: number) => o[1] + y / ky;
  let grid = '';
  for (let a = -9; a <= 9; a++) {
    const x = W / 2 + a * step * k, y = H / 2 - a * step * k;
    if (x > 4 && x < W - 4) grid += `${a % 2 ? '' : `<path d="M${f(x)} 0V-1" stroke="#111" stroke-width=".25"/><text x="${f(x)}" y="-1.700" font-size="2.400" text-anchor="middle">${esc(dms(lon(cx + a * step), 'L', 'O'))}</text>`}`;
    if (y > 4 && y < H - 4) grid += `${a % 2 ? '' : `<path d="M0 ${f(y)}H-1" stroke="#111" stroke-width=".25"/><text transform="translate(-1.700 ${f(y)}) rotate(-90)" font-size="2.400" text-anchor="middle">${esc(dms(lat(cy + a * step), 'N', 'S'))}</text>`}`;
  }

  // números das linhas, dos dois lados
  let tags = '';
  for (const r of rows) {
    if (!strong(r.n)) continue;
    const a = r.parts[0], z = r.parts[r.parts.length - 1], s = a[0], e = z[z.length - 1], d = gap(s, e) || 1, u: P = [(e[0] - s[0]) / d, (e[1] - s[1]) / d];
    for (const [p, t] of [[s, -1], [e, 1]] as [P, number][]) {
      const w = wide(String(r.n), 2.8) + 0.8, out = 2 + Math.max(...roads.map((q) => q.w), 0) * k * 0.6 + (Math.abs(u[0]) * w) / 2, x = X(p) + t * u[0] * out, y = Y(p) - t * u[1] * out;
      if (taken(x, y, w, 2.6)) continue;
      hold(x, y, w, 2.6); tags += `<text x="${f(x)}" y="${f(y + 1)}" font-size="2.800" font-weight="700" text-anchor="middle" fill="#111" ${halo}>${r.n}</text>`;
    }
  }
  // vértices e medida dos lados que cabem no papel
  const cyc = ring.slice(0, -1), dots = cyc.length <= 90;
  if (dots) for (const p of cyc) m += `<circle cx="${f(X(p))}" cy="${f(Y(p))}" r=".75" fill="#c02318"/>`;
  let sides = 0;
  cyc.forEach((a, c) => {
    const b = cyc[(c + 1) % cyc.length], d = gap(a, b), t = `${n(d, 1)} m`; if (d * k < wide(t, 2.9) + 3) return;
    const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u: P = [(b[1] - a[1]) / d, -(b[0] - a[0]) / d], sg = within(rings, [mid[0] + u[0] * 0.5, mid[1] + u[1] * 0.5]) ? -1 : 1; let ang = (-Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const c0 = Math.abs(Math.cos((ang * Math.PI) / 180)), s0 = Math.abs(Math.sin((ang * Math.PI) / 180)), w = wide(t, 2.9) + 0.6, bw0 = w * c0 + 3 * s0, bh0 = w * s0 + 3 * c0;
    for (const off of [5.5, 8.5, 11.5, 14.5]) { const x = X(mid) + u[0] * sg * off, y = Y(mid) - u[1] * sg * off; if (taken(x, y, bw0, bh0)) continue; hold(x, y, bw0, bh0); sides++; tags += `<text transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})" font-size="2.900" text-anchor="middle" dy="1" fill="#c02318" ${halo}>${t}</text>`; return; }
  });
  if (dots) legend.push(['<circle cx="4.500" cy="2" r="1.100" fill="#c02318"/>', sides ? 'Vértice, com a medida do lado' : 'Vértice']);
  // nome dos vizinhos, onde sobrar lugar
  for (const { x, r } of near) { const p = to(fitLabel(x.geometry, x.number).at), w = wide(x.number, 4) + 1, a = X(p), b = Y(p); if (!within(r, p) || taken(a, b, w, 4.5)) continue; hold(a, b, w, 4.5); m += `<text x="${f(a)}" y="${f(b + 1.4)}" font-size="4" font-weight="700" text-anchor="middle" fill="#8b857b">${esc(x.number)}</text>`; }
  const bar = `<g transform="translate(8 ${H - 9})"><rect x="-4" y="-5" width="${f(bw * 4 + 18)}" height="12.500" fill="#fff" opacity=".92"/>${[0, 1, 2, 3].map((a) => `<rect x="${f(a * bw)}" width="${f(bw)}" height="1.700" fill="${a % 2 ? '#fff' : '#222'}" stroke="#222" stroke-width=".25"/>`).join('')}${[0, 2, 4].map((a) => `<text x="${f(a * bw)}" y="5" font-size="3" text-anchor="middle">${n(a * unit)}${a === 4 ? ' m' : ''}</text>`).join('')}<text y="-1.300" font-size="3">Escala 1:${n(scale)}</text></g>`;

  // coluna do lado
  let y = 22; const S = (t: string, x: number, yy: number, z: number, more = '') => `<text x="${f(x)}" y="${f(yy)}" font-size="${z}" ${more}>${esc(t)}</text>`, cut = (t: string, w: number, z: number) => { const most = Math.floor(w / (z * 0.54)); return t.length > most ? `${t.slice(0, most - 1).trimEnd()}.` : t; };
  let side = rose(SIDE + SIDE_W / 2, y, 10); y += 20;
  const all = [i.field, ...i.others].map((x) => ({ me: x === i.field, r: x.geometry.coordinates[0].map(to) })), ax = all.flatMap((x) => x.r.map((p) => p[0])), ay = all.flatMap((x) => x.r.map((p) => p[1]));
  if (i.others.length) {
    const u0 = Math.min(...ax), u1 = Math.max(...ax), v0 = Math.min(...ay), v1 = Math.max(...ay), z = Math.min(SIDE_W / (u1 - u0 || 1), 27 / (v1 - v0 || 1)), dx = SIDE + (SIDE_W - (u1 - u0) * z) / 2, line = (l: P[]) => `${l.map((p, a) => `${a ? 'L' : 'M'}${f(dx + (p[0] - u0) * z)} ${f(y + 3 + (v1 - p[1]) * z)}`).join('')}Z`;
    side += S('Localização na propriedade', SIDE, y, 3, 'font-weight="700"') + all.filter((x) => !x.me).map((x) => `<path d="${line(x.r)}" fill="#ecebe7" stroke="#8b857b" stroke-width=".18"/>`).join('') + `<path d="${line(all[0].r)}" fill="#c02318" stroke="#111" stroke-width=".25"/>`; y += (v1 - v0) * z + 9;
  }
  side += S('Legenda', SIDE, y, 3, 'font-weight="700"'); y += 2;
  // muita coisa em volta: a legenda vai em duas colunas, para a tabela caber inteira
  const two = legend.length > 5, half0 = Math.ceil(legend.length / 2), lines = two ? half0 : legend.length;
  legend.forEach(([d, t], c) => { const col = two && c >= half0 ? 1 : 0, yy = y + (c - col * half0) * 5, xx = SIDE + col * 35; side += `<g transform="translate(${xx} ${f(yy)})">${d}</g>${S(two ? cut(SHORT[t] ?? t, 24.5, 2.6) : t, xx + 10.5, yy + 3, two ? 2.6 : 2.8)}`; });
  y += lines * 5 + 2;
  const rowH = 4.7, table = i.facts.filter(([, v]) => v).slice(0, Math.max(0, Math.floor((166 - y) / rowH)));
  table.forEach(([a, b], c) => { const yy = y + c * rowH; side += `<rect x="${SIDE}" y="${f(yy)}" width="${SIDE_W}" height="${rowH}" fill="none" stroke="#777" stroke-width=".2"/>${S(a, SIDE + 1.5, yy + 3.25, 2.7, 'fill="#444"')}${S(cut(b, SIDE_W - wide(a, 2.7) - 6, 2.8), SIDE + SIDE_W - 1.5, yy + 3.25, 2.8, 'font-weight="700" text-anchor="end"')}`; });
  // carimbo
  const cy0 = 168, half = SIDE + SIDE_W / 2, num = i.field.number || 'Sem número', big = Math.min(8, (SIDE_W - 4) / (Math.max(3, num.length) * 0.62));
  /** Nome comprido: a letra diminui, e o da propriedade vai em duas linhas. */
  const head = i.field.name ? `Planta do talhão, ${i.field.name}` : 'Planta do talhão', small = +Math.max(1.5, Math.min(2.5, (SIDE_W - 4) / (head.length * 0.54))).toFixed(2);
  const halves = (t: string) => { const w = t.split(' '); let k = 1; while (k < w.length - 1 && w.slice(0, k + 1).join(' ').length <= 28) k++; return [w.slice(0, k).join(' '), w.slice(k).join(' ')]; };
  side += `<rect x="${SIDE}" y="${cy0}" width="${SIDE_W}" height="28.500" fill="#fff" stroke="#111" stroke-width=".4"/><path d="M${SIDE} ${cy0 + 13}h${SIDE_W}M${SIDE} ${cy0 + 20.7}h${SIDE_W}M${half} ${cy0 + 13}v15.500" stroke="#777" stroke-width=".25"/>${S(cut(head, SIDE_W - 4, small), SIDE + 2, cy0 + 3.8, small)}${S(num, SIDE + 2, cy0 + 11, +big.toFixed(2), 'font-weight="700"')}`;
  ([['Propriedade', i.farm], ['Safra', i.season], ['Escala', `1:${n(scale)}`], ['Data', i.day]] as const).forEach(([a, b], c) => { const xx = (c % 2 ? half : SIDE) + 2, yy = cy0 + 13 + (c > 1 ? 7.7 : 0); side += S(a, xx, yy + 3, 2.4, 'fill="#555"') + (cut(b, SIDE_W / 2 - 3, 2.8) === b ? S(b, xx, yy + 6.3, 2.8, 'font-weight="700"') : halves(b).map((t, q) => S(cut(t, SIDE_W / 2 - 3, 2), xx, yy + 5.1 + q * 2.1, 2, 'font-weight="700"')).join('')); });
  side += S('Desenho para o trabalho na fazenda, sobre satélite e GPS.', SIDE, 199.6, 2.1, 'fill="#555"') + S(`Não vale como levantamento topográfico.${paperName(' ')}${PAPER_BRAND ? '.' : ''}`, SIDE, 202.3, 2.1, 'fill="#555"');
  const perimeter = lengthOf(ring);
  return { scale, perimeter, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 297 210" width="297mm" height="210mm" font-family="${FONT}" fill="#1a1714"><rect width="297" height="210" fill="#fff"/><rect x="5" y="5" width="287" height="200" fill="none" stroke="#111" stroke-width=".6"/><path d="M${SIDE - 4} 9V205" stroke="#111" stroke-width=".4"/><clipPath id="quadro"><rect width="${W}" height="${H}"/></clipPath><g transform="translate(${LEFT} ${TOP})"><g clip-path="url(#quadro)">${m}</g>${grid}<g clip-path="url(#quadro)">${tags}${bar}</g><rect width="${W}" height="${H}" fill="none" stroke="#111" stroke-width=".5"/></g>${side}</svg>` };
}
export type { Position };
