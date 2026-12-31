import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud, every } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, soilKey, write } from '../storage';
import { isTop, status, type Layer } from './interpret';
import type { Key, Values } from './parse';

export type SoilRow = { id: string; laudo: string; campo: string; safra?: string | null; data: string; laboratorio: string; descricao: string; de: number; ate: number; cultura: string; valores: Values; abaixo: Key[] };
export type ReportRow = { id: string; laboratorio: string; numero: string; data: string; arquivo: string; por_nome: string; safra?: string | null };

const COLUMNS = 'id,laudo,campo,safra,data,laboratorio,descricao,de,ate,cultura,valores,abaixo';

/** Resultados ligados aos talhões. Toda a empresa vê; quem envia e muda é a chefia. */
export function useSoil(user: User | null) {
  const on = !!user && hasPlugin(user, 'solo');
  // a 1.20 guardava em outro formato
  const [rows, setRows] = useState<SoilRow[]>(() => { const v = on ? read(soilKey(user!.id)) : null; return Array.isArray(v) ? v : v?.rows ?? []; });
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const data = await every<SoilRow>((from, to) => cloud!.from('solo_amostras').select(COLUMNS).order('data', { ascending: false }).order('de').order('id').range(from, to));
    if (!data) return;
    setRows((old) => (JSON.stringify(old) === JSON.stringify(data) ? old : data));
    write(soilKey(user!.id), data);
  }, [on, user?.id]);
  useEffect(() => {
    if (!on || !cloud) { setRows([]); return; }
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`solo:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'solo_amostras', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, user?.id, reload]);
  return useMemo(() => ({ on, rows, reload }), [on, rows, reload]);
}

const WORST = { bad: 0, low: 1, good: 2 };
/** A análise mais nova do talhão, com as camadas de cima para baixo, e a anterior para comparar. */
export function latest(rows: SoilRow[], campo: string, /** Vê como estava naquela análise. */ when?: string) {
  const own = rows.filter((r) => r.campo === campo), dates = [...new Set(own.map((r) => r.data))].filter((d) => !when || d <= when).sort().reverse();
  if (!dates.length) return null;
  const at = (d: string) => own.filter((r) => r.data === d).sort((a, b) => a.de - b.de || a.descricao.localeCompare(b.descricao));
  const layers = at(dates[0]), tops = layers.filter(isTop);
  // vários pontos no mesmo talhão: o resumo é o do pior
  const main = [...(tops.length ? tops : layers)].sort((a, b) => WORST[status(a).tone] - WORST[status(b).tone])[0];
  return { data: dates[0], laboratorio: layers[0].laboratorio, layers, main, before: dates[1] ? { data: dates[1], layers: at(dates[1]) } : null };
}
export type Latest = NonNullable<ReturnType<typeof latest>>;
export const ordered = (l: Latest): Layer[] => [l.main, ...l.layers.filter((x) => x !== l.main)];

const FAIL: Record<string, string> = {
  ESPACO_CHEIO: 'O armazenamento da fazenda acabou. Exclua um laudo antigo ou peça mais espaço ao suporte.',
  SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.', SOLO_ACESSO: 'Só o Escritório pode fazer isto.', SOLO_AMOSTRAS: 'O laudo precisa ter pelo menos uma amostra.',
};
export function check(error: { message: string } | null) {
  if (!error) return;
  throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.');
}
export const br = (iso: string) => iso.split('-').reverse().join('/');
export const num = (n: number, d = 2) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
