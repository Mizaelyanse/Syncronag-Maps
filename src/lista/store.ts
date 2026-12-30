import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, write } from '../storage';

/** A empresa trabalha pela Lista de serviços, por dia, e não pelo Cronograma, por data e hora. */
export const isLista = (u: User | null) => u?.jeito === 'lista';
export type Routine = { id: string; nome: string; campo: string | null; local: string | null; /** 0 é domingo. */ dias: number[]; /** Vazio: quem puder. */ pessoas: { id: string; nome: string }[] | null; prioridade: 1 | 2 | 3 | null; ativa: boolean; desde: string; ate: string | null };
export type Mark = { rotina: string; dia: string; feita: boolean; por: string | null; por_nome: string | null; em: string };
export type Support = { produtos: { id: string; nome: string; unidade: string }[]; implementos: { id: string; nome: string; largura: number }[]; maquinas: { id: string; nome: string }[] };
export const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const dow = (day: string) => new Date(`${day}T12:00`).getDay();
/** A rotina vale neste dia? */
export const falls = (r: Routine, day: string) => r.dias.includes(dow(day)) && day >= r.desde && (!r.ate || day < r.ate) && (r.ativa || !!r.ate);
export const everyDay = (r: Pick<Routine, 'dias'>) => (r.dias.length === 7 ? 'todo dia' : r.dias.length === 6 && !r.dias.includes(0) ? 'de segunda a sábado' : r.dias.length === 5 && !r.dias.includes(0) && !r.dias.includes(6) ? 'de segunda a sexta' : [...r.dias].sort().map((d) => WEEK[d]).join(', '));
export const mineRoutine = (r: Routine, me: string) => !r.pessoas?.length || r.pessoas.some((p) => p.id === me);

const key = (id: string) => `syncronag-maps:rotinas:${id}`;
/** Rotinas e o que já foi marcado, das últimas semanas. O que não foi feito fica como não feito, sem acumular. */
export function useRoutines(user: User | null) {
  const on = !!user && isLista(user) && hasPlugin(user, 'ordens') && user.funcao !== 'VISITANTE' && user.papel !== 'SUPORTE', name = on ? key(user!.id) : '';
  const [got, setGot] = useState<{ list: Routine[]; marks: Mark[] }>(() => { const v = name ? read(name) : null; return Array.isArray(v?.list) && Array.isArray(v?.marks) ? v : { list: [], marks: [] }; });
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const since = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
    const [r, m] = await Promise.all([cloud.from('rotinas').select('id,nome,campo,local,dias,pessoas,prioridade,ativa,desde,ate').order('nome'), cloud.from('rotinas_feitas').select('rotina,dia,feita,por,por_nome,em').gte('dia', since)]);
    if (r.error || m.error) return;
    const next = { list: r.data as Routine[], marks: m.data as Mark[] };
    setGot((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    write(name, next);
  }, [on, name]);
  useEffect(() => {
    if (!on || !cloud) return;
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`rotinas:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'rotinas_feitas', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).on('postgres_changes', { event: '*', schema: 'public', table: 'rotinas', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, reload]);
  return useMemo(() => ({ on, ...got, reload }), [on, got, reload]);
}
export type Routines = ReturnType<typeof useRoutines>;

/** Produtos e implementos que o operador pode escolher. Sem saldo e sem preço. Fica no aparelho, para funcionar sem sinal. */
export function useSupport(on: boolean): Support {
  const at = 'syncronag-maps:lista-apoio', [got, setGot] = useState<Support>(() => { const v = read(at); return { produtos: [], implementos: [], maquinas: [], ...(Array.isArray(v?.produtos) ? v : {}) }; });
  useEffect(() => { if (on && cloud) cloud.rpc('lista_apoio').then(({ data }) => { if (data) { setGot({ ...(data as Support), maquinas: (data as Support).maquinas ?? [] }); write(at, data); } }); }, [on]);
  return got;
}
