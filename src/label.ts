import type { MultiPolygon, Polygon, Position } from 'geojson';
import { labelOf } from './forest';

type Shape = Polygon | MultiPolygon;
const inRing = (r: Position[], x: number, y: number) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** Largura do texto, em alturas de letra. */
const wide = (t: string) => [...t].reduce((n, c) => n + (/[0-9]/.test(c) ? 0.56 : /[-.,\s/]/.test(c) ? 0.32 : /[MW]/.test(c) ? 0.9 : 0.7), 0) + 0.1;
const done = new WeakMap<Shape, Map<string, { at: Position; fit: number }>>();

/**
 * Onde o número cabe melhor dentro do talhão, e de que tamanho: `fit` vezes 2 elevado ao zoom dá os pontos de tela.
 * Fica no meio, a não ser que ali seja apertado, como em um talhão em L.
 */
export function fitLabel(g: Shape, text: string): { at: Position; fit: number } {
  const own = done.get(g) ?? new Map(), old = own.get(text);
  if (old) return old;
  const mid = labelOf(g), my = 110574, mx = 111320 * Math.cos((mid[1] * Math.PI) / 180), parts = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p) => p.map((r) => r.map((q): Position => [(q[0] - mid[0]) * mx, (q[1] - mid[1]) * my])));
  const inside = (x: number, y: number) => parts.some((p) => inRing(p[0], x, y) && !p.slice(1).some((h) => inRing(h, x, y))), xs = parts.flatMap((p) => p[0].map((q) => q[0])), ys = parts.flatMap((p) => p[0].map((q) => q[1])), w = wide(text || '0');
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), most = Math.min((x1 - x0) / w, y1 - y0);
  /** A maior altura de letra, em metros, com a caixa do texto inteira dentro. */
  const room = (x: number, y: number, beat = 0) => {
    if (!inside(x, y)) return 0;
    const ok = (s: number) => { const a = (s * w) / 2, b = s * 0.42; for (let k = -4; k <= 4; k++) if (!inside(x + (a * k) / 4, y - b) || !inside(x + (a * k) / 4, y + b)) return false; return inside(x - a, y) && inside(x + a, y); };
    if (beat && !ok(beat)) return 0; // nem vale medir
    let lo = beat, hi = most; for (let k = 0; k < 9; k++) { const s = (lo + hi) / 2; if (ok(s)) lo = s; else hi = s; } return lo;
  };
  let best = room(0, 0), at: [number, number] = [0, 0]; const center = best;
  for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) { const x = x0 + ((x1 - x0) * i) / 14, y = y0 + ((y1 - y0) * j) / 14, s = room(x, y, best); if (s > best) { best = s; at = [x, y]; } }
  if (center >= best * 0.8) { best = center; at = [0, 0]; }
  const out = { at: [mid[0] + at[0] / mx, mid[1] + at[1] / my], fit: (best * 0.92 * 512) / (40075016.686 * Math.cos((mid[1] * Math.PI) / 180)) };
  own.set(text, out); done.set(g, own);
  return out;
}
/** O tamanho do número em cada zoom: o de sempre, ou menor para caber. `least`: abaixo disto ele espera a aproximação; perto disto, usa a menor letra que dá para ler. No papel, nenhum pode faltar. */
export const numberSize = (far: number, near: number, least = 5.5, floor = 0): any => ['interpolate', ['exponential', 2], ['zoom'], ...Array.from({ length: 25 }, (_, i) => 9 + i / 2).flatMap((z) => {
  const usual = far + (near - far) * Math.max(0, Math.min(1, (z - 11) / 4)), size = ['min', usual, ['*', ['get', 'fit'], 2 ** z]];
  return [z, floor ? ['max', floor, size] : ['case', ['<', size, least], 0, ['max', 8.5, size]]];
})];
