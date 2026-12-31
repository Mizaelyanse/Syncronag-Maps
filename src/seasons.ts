import type { Season } from './types';

/** No dia a dia ficam as 8 últimas safras. As mais antigas continuam inteiras, em um grupo à parte. */
export const KEEP = 8;
/** A ordem é a de criação. Quando todos os nomes têm o ano, vale o ano: a safra velha cadastrada depois não passa na frente. */
export function splitSeasons(list: Season[]): { recent: Season[]; old: Season[] } {
  if (list.length <= KEEP) return { recent: list, old: [] };
  const year = (s: Season) => { const m = /(?:19|20)\d\d/.exec(s.name) ?? /\b(\d\d)\s*[/-]\s*\d\d\b/.exec(s.name); return m ? +(m[1] ? `20${m[1]}` : m[0]) : null; };
  const all = list.map((s, i) => ({ s, i, y: year(s) })), dated = all.every((x) => x.y !== null), order = [...all].sort((a, b) => (dated ? a.y! - b.y! : 0) || a.i - b.i), old = new Set(order.slice(0, order.length - KEEP).map((x) => x.s.id));
  return { recent: list.filter((s) => !old.has(s.id)), old: list.filter((s) => old.has(s.id)) };
}
