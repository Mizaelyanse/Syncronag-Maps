import { createClient } from '@supabase/supabase-js';
import type { Row } from './items';
import { throughApp } from './appHttp';
import { watchReply } from './halted';
import { noteDown, noteReply } from './blame';

// Endereço e chave publicável: são públicos por natureza. O acesso é barrado pelas regras do banco.
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

/** Para o lado Android, que fala direto com o servidor quando a página dorme. */
export const SERVER = { url: URL ?? '', apikey: KEY ?? '' };
export const cloud = URL && KEY ? createClient(URL, KEY, { global: { fetch: async (a, b) => {
  const url = typeof a === 'object' && 'url' in a ? a.url : String(a);
  try { const r = await throughApp(a, b); noteReply(url, r); return watchReply(r); } catch (e) { if ((e as Error)?.name !== 'AbortError') noteDown(); throw e; }
} } }) : null;

/** As primeiras `n` linhas, em páginas: acima de 1.000 o servidor cortava sem avisar. */
export async function upTo<T>(n: number, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const all: T[] = [];
  while (all.length < n) {
    const size = Math.min(1000, n - all.length), { data, error } = await page(all.length, all.length + size - 1);
    if (error || !Array.isArray(data)) return { data: null, error };
    all.push(...(data as T[]));
    if (data.length < size) break;
  }
  return { data: all, error: null };
}
/** O servidor devolve no máximo mil linhas por vez: busca página por página. `null` quando a internet falha no meio. */
export async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[] | null> {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await page(all.length, all.length + 999);
    if (error) return null;
    all.push(...(data as T[]));
    if ((data as T[]).length < 1000) return all;
  }
}

const PAGE = 500;
/** O que os plugins criam fica em tabela própria, para não atrapalhar versões antigas do aplicativo. */
export type Table = 'maps_items' | 'maps_plugin_items';
const tableOf = (key: string): Table => (/^(places|spots|rows):/.test(key) ? 'maps_plugin_items' : 'maps_items');

/** Tudo que mudou no servidor desde `since`, inclusive exclusões. */
export async function pull(table: Table, since: string | null): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let q = cloud!.from(table).select('kind,id,data,deleted,created_at,updated_at');
    if (since) q = q.gte('updated_at', since);
    const { data, error } = await q.order('updated_at').order('kind').order('id').range(rows.length, rows.length + PAGE - 1).retry(false);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

/** As fazendas como estão agora, para quem sincronizava antes de o trajeto ser guardado à parte. */
export async function pullFarms(): Promise<Row[]> {
  const { data, error } = await cloud!.from('maps_items').select('kind,id,data,deleted,created_at,updated_at').eq('kind', 'farms').retry(false);
  if (error) throw error;
  return data as Row[];
}

/** Outro aparelho gravou a mesma fazenda entre a nossa leitura e a nossa gravação. */
export class Conflict extends Error {}

/** Grava a fazenda só se ela ainda for a que lemos. Devolve a hora nova no servidor. */
export async function pushFarm(empresa: string, id: string, data: unknown, seen: string): Promise<string> {
  const { data: rows, error } = await cloud!.from('maps_items').update({ data, deleted: false }).match({ empresa, kind: 'farms', id, updated_at: seen }).select('updated_at').retry(false);
  if (error) throw error;
  if (!rows.length) throw new Conflict('fazenda mudou no servidor');
  return rows[0].updated_at;
}

export async function push(empresa: string, rows: { key: string; data: unknown; deleted: boolean }[]) {
  for (const table of ['maps_items', 'maps_plugin_items'] as const) {
    const part = rows.filter((r) => tableOf(r.key) === table);
    if (!part.length) continue;
    const { error } = await cloud!.from(table).upsert(part.map(({ key, data, deleted }) => {
      const at = key.indexOf(':');
      return { empresa, kind: key.slice(0, at), id: key.slice(at + 1), data, deleted };
    })).retry(false);
    if (error) throw error;
  }
}
