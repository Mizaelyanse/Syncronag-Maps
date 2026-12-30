import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, write } from '../storage';
import type { Hours } from './rules';

export type Span = { servico: string; pessoa: string; dia: string; ordem: string | null; pessoa_nome: string; comecou_em: string; sistema_fim: string | null; informado_fim: string | null; confirmado_fim: string | null; situacao: 'aberta' | 'certa' | 'conferir' | 'confirmada' | 'contestada'; nota: string; conferido_por: string | null };
export type Notice = { id: string; servico: string | null; pessoa: string; pessoa_nome: string; tipo: 'fora' | 'esqueci' | 'ocorrencia' | 'continua'; em: string };
export type Change = { id: string; origem: 'operador' | 'chefia'; servico: string | null; ordem: string | null; de: string; pessoa: string | null; pessoa_nome: string; quem: string | null; quem_nome: string; o_que: string; campo: string | null; onde: string; em: string; ate: string | null; situacao: 'aberta' | 'assumida' | 'versoes' | 'recebida'; respostas: { id: string; nome: string; resposta: 'fui_eu' | 'outra' | 'nao_sei'; em: string }[]; recebida_em: string | null; nova_ordem: string | null };
export const hoursFail = (e: { message: string } | null) => { if (e) throw new Error(e.message.includes('HORA_ORDEM') ? 'Confira a ordem das horas: início, almoço, volta e saída.' : e.message.includes('HORA_MOTIVO') ? 'Escreva o motivo.' : e.message.includes('DESLIGADA') ? 'Esta fazenda desligou a mudança de serviço.' : e.message.includes('ACESSO') ? 'Você não tem permissão para isto.' : 'Não consegui salvar. Verifique a internet e tente de novo.'); };
/** Horário, conferência e mudanças. Na Lista de serviços, tudo vazio. */
export function useHours(user: User | null) {
  const on = !!user && !!cloud && user.jeito !== 'lista' && hasPlugin(user, 'servico') && user.papel !== 'SUPORTE' && user.funcao !== 'VISITANTE', key = on ? `syncronag-maps:horario:${user!.id}` : '';
  const [data, setData] = useState<{ hours: Hours[]; spans: Span[]; notices: Notice[]; changes: Change[] }>(() => { const v = key ? read(key) : null; return v?.hours ? v : { hours: [], spans: [], notices: [], changes: [] }; });
  const load = useCallback(async () => {
    if (!on) return;
    const since = new Date(Date.now() - 45 * 864e5).toISOString();
    const [h, s, n, c] = await Promise.all([cloud!.from('horarios').select('fazenda,dias,inicio,almoco,volta,saida,tolerancia,mudancas'), cloud!.from('servicos_horas').select('servico,pessoa,dia,ordem,pessoa_nome,comecou_em,sistema_fim,informado_fim,confirmado_fim,situacao,nota,conferido_por').gte('dia', since.slice(0, 10)).order('dia', { ascending: false }).limit(1000), cloud!.from('horario_avisos').select('id,servico,pessoa,pessoa_nome,tipo,em').gte('em', since).order('em', { ascending: false }).limit(1000), cloud!.from('mudancas').select('id,origem,servico,ordem,de,pessoa,pessoa_nome,quem,quem_nome,o_que,campo,onde,em,ate,situacao,respostas,recebida_em,nova_ordem').order('em', { ascending: false }).limit(500)]);
    if (h.error || s.error || n.error || c.error) return;
    const v = { hours: h.data as Hours[], spans: s.data as Span[], notices: n.data as Notice[], changes: c.data as Change[] };
    setData((o) => (JSON.stringify(o) === JSON.stringify(v) ? o : v)); write(key, v);
  }, [on, key]);
  useEffect(() => {
    if (!on) return;
    load();
    const wake = () => { if (document.visibilityState === 'visible') load(); }, t = setInterval(wake, 60000), live = cloud!.channel(`mudancas:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'mudancas', filter: `empresa=eq.${user!.empresa}` }, () => { load(); }).subscribe();
    addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(t); cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  return useMemo(() => ({ on, ...data, load }), [on, data, load]);
}
export type HoursKit = ReturnType<typeof useHours>;
/** Quem pode ter mandado mudar: a chefia e o Escritório. */
export function useHeads(on: boolean): { id: string; nome: string }[] {
  const [list, setList] = useState<{ id: string; nome: string }[]>([]);
  useEffect(() => { if (on && cloud) cloud.rpc('quem_manda').then(({ data }) => { if (data) setList(data as typeof list); }); }, [on]);
  return list;
}
