import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, soilKey, write } from '../storage';
import { isTop, status, type Layer } from './interpret';
import type { Key, Values } from './parse';

export type SoilRow = { id: string; laudo: string; campo: string; data: string; laboratorio: string; descricao: string; de: number; ate: number; cultura: string; valores: Values; abaixo: Key[] };
export type Treatment = { id: string; campo: string; tipo: string; data: string; produto: string; dose: number | null; unidade: string; observacao: string; por_nome: string };
export type ReportRow = { id: string; laboratorio: string; numero: string; data: string; arquivo: string; por_nome: string };

const COLUMNS = 'id,laudo,campo,data,laboratorio,descricao,de,ate,cultura,valores,abaixo';

/** Resultados ligados aos talhões. Toda a empresa vê; quem envia e muda é o administrador. */
export function useSoil(user: User | null) {
  const on = !!user && hasPlugin(user, 'solo');
  const saved = () => { const s = on ? read(soilKey(user!.id)) : null; return Array.isArray(s) ? { rows: s as SoilRow[], treatments: [] } : (s as { rows: SoilRow[]; treatments: Treatment[] } | null) ?? { rows: [], treatments: [] }; };
  const [{ rows, treatments }, setAll] = useState(saved);
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const [a, t] = await Promise.all([
      cloud.from('solo_amostras').select(COLUMNS).order('data', { ascending: false }).order('de').limit(1000),
      cloud.from('solo_tratos').select('id,campo,tipo,data,produto,dose,unidade,observacao,por_nome').order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(1000),
    ]);
    if (a.error || t.error) return;
    const now = { rows: a.data as SoilRow[], treatments: t.data as Treatment[] };
    setAll((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now));
    write(soilKey(user!.id), now);
  }, [on, user?.id]);
  useEffect(() => {
    if (!on || !cloud) { setAll({ rows: [], treatments: [] }); return; }
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`solo:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'solo_amostras', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solo_tratos', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, user?.id, reload]);
  return useMemo(() => ({ on, rows, treatments, reload }), [on, rows, treatments, reload]);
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
  SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.', SOLO_ACESSO: 'Só o administrador, com o plugin ativo, pode fazer isto.', SOLO_AMOSTRAS: 'O laudo precisa ter pelo menos uma amostra.',
};
export function check(error: { message: string } | null) {
  if (!error) return;
  throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.');
}
export const br = (iso: string) => iso.split('-').reverse().join('/');
export const num = (n: number, d = 2) => n.toLocaleString('pt-BR', { maximumFractionDigits: d });
