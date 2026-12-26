import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { unitOf, waiting, type Fleet, type Move, type Stocked, type Tank, type TankKind } from './tanks';

/** Os silos e tonéis da empresa, ao vivo, e o saldo do estoque que alguns acompanham. */
export function useTanks(user: User | null) {
  const boss = !!user && (user.papel === 'ADM' || user.papel === 'EDITOR'), /** O operador recebe só os que o Editor liberou para ele. */ on = !!user && hasPlugin(user, 'toneis') && (boss || user.funcao === 'OPERADOR' || user.funcao === 'TECNICO'), [list, setList] = useState<Tank[]>([]), [stock, setStock] = useState<Stocked[]>([]), /** Saídas que os operadores pediram para excluir. */ [asked, setAsked] = useState<Move[]>([]);
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const [t, s, a] = await Promise.all([cloud.from('toneis').select('id,nome,tipo,capacidade,origem,ref,entrou,saiu,minimo,liberados,criado_em').order('criado_em'), !boss ? { data: null } : cloud.from('estoque_itens').select('id,nome,categoria,unidade,saldo').eq('ativo', true).order('nome'), user!.papel !== 'EDITOR' ? { data: null } : cloud.from('tonel_movimentos').select('id,tonel,tipo,quantidade,data,observacao,por_nome,criado_em,exclusao').not('exclusao', 'is', null).order('criado_em')]);
    if (t.data) setList(t.data as Tank[]);
    if (s.data) setStock(s.data as Stocked[]);
    if (a.data) setAsked((a.data as Move[]).filter(waiting));
  }, [on, boss]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    load();
    const live = cloud.channel(`toneis:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'toneis', filter: `empresa=eq.${user!.empresa}` }, () => { load(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tonel_movimentos', filter: `empresa=eq.${user!.empresa}` }, () => { load(); })
      // a exclusão não traz a empresa: com o filtro, ela não chegaria
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'toneis' }, () => { load(); }).subscribe();
    // o estoque muda por outras telas: confere de minuto em minuto
    const wake = () => { if (document.visibilityState === 'visible') load(); }, every = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); clearInterval(every); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  return { on, list, stock, asked, load };
}
/** As frotas cadastradas, para escolher na saída. Nulo enquanto carrega. */
export function useFleets(on: boolean) {
  const [list, setList] = useState<Fleet[] | null>(null);
  useEffect(() => {
    if (!on || !cloud) return;
    let live = true, t = 0;
    const load = () => { cloud!.rpc('frotas').then(({ data }) => { if (!live) return; if (data) setList(data as Fleet[]); else t = window.setTimeout(load, 4000); }); };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [on]);
  return list;
}
export const tankFail = (e: { message: string } | null, kind?: TankKind) => {
  const u = kind ? ` ${unitOf(kind)}` : '';
  if (!e) return;
  const m = e.message, n = (k: string) => m.match(new RegExp(`${k}\\|([^"|]*)`))?.[1]?.trim();
  throw new Error(m.includes('TONEL_FALTA') ? `Só tem ${n('TONEL_FALTA')}${u}. Confira a quantidade.` : m.includes('TONEL_CHEIO') ? `Só cabem mais ${n('TONEL_CHEIO')}${u}. Confira a quantidade, ou aumente quanto cabe.` : m.includes('TONEL_LIMITE') ? 'Cabem até 24 silos e tonéis. Exclua um antes.' : m.includes('TONEL_ACESSO') ? 'Você não tem mais permissão para mexer neste tonel. Fale com o Editor.' : m.includes('TONEL_SUMIU') ? 'Este tonel foi excluído por outra pessoa.' : m.includes('TONEL_FROTA') ? 'Escolha uma frota cadastrada.' : m.includes('TONEL_PRECO') ? 'Informe o preço pago.' : m.includes('TONEL_DATA') ? 'A data não pode ser no futuro.' : 'Não consegui gravar. Verifique a internet e tente de novo.');
};
