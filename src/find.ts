import type { Data, Farm, Field } from './types';
import { isHere } from './presence';

export type Hit = { kind: 'field'; field: Field; farm: Farm } | { kind: 'farm'; farm: Farm };
/** Sem acento e sem maiúscula, para comparar o que foi digitado. */
export const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** "Talhão 05", "talhao 5" e "5" são o mesmo. */
const bare = (v: string) => plain(v).replace(/^(talhao|talhoes|quadra|gleba|fazenda)\s+(?=\S)/, '');
const digits = (v: string) => (/^\d+$/.test(v) ? v.replace(/^0+(?=\d)/, '') : v);

/** Talhões da safra aberta, pelo número, código ou nome, em todas as fazendas; e as fazendas, pelo nome. Os da fazenda aberta vêm antes. */
export function findPlaces(data: Data, text: string, onlyHere = false): Hit[] {
  const q = digits(bare(text)), whole = plain(text);
  if (!q) return [];
  /** 0 é igual, 1 começa, 2 uma palavra começa, 3 contém. Número não vale no meio: "1" não é "81". */
  const rank = (v: string) => { const t = plain(v), n = digits(t); return !t ? 9 : n === q || t === whole ? 0 : n.startsWith(q) ? 1 : t.split(/[\s,./-]+/).some((w) => digits(w).startsWith(q)) ? 2 : /\D/.test(q) && t.includes(q) ? 3 : 9; };
  const out: { hit: Hit; order: number }[] = [];
  for (const field of data.fields) {
    const farm = data.farms.find((f) => f.id === field.farmId), here = field.farmId === data.farmId, r = Math.min(rank(field.number), rank(field.name) + 0.5);
    if (!farm || field.arquivado || r > 3.5 || (onlyHere && !here) || !isHere(data, field.id, data.seasonId)) continue;
    out.push({ hit: { kind: 'field', field, farm }, order: r + (here ? 0 : 5) });
  }
  if (!onlyHere) for (const farm of data.farms) { const r = Math.min(rank(farm.name), rank(bare(farm.name))); if (r <= 3) out.push({ hit: { kind: 'farm', farm }, order: r + 0.7 }); }
  const name = (h: Hit) => (h.kind === 'farm' ? h.farm.name : h.field.number);
  return out.sort((a, b) => a.order - b.order || name(a.hit).localeCompare(name(b.hit), 'pt-BR', { numeric: true })).map((x) => x.hit);
}
/** "-12.68, -55.72" */
export function coordinates(text: string): [number, number] | null {
  const c = text.trim().match(/^(-?\d+(?:\.\d+)?)[\s,;]+(-?\d+(?:\.\d+)?)$/);
  return c && Math.abs(+c[1]) <= 90 && Math.abs(+c[2]) <= 180 ? [+c[2], +c[1]] : null;
}
