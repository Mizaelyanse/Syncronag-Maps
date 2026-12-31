import { mergeRoute } from './mergeRoute';
import type { Data, Farm, Path } from './types';
import { uid } from './types';

/** Os dados do app vistos como registros soltos, a unidade da sincronização. Chave: `tipo:id`. */
export type Kind = 'farms' | 'seasons' | 'crops' | 'fields' | 'plantings' | 'places' | 'spots' | 'rows';
const KINDS = ['farms', 'seasons', 'crops', 'fields', 'plantings', 'places', 'spots', 'rows'];
export type Items = Map<string, unknown>;
export type Row = { kind: Kind; id: string; data: any; deleted: boolean; created_at: string; updated_at: string };

export function toItems(d: Data): Items {
  const items: Items = new Map();
  for (const kind of ['farms', 'seasons', 'crops', 'fields', 'places'] as const) for (const x of d[kind]) items.set(`${kind}:${x.id}`, x);
  for (const x of d.spots ?? []) items.set(`spots:${x.id}`, x);
  for (const x of d.rows ?? []) items.set(`rows:${x.id}`, x);
  for (const [k, p] of Object.entries(d.plantings)) items.set(`plantings:${k}`, p);
  return items;
}

/** JSON com chaves ordenadas: o banco não preserva a ordem original. */
function stable(v: any): string {
  if (Array.isArray(v)) return `[${v.map(stable).join()}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join()}}`;
  return JSON.stringify(v ?? null);
}

/** Impressão digital de 53 bits (cyrb53) do conteúdo de um registro. */
export function hash(v: unknown): string {
  const s = stable(v);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** Aplica registros vindos do servidor. `null` apaga. */
export function applyItems(d: Data, changes: Map<string, any>): Data {
  if (!changes.size) return d;
  const items = toItems(d);
  for (const [k, v] of changes) v === null ? items.delete(k) : items.set(k, v);
  const out: any = { version: 1, farms: [], seasons: [], crops: [], fields: [], places: [], spots: [], rows: [], plantings: {}, farmId: d.farmId, seasonId: d.seasonId };
  for (const [key, v] of items) {
    const at = key.indexOf(':'), kind = key.slice(0, at), id = key.slice(at + 1);
    if (kind === 'plantings') out.plantings[id] = v;
    else if (kind === 'fields' ? (v as any)?.geometry?.type === 'Polygon' : kind === 'places' ? !!(v as any)?.geometry : true) out[kind].push((v as any)?.id === id ? v : { ...(v as object), id });
  }
  return normalize(out);
}

/** O app sempre precisa de uma fazenda e uma safra abertas. */
export function normalize(d: Data): Data {
  const farms = d.farms.length ? d.farms : [{ id: uid(), name: 'Minha fazenda' }];
  const seasons = d.seasons.length ? d.seasons : [{ id: uid(), name: 'Safra atual' }];
  return {
    ...d, farms, seasons,
    farmId: farms.some((f) => f.id === d.farmId) ? d.farmId : farms[0].id,
    seasonId: seasons.some((s) => s.id === d.seasonId) ? d.seasonId : seasons[0].id,
  };
}

/** Registros que mudaram aqui desde a última sincronização. `places` só vai com o plugin ativo: sem ele o servidor recusa. */
export function pending(d: Data, base: Record<string, string>, places: boolean, /** Linhas de plantio: também bastam as Rotas. */ rows = places): { key: string; data: unknown; deleted: boolean; hash: string }[] {
  const items = toItems(d);
  const out = [];
  for (const [key, data] of items) {
    const h = hash(data);
    if (h !== base[key] && (/^rows:/.test(key) ? rows : places || !/^(places|spots):/.test(key))) out.push({ key, data, deleted: false, hash: h });
  }
  for (const key in base) if (base[key] && !items.has(key) && (/^rows:/.test(key) ? rows : places || !/^(places|spots):/.test(key))) out.push({ key, data: {}, deleted: true, hash: '' });
  return out;
}

/**
 * Compara o que veio do servidor com o que há aqui.
 * Registro alterado aqui e ainda não enviado prevalece, a menos que `remoteWins` (primeira entrada neste aparelho).
 * Em `base`, texto vazio marca um registro apagado no servidor.
 */
export function merge(d: Data, base: Record<string, string>, rows: Row[], remoteWins: boolean, /** Trajeto de cada fazenda na última sincronização. */ routes: Record<string, Path[]> = {}) {
  const items = toItems(d);
  const next = { ...base };
  const changes = new Map<string, any>();
  // uma versão futura pode criar tipos que esta não conhece
  for (const r of rows.filter((x) => KINDS.includes(x.kind)).sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const key = `${r.kind}:${r.id}`;
    const here = items.has(key) ? hash(items.get(key)) : '';
    const there = r.deleted ? '' : hash(r.data);
    if (here !== there && (remoteWins || here === (base[key] ?? ''))) changes.set(key, r.deleted ? null : r.data);
    // trajeto mudado aqui e em outro aparelho: junta os dois. O resto da fazenda segue a regra de sempre
    else if (r.kind === 'farms' && !r.deleted && here && here !== there && there !== (base[key] ?? '')) {
      const mine = items.get(key) as Farm, theirs = r.data as Farm;
      const route = mergeRoute(routes[r.id] ?? [], mine.route ?? [], theirs.route ?? []);
      if (routes[r.id] && hash(route) !== hash(mine.route ?? [])) changes.set(key, { ...mine, route, ...(theirs.larguras || mine.larguras ? { larguras: { ...theirs.larguras, ...mine.larguras } } : {}), ...(theirs.soLinhas || mine.soLinhas ? { soLinhas: { ...theirs.soLinhas, ...mine.soLinhas } } : {}) });
    }
    next[key] = there;
  }
  return { changes, base: next };
}

/** Há mudança de verdade por enviar? A fazenda e a safra que o app cria sozinho, quando a empresa está vazia, não contam. */
export const leftover = (b: { data: Data; base: Record<string, string> }) => Object.keys(b.base).length > 0
  && pending(b.data, b.base, true).some((p) => p.key in b.base || !/^(farms|seasons):/.test(p.key));
