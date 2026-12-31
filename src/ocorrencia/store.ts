import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { read, write } from '../storage';

export type Motive = 'quebrou' | 'pneu' | 'chuva' | 'diesel' | 'acidente' | 'outro';
export type Occurrence = { id: string; motivo: Motive; gravidade: 'simples' | 'seria' | 'acidente'; texto: string | null; parado: boolean; servico: string | null; ordem: string | null; maquina: string | null; maquina_nome: string; campo: string | null; local: string | null; pessoa: string | null; pessoa_nome: string; inicio_em: string; fim_em: string | null; fim_por: string | null; conferida_em: string | null; conferida_por: string | null; notas: { em: string; por: string; texto: string }[] };
const COLUMNS = 'id,motivo,gravidade,texto,parado,servico,ordem,maquina,maquina_nome,campo,local,pessoa,pessoa_nome,inicio_em,fim_em,fim_por,conferida_em,conferida_por,notas';
export const MOTIVES: { id: Motive; name: string; art: string }[] = [
  { id: 'quebrou', name: 'Quebrou', art: 'M14.500 6.500a4.500 4.500 0 0 1 5.800-3l-3 3 .5 2.200 2.200.5 3-3a4.500 4.500 0 0 1-6 5.500L8 20.500a2.100 2.100 0 0 1-3-3z' },
  { id: 'pneu', name: 'Pneu furado', art: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z M12 3v3 M12 18v3 M3 12h3 M18 12h3' },
  { id: 'chuva', name: 'Chuva', art: 'M7 15a4.500 4.500 0 0 1 .5-9 5.500 5.500 0 0 1 10.500 1.500A3.800 3.800 0 0 1 17.500 15z M8 18l-1 3 M12.500 18l-1 3 M17 18l-1 3' },
  { id: 'diesel', name: 'Sem diesel', art: 'M5 20V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14 M3.500 20h11 M7.500 8h3v3h-3z M13 11h2.500v5a1.750 1.750 0 0 0 3.500 0V9.500L16.500 7' },
  { id: 'acidente', name: 'Acidente', art: 'M9.500 4h5v5.500H20v5h-5.500V20h-5v-5.500H4v-5h5.500z' },
  { id: 'outro', name: 'Outro', art: 'M12 3.500L2.500 20h19z M12 10v4.500 M12 17.500v0' },
];
export const motiveName = (m: Motive) => MOTIVES.find((x) => x.id === m)?.name ?? 'Ocorrência';
/** Séria já resolvida: o trator segue trabalhando, mas fica sinalizado até alguém conferir. */
export const toCheck = (o: Occurrence) => !!o.fim_em && o.gravidade === 'seria' && !o.conferida_em;

const day = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }, H = 36e5;
/** Minutos perdidos. Dentro do mesmo dia conta tudo; de um dia para o outro, só das 6 às 18 horas: a noite não entra na conta. */
export function lost(o: Pick<Occurrence, 'inicio_em' | 'fim_em' | 'parado'>, now = Date.now()): number {
  if (!o.parado) return 0;
  const a = Date.parse(o.inicio_em), b = Math.max(a, o.fim_em ? Date.parse(o.fim_em) : now);
  if (day(a) === day(b)) return Math.round((b - a) / 6e4);
  let sum = 0;
  for (let d = day(a); d <= b; d = day(d + 26 * H)) sum += Math.max(0, Math.min(b, d + 18 * H) - Math.max(a, d + 6 * H));
  return Math.round(sum / 6e4);
}
export const clock = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`);
/** Desde quando está aberta. De um dia para o outro diz a hora em que começou: a noite não é hora perdida, e "há 0 min" enganaria. */
export function since(o: Pick<Occurrence, 'inicio_em'>, now = Date.now()): string {
  const a = Date.parse(o.inicio_em), t = new Date(a), hour = `${t.getHours()}h${t.getMinutes() ? String(t.getMinutes()).padStart(2, '0') : ''}`;
  if (a >= day(now)) return `há ${clock(Math.max(1, Math.round((now - a) / 6e4)))}`;
  return `desde ${a >= day(day(now) - 12 * H) ? 'ontem' : `${String(t.getDate()).padStart(2, '0')}/${String(t.getMonth() + 1).padStart(2, '0')}`}, ${hour}`;
}
/** Quanto parou, depois de resolvida. */
export const stoppedFor = (o: Pick<Occurrence, 'inicio_em' | 'fim_em' | 'parado'>) => { const min = lost(o); return min || !o.fim_em || day(Date.parse(o.inicio_em)) === day(Date.parse(o.fim_em)) ? `parou por ${clock(min)}` : 'parou só à noite'; };
/** Horas perdidas no mês, por motivo ou por máquina, da maior para a menor. */
export function lostBy(list: Occurrence[], by: 'motivo' | 'maquina', now = Date.now()): { name: string; min: number; n: number }[] {
  const map = new Map<string, { min: number; n: number }>();
  for (const o of list) { const k = by === 'motivo' ? motiveName(o.motivo) : o.maquina_nome || 'Sem máquina', v = map.get(k) ?? { min: 0, n: 0 }; map.set(k, { min: v.min + lost(o, now), n: v.n + 1 }); }
  return [...map].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.min - a.min || b.n - a.n);
}

/** O operador recebe só as dele; Escritório e chefia, todas. */
export function useOccurrences(user: User | null) {
  const on = !!user && hasPlugin(user, 'servico') && user.funcao !== 'VISITANTE' && user.papel !== 'SUPORTE', key = on ? `syncronag-maps:ocorrencias:${user!.id}` : '';
  const [list, setList] = useState<Occurrence[]>(() => { const v = key ? read(key) : null; return Array.isArray(v) ? v : []; }), [ready, setReady] = useState(false);
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const { data, error } = await cloud.from('ocorrencias').select(COLUMNS).order('inicio_em', { ascending: false }).limit(1000);
    if (error) return;
    setReady(true);
    setList((old) => (JSON.stringify(old) === JSON.stringify(data) ? old : (data as Occurrence[])));
    write(key, data);
  }, [on, key]);
  useEffect(() => {
    if (!on || !cloud) return;
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`ocorrencias:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'ocorrencias', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, reload]);
  return useMemo(() => ({ on, ready, list, reload }), [on, ready, list, reload]);
}

export type Phone = { nome: string; funcao: string; telefone: string };
/** Para quem ligar em um acidente. Fica no aparelho: no acidente pode não haver sinal de internet. */
export function useChiefs(on: boolean): Phone[] {
  const at = 'syncronag-maps:telefones', [got, setGot] = useState<Phone[]>(() => { const v = read(at); return Array.isArray(v) ? v : []; });
  useEffect(() => { if (on && cloud) cloud.rpc('telefones_da_chefia').then(({ data }) => { if (Array.isArray(data)) { setGot(data as Phone[]); write(at, data); } }); }, [on]);
  return got;
}

/** O que esta pessoa já abriu em Ocorrências: a faixa do mapa e o número do menu são só para o que é novo. A ocorrência continua lá até alguém encerrar. */
export function useSeen(userId: string | undefined, looking: boolean, ids: string[]): (id: string) => boolean {
  const key = userId ? `syncronag-maps:ocorrencias-vistas:${userId}` : '', [seen, setSeen] = useState<string[]>([]), now = ids.join();
  useEffect(() => { const v = key ? read(key) : null; setSeen(Array.isArray(v) ? v : []); }, [key]);
  useEffect(() => { if (!looking || !key) return; setSeen((old) => { const add = now.split(',').filter((i) => i && !old.includes(i)); if (!add.length) return old; const all = [...old, ...add].slice(-300); write(key, all); return all; }); }, [looking, key, now]);
  return (id) => seen.includes(id);
}
