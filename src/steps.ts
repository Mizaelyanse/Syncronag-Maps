import { applyItems, hash, toItems } from './items';
import { formatMeters, routeLength } from './route';
import type { Crop, Data, Farm, Field, Place, Planting, Season } from './types';
import { placeType } from './placeTypes';

/** Quantas ações de cada pessoa dá para desfazer. */
export const KEEP = 7;
/** Uma ação no mapa: o que cada registro era e o que virou. Vazio (`null`) quer dizer que não existia. */
export type Step = { name: string; at: number; back: [string, unknown][]; next: [string, unknown][]; /** Ordem das safras antes e depois: ela decide o que vem de uma para a outra. */ order?: [string[], string[]] };

const all = (d: Data) => toItems(d);
/** O que mudou entre dois momentos. Nulo: nada que valha desfazer, como só trocar de fazenda. */
export function stepOf(a: Data, b: Data, at = Date.now()): Step | null {
  const x = all(a), y = all(b), back: Step['back'] = [], next: Step['next'] = [];
  for (const key of new Set([...x.keys(), ...y.keys()])) {
    const p = x.get(key), q = y.get(key);
    if (p === q || (p !== undefined && q !== undefined && hash(p) === hash(q))) continue;
    back.push([key, p ?? null]);
    next.push([key, q ?? null]);
  }
  if (!back.length) return null;
  const ids = (d: Data) => d.seasons.map((s) => s.id), order: [string[], string[]] = [ids(a), ids(b)];
  return { name: describe(a, b, back.map(([k]) => k)), at, back, next, ...(order[0].join() !== order[1].join() ? { order } : {}) };
}

/** Digitação seguida no mesmo campo é uma ação só. */
export function joinSteps(old: Step, now: Step): Step {
  const back = new Map(now.back), next = new Map(old.next);
  for (const [k, v] of old.back) back.set(k, v);
  for (const [k, v] of now.next) next.set(k, v);
  return { ...now, name: old.name === now.name ? now.name : old.name, back: [...back], next: [...next], ...(old.order || now.order ? { order: [old.order?.[0] ?? now.order![0], now.order?.[1] ?? old.order![1]] } : {}) };
}

const mark = (v: unknown) => (v === undefined || v === null ? '' : hash(v));
/** Volta uma ação. Nulo: outra pessoa, ou outro aparelho, mexeu depois na mesma coisa, e o que ela fez não pode ser apagado. */
export function undoStep(d: Data, s: Step): Data | null {
  const items = all(d);
  if (s.next.some(([k, v]) => mark(items.get(k)) !== mark(v))) return null;
  const out = applyItems(d, new Map(s.back));
  if (!s.order) return out;
  const place = new Map(s.order[0].map((id, i) => [id, i]));
  return { ...out, seasons: [...out.seasons].sort((a, b) => (place.get(a.id) ?? 1e6) - (place.get(b.id) ?? 1e6)) };
}
/** A mesma ação ao contrário, para o Refazer. */
export const flip = (s: Step): Step => ({ ...s, back: s.next, next: s.back, ...(s.order ? { order: [s.order[1], s.order[0]] } : {}) });

/** O nome que a pessoa reconhece: "Cultura do talhão 8". */
function describe(a: Data, b: Data, keys: string[]): string {
  const x = all(a), y = all(b), of = (kind: string) => keys.filter((k) => k.startsWith(`${kind}:`)).map((k) => ({ id: k.slice(kind.length + 1), was: x.get(k) as any, now: y.get(k) as any }));
  const made = <T extends { was?: any; now?: any }>(l: T[]) => l.filter((i) => !i.was), gone = <T extends { was?: any; now?: any }>(l: T[]) => l.filter((i) => !i.now);
  const farms = of('farms') as { id: string; was?: Farm; now?: Farm }[], fields = of('fields') as { id: string; was?: Field; now?: Field }[], places = of('places') as { id: string; was?: Place; now?: Place }[], plants = of('plantings') as { id: string; was?: Planting; now?: Planting }[], seasons = of('seasons') as { was?: Season; now?: Season }[], crops = of('crops') as { was?: Crop; now?: Crop }[];
  if (keys.length > 40 && farms.length + fields.length > 20) return 'Arquivo trazido para o mapa';
  if (farms.length === 1) {
    const { was, now } = farms[0], what = (now ?? was)!.tipo === 'curral' ? 'Curral' : 'Fazenda';
    if (!was) return `${what} ${now!.name}, criação`;
    if (!now) return `${what} ${was.name}, exclusão`;
    if (was.name !== now.name) return `Nome da fazenda ${now.name}`;
    if (!!was.arquivada !== !!now.arquivada) return `${what} ${now.name}, ${now.arquivada ? 'arquivar' : 'trazer de volta'}`;
    if (!fields.length) return hash(was.route ?? []) === hash(now.route ?? []) ? 'Largura do trajeto' : routeLength(now.route) >= routeLength(was.route) ? `Trajeto, mais ${formatMeters(routeLength(now.route) - routeLength(was.route))}` : 'Trajeto apagado';
  }
  if (fields.length) {
    const n = made(fields), g = gone(fields), one = fields[0], name = (one.now ?? one.was)!.number;
    if (n.length && g.length) return `Talhão ${g[0].was!.number}, divisão`;
    if (n.length > 1) return n.every((i) => i.now!.number.replace(/[A-Z]$/, '') === n[0].now!.number.replace(/[A-Z]$/, '')) ? `Talhão ${n[0].now!.number.slice(0, -1)}, divisão` : `${n.length} talhões novos`;
    if (n.length) return `Talhão ${n[0].now!.number}, desenho`;
    if (g.length) return g.length > 1 ? `${g.length} talhões, exclusão` : `Talhão ${name}, exclusão`;
    if (fields.length > 1) return `${fields.length} talhões`;
    if (!!one.was!.arquivado !== !!one.now!.arquivado) return `Talhão ${name}, ${one.now!.arquivado ? 'arquivar' : 'trazer de volta'}`;
    return hash(one.was!.geometry) !== hash(one.now!.geometry) ? `Contorno do talhão ${name}` : `Número e nome do talhão ${name}`;
  }
  if (places.length) { const { was, now } = places[0], name = (now ?? was)!.name || placeType((now ?? was)!.type).name; return !was ? `${name}, no mapa` : !now ? `${name}, exclusão` : hash(was.geometry) !== hash(now.geometry) ? `Desenho: ${name}` : `Ficha: ${name}`; }
  if (seasons.length) { const { was, now } = seasons[0]; return `Safra ${(now ?? was)!.name}`.replace(/^Safra safra/i, 'Safra'); }
  if (plants.length) {
    const { id, was, now } = plants[0], f = b.fields.find((i) => i.id === id.split('|')[0]) ?? a.fields.find((i) => i.id === id.split('|')[0]), name = `talhão ${f?.number ?? ''}`.trim();
    if (!!was?.fora !== !!now?.fora) return `${name[0].toUpperCase()}${name.slice(1)}, ${now?.fora ? 'tirar da safra' : 'pôr na safra'}`;
    return was?.cropId !== now?.cropId ? `Cultura do ${name}` : `Safra do ${name}`;
  }
  if (crops.length) return `Cultura ${(crops[0].now ?? crops[0].was)!.name}`;
  return 'Mapa';
}

/** "Voltou para Café", quando dá para dizer em poucas palavras. */
export function backTo(d: Data, s: Step): string {
  const [key, v] = s.back[0];
  if (s.back.length > 1 || !key.startsWith('plantings:') || !s.name.startsWith('Cultura')) return '';
  return `Voltou para ${d.crops.find((c) => c.id === (v as Planting | null)?.cropId)?.name ?? 'sem cultura'}.`;
}
export const isStep = (s: any): s is Step => !!s && typeof s.name === 'string' && Array.isArray(s.back) && Array.isArray(s.next) && s.back.length === s.next.length;
