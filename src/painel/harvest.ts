import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';
import type { User } from '../session';
import { read, write } from '../storage';
import type { Load } from './silos';

const COLUMNS = 'id,campo,safra,cultura,quantidade,unidade,area,data,ordem,por_nome,criado_em';

/** As entradas da empresa, ao vivo. Só o administrador e o Editor recebem. */
export function useHarvest(user: User | null) {
  const on = !!user && (user.papel === 'ADM' || user.papel === 'EDITOR'), key = on ? `syncronag-maps:colheitas:${user!.id}` : '';
  const [list, setList] = useState<Load[]>(() => (key && Array.isArray(read(key)) ? read(key) : []));
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const { data, error } = await cloud.from('colheitas').select(COLUMNS).order('criado_em', { ascending: false }).limit(1000);
    if (error) return;
    setList(data as Load[]);
    write(key, data);
  }, [on, key]);
  useEffect(() => {
    if (!on || !cloud) return;
    load();
    const live = cloud.channel(`colheitas:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'colheitas', filter: `empresa=eq.${user!.empresa}` }, () => { load(); }).subscribe((s) => { if (s === 'SUBSCRIBED') load(); });
    const wake = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  return { on, list, load };
}

