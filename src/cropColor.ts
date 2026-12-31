import type { Crop } from './types';

const PALETTE = ['#c94f7c', '#8e5bd0', '#3b82c4', '#d1495b', '#1fa3a3', '#c77d0a', '#5b6ee1', '#a3b71b', '#b0508f', '#4f9d3a', '#e06a3b', '#6d7f94'];
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0);
/** A cor da paleta mais longe das que já estão no mapa. */
export function freeColor(crops: Crop[]): string {
  const far = (c: string) => Math.min(...crops.map((x) => { const a = rgb(c), b = rgb(x.color); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }), 999);
  return PALETTE.reduce((best, c) => (far(c) > far(best) ? c : best));
}
