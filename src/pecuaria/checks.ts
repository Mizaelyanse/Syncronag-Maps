import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';

export type Check = { id: string; nome: string; args: Record<string, any>; em: string; motivo: string; pessoa_nome: string };
export function useChecks(on: boolean) {
  const [list, setList] = useState<Check[]>([]);
  const load = useCallback(async () => { if (!on) return; const { data } = await cloud!.from('para_conferir').select('id,nome,args,em,motivo,pessoa_nome').is('resolvido_em', null).order('em'); if (data) setList(data as Check[]); }, [on]);
  useEffect(() => { load(); const t = setInterval(load, 60000); addEventListener('syncronag:curral-chegou', load); return () => { clearInterval(t); removeEventListener('syncronag:curral-chegou', load); }; }, [load]);
  return { list, load };
}
