import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Position } from 'geojson';
import { cloud } from '../cloud';
import { read, write } from '../storage';
import type { Service } from '../servico/store';

/** Falta uma muda aqui. Plantada: virou verde. */
export type Gap = { id: string; campo: string; linha: number; lng: number; lat: number; servico: string | null; contada_nome: string; contada_em: string; plantada_em: string | null; plantada_nome: string | null; plantio: string | null };
/** Quem está em cada linha, e o que já acabou. */
export type Taken = { servico: string; linha: number; pessoa: string | null; nome: string; feita: boolean };
export type Op = { t: 'falha'; id: string; l: number; lng: number; lat: number; em: string } | { t: 'tira' | 'desplanta'; id: string } | { t: 'planta'; id: string; em: string; l?: number; lng?: number; lat?: number } | { t: 'linha'; ls: number[]; feita: boolean; em: string };
type Sent = { s: string; campo: string; op: Op };
type Kept = { gaps: Gap[]; taken: Taken[]; queue: Sent[]; /** O servidor não aceitou: fica guardado para o suporte. */ refused?: Sent[] };
const EMPTY: Kept = { gaps: [], taken: [], queue: [] };

/** A OS é de contar falhas ou de replantar? As duas são braçais, com nome próprio. */
export const gapJob = (s: Pick<Service, 'nome' | 'local'>): 'contar' | 'replantar' | null => (s.local ? null : /^contar falhas$/i.test(s.nome ?? '') ? 'contar' : /^replantio$/i.test(s.nome ?? '') ? 'replantar' : null);
export const GAP_JOBS = ['Contar falhas', 'Replantio'];

/** O que o servidor tem mais o que ainda está só neste celular. Repetir uma marca não muda nada. */
export function applied(k: Kept, me: { id: string; nome: string }): { gaps: Gap[]; taken: Taken[] } {
  const gaps = new Map(k.gaps.map((g) => [g.id, g])), taken = new Map(k.taken.map((t) => [`${t.servico}|${t.linha}`, t]));
  for (const { s, campo, op } of k.queue) {
    if (op.t === 'falha') { if (!gaps.has(op.id)) gaps.set(op.id, { id: op.id, campo, linha: op.l, lng: op.lng, lat: op.lat, servico: s, contada_nome: me.nome, contada_em: op.em, plantada_em: null, plantada_nome: null, plantio: null }); }
    else if (op.t === 'tira') gaps.delete(op.id);
    else if (op.t === 'planta') { const g = gaps.get(op.id); if (g) { if (!g.plantada_em) gaps.set(op.id, { ...g, plantada_em: op.em, plantada_nome: me.nome, plantio: s }); } else if (op.l !== undefined) gaps.set(op.id, { id: op.id, campo, linha: op.l, lng: op.lng!, lat: op.lat!, servico: null, contada_nome: '', contada_em: op.em, plantada_em: op.em, plantada_nome: me.nome, plantio: s }); }
    else if (op.t === 'desplanta') { const g = gaps.get(op.id); if (g) { if (g.servico) gaps.set(op.id, { ...g, plantada_em: null, plantada_nome: null, plantio: null }); else gaps.delete(op.id); } }
    else if (op.t === 'linha') for (const l of op.ls) { const key = `${s}|${l}`; taken.set(key, { servico: s, linha: l, pessoa: me.id, nome: me.nome, feita: op.feita || !!taken.get(key)?.feita }); }
  }
  return { gaps: [...gaps.values()], taken: [...taken.values()] };
}

/** Tudo de uma tabela: o servidor entrega de mil em mil. */
async function every<T>(table: string, cols: string, tune: (q: any) => any): Promise<T[] | null> {
  const out: T[] = [];
  for (let from = 0; from < 60000; from += 1000) { const { data, error } = await tune(cloud!.from(table).select(cols)).range(from, from + 999); if (error) return null; out.push(...(data as T[])); if (data.length < 1000) break; }
  return out;
}

/** Falhas da empresa. O operador guarda no celular, e trabalha o dia inteiro sem sinal. */
export function useGaps(user: { id: string; nome: string; empresa: string } | null, /** Há talhão com linhas. */ on: boolean, /** Serviços de contar e replantar em aberto. */ jobs: string[], onNotice: (t: string) => void) {
  const key = user ? `syncronag-maps:falhas:${user.id}` : '', [turn, setTurn] = useState(0), box = useRef<Kept>(EMPTY), own = useRef(''), busy = useRef(false);
  if (own.current !== key) { own.current = key; const k = key ? read(key) : null; box.current = k && Array.isArray(k.queue) ? k : { ...EMPTY }; }
  const keep = useCallback(() => { if (key) write(key, box.current); setTurn((n) => n + 1); }, [key]);
  const load = useCallback(async () => {
    if (!cloud || !key || !on) return;
    const [gaps, taken] = await Promise.all([every<Gap>('falhas', 'id,campo,linha,lng,lat,servico,contada_nome,contada_em,plantada_em,plantada_nome,plantio', (q) => q.eq('velha', false).order('id')), every<Taken>('falhas_linhas', 'servico,linha,pessoa,nome,feita', (q) => q.order('servico').order('linha'))]);
    if (!gaps || !taken || own.current !== key) return;
    if (JSON.stringify([gaps, taken]) === JSON.stringify([box.current.gaps, box.current.taken])) return;
    box.current = { ...box.current, gaps, taken }; keep();
  }, [key, on, keep]);
  const flush = useCallback(async () => {
    if (!cloud || !key || busy.current || !box.current.queue.length) return;
    busy.current = true;
    try {
      while (box.current.queue.length && own.current === key) {
        const s = box.current.queue[0].s, n = box.current.queue.findIndex((x) => x.s !== s), part = box.current.queue.slice(0, Math.min(n < 0 ? Infinity : n, 300));
        const stop = new AbortController(), t = window.setTimeout(() => stop.abort(), 25000), { error } = await cloud.rpc('falhas_gravar', { p_servico: s, p_ops: part.map((x) => x.op) }).abortSignal(stop.signal);
        clearTimeout(t);
        if (error && !/SERVICO_(ACESSO|LIMITE)/.test(error.message)) return; // sem sinal: tenta de novo depois
        if (own.current !== key) return;
        if (error) { onNotice('O servidor não aceitou algumas marcas. Elas continuam guardadas no celular: avise o Escritório.'); box.current = { ...box.current, queue: box.current.queue.slice(part.length), refused: [...(box.current.refused ?? []), ...part] }; }
        // o que foi aceito passa a valer como vindo do servidor, até a próxima leitura
        else { const next = applied({ ...box.current, queue: part }, user!); box.current = { ...box.current, ...next, queue: box.current.queue.slice(part.length) }; }
        keep();
      }
      await load();
    } catch { /* fica na fila */ } finally { busy.current = false; }
  }, [key, keep, load]);
  const soon = useRef(0);
  const add = useCallback((s: Pick<Service, 'id' | 'campo'>, ...ops: Op[]) => { box.current = { ...box.current, queue: [...box.current.queue, ...ops.map((op) => ({ s: s.id, campo: s.campo, op }))] }; keep(); clearTimeout(soon.current); soon.current = window.setTimeout(flush, 2500); }, [keep, flush]);
  const jobKey = jobs.join();
  useEffect(() => { load(); }, [load, jobKey]);
  useEffect(() => {
    if (!key) return;
    flush();
    const wake = () => { if (document.visibilityState === 'visible') flush().then(load); }, t = setInterval(flush, 20000), live = on && cloud ? cloud.channel(`falhas:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'falhas_linhas', filter: `empresa=eq.${user!.empresa}` }, () => { clearTimeout(soon.current); soon.current = window.setTimeout(() => flush().then(load), 1500); }).subscribe() : null;
    addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(t); clearTimeout(soon.current); if (live) cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [key, on, flush, load]);
  const view = useMemo(() => (user ? applied(box.current, user) : { gaps: [], taken: [] }), [turn, key, user?.nome]);
  return { ...view, add, load, flush, waiting: box.current.queue.length };
}
export type Gaps = ReturnType<typeof useGaps>;

/** As mudas para repor de um talhão, linha por linha, das com mais falhas para as com menos. */
export function gapReport(gaps: Gap[], campo: string) {
  const own = gaps.filter((g) => g.campo === campo), open = own.filter((g) => !g.plantada_em), by = new Map<number, number>();
  for (const g of open) by.set(g.linha, (by.get(g.linha) ?? 0) + 1);
  const names = [...new Set(own.map((g) => g.contada_nome).filter(Boolean))], last = own.map((g) => g.contada_em).sort().at(-1);
  return { all: own, open, done: own.length - open.length, lines: [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]), names, last, /** Com 10% de sobra. */ buy: Math.ceil(open.length * 1.1 - 1e-9) };
}
export const spot = (g: Gap): Position => [g.lng, g.lat];
