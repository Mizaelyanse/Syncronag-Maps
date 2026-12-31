import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cached, keptIn, type Kept } from '../pecuaria/outbox';
import { cloud, every } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { unitOf, waiting, type Move, type Stocked, type Tank, type TankKind } from './tanks';

/** Os silos e tonéis da empresa, ao vivo, e o saldo do estoque que alguns acompanham. */
export function useTanks(user: User | null, /** O que este celular ainda não enviou. */ queue: Kept[]) {
  const boss = !!user && (user.papel === 'ADM' || user.papel === 'EDITOR'), /** O operador recebe só os que o Escritório liberou para ele. */ on = !!user && hasPlugin(user, 'toneis') && (boss || user.funcao === 'OPERADOR' || user.funcao === 'TECNICO'), [list, setList] = useState<Tank[]>([]), [stock, setStock] = useState<Stocked[]>([]), /** Saídas que os operadores pediram para excluir. */ [asked, setAsked] = useState<Move[]>([]);
  /** Não deu para carregar: sem isto, a tela dizia que não há nenhum. */
  const [failed, setFailed] = useState(false);
  const seen = useRef<Tank[]>([]);
  seen.current = list;
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const [t, s, a] = await Promise.all([cached<Tank[]>('tonel-lista', () => cloud!.from('toneis').select('id,nome,tipo,capacidade,origem,ref,entrou,saiu,minimo,liberados,criado_em,centro,entram,cultura,armazem,proprio').order('criado_em')), !boss ? null : every<Stocked>((x, y) => cloud!.from('estoque_itens').select('id,nome,categoria,unidade,saldo').eq('ativo', true).order('nome').order('id').range(x, y)), user!.papel !== 'EDITOR' ? { data: null } : cloud.from('tonel_movimentos').select('id,tonel,tipo,quantidade,data,observacao,por_nome,criado_em,exclusao,motivo').not('exclusao', 'is', null).order('criado_em')]);
    setFailed(!t);
    if (t) setList(t);
    if (s) setStock(s);
    if (a.data) setAsked((a.data as Move[]).filter(waiting));
  }, [on, boss]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    load();
    const live = cloud.channel(`toneis:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'toneis', filter: `empresa=eq.${user!.empresa}` }, () => { load(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tonel_movimentos', filter: `empresa=eq.${user!.empresa}` }, () => { load(); })
      // a exclusão não traz a empresa, só o código: chega a de todas as fazendas, e aqui só vale a desta
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'toneis' }, ({ old }: any) => { if (seen.current.some((t) => t.id === old?.id)) load(); }).subscribe();
    // o estoque muda por outras telas: confere de minuto em minuto
    const wake = () => { if (document.visibilityState === 'visible') load(); }, every = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); clearInterval(every); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  const shown = useMemo(() => list.map((t) => { const k = keptIn(t.id, queue); return k > 0 ? { ...t, entrou: Number(t.entrou) + k } : k < 0 ? { ...t, saiu: Number(t.saiu) - k } : t; }), [list, queue]);
  return { on, list: shown, stock, asked, failed, load };
}
export const tankFail = (e: { message: string } | null, kind?: TankKind) => {
  const u = kind ? ` ${unitOf(kind)}` : '';
  if (!e) return;
  const m = e.message, n = (k: string) => m.match(new RegExp(`${k}\\|([^"|]*)`))?.[1]?.trim();
  throw new Error(m.includes('TONEL_EMPRESA') ? 'Esta empresa foi desativada. Escolha outra.' : m.includes('TONEL_FALTA') ? `Só tem ${n('TONEL_FALTA')}${u}. Confira a quantidade.` : m.includes('TONEL_CHEIO') ? `Só cabem mais ${n('TONEL_CHEIO')}${u}. Confira a quantidade, ou aumente quanto cabe.` : m.includes('TONEL_LIMITE') ? 'Cabem até 24 silos e tonéis. Exclua um antes.' : m.includes('TONEL_ACESSO') ? 'Você não tem mais permissão para mexer neste tonel. Fale com o Escritório.' : m.includes('TONEL_SUMIU') ? 'Este tonel foi excluído por outra pessoa.' : m.includes('TONEL_FROTA') ? 'Escolha uma frota cadastrada.' : m.includes('TONEL_ARMAZEM') ? 'Escolha um armazém cadastrado.' : m.includes('TONEL_ORIGEM') ? 'Diga de onde veio.' : m.includes('TONEL_MOTIVO') ? 'Diga o motivo do descarte.' : m.includes('TONEL_DESTINO') ? 'Diga para onde foi.' : m.includes('TONEL_PRECO') ? 'Informe o preço pago.' : m.includes('TONEL_DATA') ? 'A data não pode ser no futuro.' : 'Não consegui gravar. Verifique a internet e tente de novo.');
};
