import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import type { Stocked, Tank } from './tanks';

/** Os silos e tonéis da empresa, ao vivo, e o saldo do estoque que alguns acompanham. */
export function useTanks(user: User | null) {
  const on = !!user && hasPlugin(user, 'toneis') && (user.papel === 'ADM' || user.papel === 'EDITOR'), [list, setList] = useState<Tank[]>([]), [stock, setStock] = useState<Stocked[]>([]);
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const [t, s] = await Promise.all([cloud.from('toneis').select('id,nome,tipo,capacidade,origem,ref,entrou,saiu,criado_em').order('criado_em'), cloud.from('estoque_itens').select('id,nome,categoria,unidade,saldo').eq('ativo', true).order('nome')]);
    if (t.data) setList(t.data as Tank[]);
    if (s.data) setStock(s.data as Stocked[]);
  }, [on]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    load();
    const live = cloud.channel(`toneis:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'toneis', filter: `empresa=eq.${user!.empresa}` }, () => { load(); })
      // a exclusão não traz a empresa: com o filtro, ela não chegaria
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'toneis' }, () => { load(); }).subscribe();
    // o estoque muda por outras telas: confere de minuto em minuto
    const wake = () => { if (document.visibilityState === 'visible') load(); }, every = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); clearInterval(every); document.removeEventListener('visibilitychange', wake); };
  }, [on, load]);
  return { on, list, stock, load };
}
export const tankFail = (e: { message: string } | null) => {
  if (!e) return;
  const m = e.message, n = (k: string) => m.match(new RegExp(`${k}\\|([^"|]*)`))?.[1]?.trim();
  throw new Error(m.includes('TONEL_FALTA') ? `Só tem ${n('TONEL_FALTA')} kg. Confira a quantidade.` : m.includes('TONEL_CHEIO') ? `Só cabem mais ${n('TONEL_CHEIO')} kg. Confira a quantidade, ou aumente quanto cabe.` : m.includes('TONEL_LIMITE') ? 'Cabem até 24 silos e tonéis. Exclua um antes.' : m.includes('TONEL_ACESSO') ? 'Só o Editor mexe nos tonéis.' : m.includes('TONEL_SUMIU') ? 'Este tonel foi excluído por outra pessoa.' : m.includes('TONEL_DATA') ? 'A data não pode ser no futuro.' : 'Não consegui gravar. Verifique a internet e tente de novo.');
};
