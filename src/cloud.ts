import { createClient } from '@supabase/supabase-js';
import type { Row } from './items';

// Endereço e chave publicável: são públicos por natureza. O acesso é barrado pelas regras do banco.
const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

export const cloud = URL && KEY ? createClient(URL, KEY) : null;

const PAGE = 500;

/** Tudo que mudou no servidor desde `since`, inclusive exclusões. */
export async function pull(since: string | null): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let q = cloud!.from('maps_items').select('kind,id,data,deleted,created_at,updated_at');
    if (since) q = q.gte('updated_at', since);
    const { data, error } = await q.order('updated_at').order('kind').order('id').range(rows.length, rows.length + PAGE - 1).retry(false);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (data.length < PAGE) return rows;
  }
}

export async function push(empresa: string, rows: { key: string; data: unknown; deleted: boolean }[]) {
  const { error } = await cloud!.from('maps_items').upsert(rows.map(({ key, data, deleted }) => {
    const at = key.indexOf(':');
    return { empresa, kind: key.slice(0, at), id: key.slice(at + 1), data, deleted };
  })).retry(false);
  if (error) throw error;
}
