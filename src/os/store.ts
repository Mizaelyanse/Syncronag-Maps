import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import type { User } from '../session';
import { ordersKey, read, write } from '../storage';

/** Ordem de serviço. O app hoje só mostra; o jeito de registrar ainda vai ser definido. */
export type Order = { id: string; campo: string; safra?: string | null; numero: string; tipo: string; data: string; inicio: string | null; fim: string | null; produto: string; dose: number | null; unidade: string; observacao: string; por_nome: string };
const COLUMNS = 'id,campo,safra,numero,tipo,data,inicio,fim,produto,dose,unidade,observacao,por_nome';

/** Horas entre o começo e o fim. Fim antes do começo é virada de noite. */
export function hours(o: Pick<Order, 'inicio' | 'fim'>): number {
  if (!o.inicio || !o.fim) return 0;
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5), d = m(o.fim) - m(o.inicio);
  return (d < 0 ? d + 1440 : d) / 60;
}
export const span = (h: number) => { const m = Math.round(h * 60); return [m >= 60 && `${Math.floor(m / 60)}h`, (m % 60 || m < 60) && `${m % 60}min`].filter(Boolean).join(' '); };

/** Serviços iguais juntos, com quantas vezes e quantas horas. O que mais aconteceu vem primeiro. */
export function byService(list: Order[]) {
  const map = new Map<string, Order[]>();
  for (const o of list) map.set(o.tipo, [...(map.get(o.tipo) ?? []), o]);
  return [...map].map(([tipo, orders]) => ({ tipo, orders, hours: orders.reduce((s, o) => s + hours(o), 0) })).sort((a, b) => b.orders.length - a.orders.length || a.tipo.localeCompare(b.tipo, 'pt-BR'));
}

/** Ordens de serviço da empresa, da mais nova para a mais velha. O visitante não vê. */
export function useOrders(user: User | null) {
  const on = !!user && user.funcao !== 'VISITANTE' && user.papel !== 'SUPORTE', key = on ? ordersKey(user!.id) : '';
  // a 1.21 guardava em outro formato
  const saved = (): Order[] => { const v = key ? read(key) : null; return Array.isArray(v) ? v : v?.list ?? []; };
  const [list, setList] = useState<Order[]>(saved);
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const { data, error } = await cloud.from('solo_tratos').select(COLUMNS).order('data', { ascending: false }).order('inicio', { ascending: false }).limit(1000);
    if (error) return;
    setList((old) => (JSON.stringify(old) === JSON.stringify(data) ? old : (data as Order[])));
    write(key, data);
  }, [on, key]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    setList(saved());
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`os:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'solo_tratos', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, key, reload]);
  return useMemo(() => ({ on, list }), [on, list]);
}
