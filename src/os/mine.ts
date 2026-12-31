import { useEffect, useState } from 'react';
import { cloud } from '../cloud';
import type { User } from '../session';
import { read, write } from '../storage';

const NONE: ReadonlySet<string> = new Set();
/** As ordens finalizadas que são deste operador: ele abriu, ou ele fez. Quem diz é o servidor. Fica no aparelho, para abrir sem sinal. */
export function useMine(user: User | null, on: boolean, /** Muda quando alguma ordem fecha. */ closed: string): ReadonlySet<string> {
  const key = on && user ? `syncronag-maps:minhas-ordens:${user.id}` : '', [ids, setIds] = useState<ReadonlySet<string>>(NONE);
  useEffect(() => { const v = key ? read(key) : null; setIds(Array.isArray(v) ? new Set(v) : NONE); }, [key]);
  useEffect(() => {
    if (!key || !cloud) return;
    let live = true;
    const load = () => { cloud!.rpc('minhas_ordens').then(({ data, error }) => { if (!live || error || !Array.isArray(data)) return; write(key, data); setIds(new Set(data as string[])); }); };
    load(); addEventListener('online', load);
    return () => { live = false; removeEventListener('online', load); };
  }, [key, closed]);
  return ids;
}
