import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloud } from '../cloud';
import type { User } from '../session';
import { ordersKey, read, write } from '../storage';

/** Ordem de serviço. Sem `numero`, ainda não chegou ao servidor. */
export type Order = { id: string; campo: string; numero: string; tipo: string; data: string; inicio: string | null; fim: string | null; produto: string; dose: number | null; unidade: string; observacao: string; por: string | null; por_nome: string; criado_em: string; /** Por que o servidor não aceitou. Fica no aparelho até a pessoa descartar. */ recusada?: string };
export type Draft = Pick<Order, 'campo' | 'tipo' | 'data' | 'inicio' | 'fim' | 'produto' | 'dose' | 'unidade' | 'observacao'>;
const COLUMNS = 'id,campo,numero,tipo,data,inicio,fim,produto,dose,unidade,observacao,por,por_nome,criado_em';

export const SERVICES: [group: string, list: string[]][] = [
  ['Preparo do solo', ['Gradagem', 'Aração', 'Subsolagem', 'Terraplanagem', 'Terraço e curva de nível', 'Calagem', 'Gessagem']],
  ['Plantio e adubação', ['Plantio', 'Replantio', 'Adubação de plantio', 'Adubação de cobertura', 'Adubação orgânica', 'Adubação foliar']],
  ['Aplicação', ['Pulverização', 'Dessecação', 'Aplicação com drone', 'Controle de formiga']],
  ['Condução da lavoura', ['Irrigação', 'Capina', 'Roçada', 'Poda e desbrota']],
  ['Colheita', ['Colheita', 'Transporte da colheita']],
  ['Manutenção', ['Carreador e estrada', 'Cerca e porteira', 'Limpeza de área', 'Outro serviço']],
];

const FAIL: Record<string, string> = { SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.', OS_DATA: 'A data não pode ser no futuro.', 'row-level security': 'Você não pode fazer isto nesta ordem. Fale com o administrador.' };
const reason = (message: string) => Object.entries(FAIL).find(([k]) => message.includes(k))?.[1];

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

type Box = { list: Order[]; /** Registradas sem internet, na ordem em que foram feitas. */ waiting: (Draft & { id: string; por_nome: string; criado_em: string; recusada?: string })[] };

/** Ordens de serviço da empresa. Quem está no campo sem sinal registra igual: vai quando a internet voltar. */
export function useOrders(user: User | null) {
  const on = !!user && user.funcao !== 'VISITANTE' && user.papel !== 'SUPORTE', key = on ? ordersKey(user!.id) : '';
  const [box, setBox] = useState<Box>(() => (on ? read(key) : null) ?? { list: [], waiting: [] });
  const now = useRef(box), busy = useRef(false);
  const put = (b: Box) => { now.current = b; setBox((old) => (JSON.stringify(old) === JSON.stringify(b) ? old : b)); if (key) write(key, b); };

  const reload = useCallback(async () => {
    if (!on || !cloud || busy.current) return;
    busy.current = true;
    try {
      const sent = new Set<string>();
      for (const w of now.current.waiting.filter((x) => !x.recusada)) {
        const { por_nome: _, criado_em: __, recusada: ___, ...row } = w;
        // o mesmo id de novo não duplica: a resposta pode ter se perdido no caminho
        const { error } = await cloud.from('solo_tratos').upsert(row, { onConflict: 'id', ignoreDuplicates: true });
        if (!error) { sent.add(w.id); continue; }
        const why = reason(error.message);
        if (!why) return;
        // recusada de vez, como a de um talhão excluído: não trava as outras, e a pessoa fica sabendo
        put({ ...now.current, waiting: now.current.waiting.map((x) => (x.id === w.id ? { ...x, recusada: why } : x)) });
      }
      const { data, error } = await cloud.from('solo_tratos').select(COLUMNS).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(1000);
      // só sai da fila quando já aparece na lista
      if (!error) put({ waiting: now.current.waiting.filter((x) => !sent.has(x.id)), list: data as Order[] });
    } finally { busy.current = false; }
  }, [on, key]);
  useEffect(() => {
    if (!on || !cloud) return;
    put(read(key) ?? { list: [], waiting: [] });
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const every = setInterval(() => { if (now.current.waiting.some((x) => !x.recusada)) reload(); }, 30000);
    const live = cloud.channel(`os:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'solo_tratos', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(every); cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, key]);

  /** Devolve o número, ou vazio se ficou esperando a internet. */
  const create = useCallback(async (d: Draft): Promise<string> => {
    const id = crypto.randomUUID();
    const { data, error } = await cloud!.from('solo_tratos').insert({ id, ...d }).select(COLUMNS).single();
    if (data) { put({ ...now.current, list: [data as Order, ...now.current.list.filter((x) => x.id !== id)] }); return (data as Order).numero; }
    const why = reason(error?.message ?? '');
    if (why) throw new Error(why);
    put({ ...now.current, waiting: [...now.current.waiting, { id, ...d, por_nome: user!.nome, criado_em: new Date().toISOString() }] });
    return '';
  }, [key]);
  const change = useCallback(async (id: string, d: Draft) => {
    const { data, error } = await cloud!.from('solo_tratos').update(d).eq('id', id).select('id');
    if (error || !data.length) throw new Error(reason(error?.message ?? '') ?? (error ? 'Não consegui gravar. Verifique a internet e tente de novo.' : 'Esta ordem só pode ser corrigida por quem registrou, em até um dia, ou pelo administrador.'));
    await reload();
  }, [reload]);
  const discard = useCallback((id: string) => put({ ...now.current, waiting: now.current.waiting.filter((x) => x.id !== id) }), [key]);
  const remove = useCallback(async (id: string) => {
    const { error } = await cloud!.from('solo_tratos').delete().eq('id', id);
    if (error) throw new Error('Não consegui excluir. Verifique a internet e tente de novo.');
    await reload();
  }, [reload]);

  return useMemo(() => {
    const waiting: Order[] = box.waiting.map((w) => ({ ...w, numero: '', por: user?.id ?? null }));
    return { on, waiting: waiting.length, list: [...waiting.reverse(), ...box.list].sort((a, b) => b.data.localeCompare(a.data) || (b.inicio ?? '').localeCompare(a.inicio ?? '')), create, change, remove, discard, reload };
  }, [on, box, create, change, remove, discard, reload]);
}
export type Orders = ReturnType<typeof useOrders>;
export const canRegister = (u: User | null) => !!u && (u.papel === 'ADM' || u.funcao === 'OPERADOR' || u.funcao === 'TECNICO');
export const canFix = (u: User, o: Order) => !!o.numero && (u.papel === 'ADM' || (o.por === u.id && Date.now() - Date.parse(o.criado_em) < 864e5));
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const clock = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
