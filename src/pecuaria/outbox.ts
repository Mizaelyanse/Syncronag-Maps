import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import type { User } from '../session';
import { read, write } from '../storage';
import type { Animal, Lot } from './heads';

/** Um lançamento feito no curral. `em` é a hora de verdade; sem sinal, espera aqui e vai um por um. */
export type Kept = { id: string; name: Name; args: Record<string, any>; em: string; /** "Ordenha, 48 litros". */ text: string };
export type Name = 'pecuaria_ordenha' | 'pecuaria_evento' | 'pecuaria_girar' | 'tonel_mover' | 'tonel_descartar';
export const queueKey = (user: string) => `syncronag-maps:curral-fila:${user}`;
const noteKey = (user: string) => `syncronag-maps:curral-avisos:${user}`, CHANGED = 'syncronag:curral-fila';
/** Mais que isto sem resposta conta como sem sinal. O número do lançamento impede que entre duas vezes. */
const WAIT = 9000;

let owner = '', busy = false;
const list = (user = owner): Kept[] => { const v = user ? read(queueKey(user)) : null; return Array.isArray(v) ? v : []; };
const save = (l: Kept[], user = owner) => { write(queueKey(user), l); dispatchEvent(new Event(CHANGED)); };
export const waitingFor = (user: string) => list(user).length;
type Fail = { message: string; code?: string };
/** O servidor respondeu que não? Ou o pedido nem chegou? */
export const answered = (e: Fail) => !!e.code && e.code !== '20' && !/fetch|network|timeout|abort/i.test(e.message);
const ask = (name: string, args: Record<string, unknown>) => Promise.race([
  Promise.resolve(cloud!.rpc(name, args)).then((r) => r as { data: unknown; error: Fail | null }, (e) => ({ data: null, error: { message: String(e?.message ?? e) } as Fail })),
  new Promise<{ data: null; error: Fail }>((ok) => setTimeout(() => ok({ data: null, error: { message: 'timeout' } }), WAIT))]);

/** Lança agora, ou guarda no celular se não houver sinal. Devolve o erro do servidor, se ele recusou. */
export async function launch(k: Omit<Kept, 'em'>): Promise<{ error: Fail | null; kept: boolean }> {
  const item = { ...k, em: new Date().toISOString() }, user = owner;
  // guarda antes de tentar: se o aplicativo fechar no meio, o lançamento não some
  save([...list(user).filter((x) => x.id !== k.id), item], user);
  // já há coisa esperando: entra no fim da fila, para o servidor receber na ordem em que foi feito
  if (navigator.onLine !== false && list(user).length === 1 && !busy) {
    busy = true;
    try {
      const { error } = await ask(k.name, { p_id: k.id, ...k.args });
      if (!error || answered(error)) { save(list(user).filter((x) => x.id !== k.id), user); return { error, kept: false }; }
    } finally { busy = false; }
  } else flush();
  return { error: null, kept: true };
}

/** O que voltou diferente: foi para conferir, ou outra pessoa lançou o mesmo. */
export type Told = { id: string; text: string; how: 'conferir' | 'aviso'; what: string; em: string };
export async function flush(): Promise<void> {
  if (busy || !owner || !cloud || navigator.onLine === false) return;
  busy = true;
  const user = owner;
  try {
    for (;;) {
      const next = list(user)[0];
      if (!next || user !== owner) return;
      const { data, error } = await ask('pecuaria_entregar', { p_id: next.id, p_nome: next.name, p_args: next.args, p_em: next.em });
      if (error) return;
      const [how, ...rest] = String(data ?? 'ok').split('|');
      if (how === 'conferir' || how === 'aviso') { write(noteKey(user), [{ id: next.id, how, text: rest.join('|'), what: next.text, em: next.em }, ...told(user)].slice(0, 30)); dispatchEvent(new CustomEvent('syncronag:curral-aviso', { detail: { how, text: rest.join('|'), what: next.text } })); }
      save(list(user).filter((x) => x.id !== next.id), user);
      dispatchEvent(new Event('syncronag:curral-chegou'));
    }
  } finally { busy = false; }
}
const told = (user: string): Told[] => { const v = read(noteKey(user)); return Array.isArray(v) ? v : []; };

/** A fila deste celular. Envia sozinha quando o sinal volta, com a tela que estiver aberta. */
export function useOutbox(user: User | null) {
  const id = user && user.papel !== 'SUPORTE' ? user.id : '';
  const [items, setItems] = useState<Kept[]>(() => (id ? list(id) : [])), [notes, setNotes] = useState<Told[]>(() => (id ? told(id) : []));
  owner = id;
  useEffect(() => {
    if (!id) return;
    const see = () => { setItems(list(id)); setNotes(told(id)); }, go = () => { flush(); };
    see(); go();
    const t = setInterval(go, 10000), shown = () => { if (document.visibilityState === 'visible') go(); };
    addEventListener(CHANGED, see); addEventListener('syncronag:curral-aviso', see); addEventListener('online', go); document.addEventListener('visibilitychange', shown);
    return () => { clearInterval(t); removeEventListener(CHANGED, see); removeEventListener('syncronag:curral-aviso', see); removeEventListener('online', go); document.removeEventListener('visibilitychange', shown); };
  }, [id]);
  const forget = useCallback((n: string) => { write(noteKey(id), told(id).filter((x) => x.id !== n)); setNotes(told(id)); }, [id]);
  return useMemo(() => ({ items, notes, forget }), [items, notes, forget]);
}
export type Outbox = ReturnType<typeof useOutbox>;

const plus = (day: string, n: number) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const later = (a: string | null, b: string | null) => (!a || (b && b > a) ? b : a);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
/** O rebanho como está neste celular, com o que ainda não foi enviado. A carência do remédio de agora já vale para a ordenha de logo mais. */
export function withKept(animals: Animal[], lots: Lot[], queue: Kept[]): { animals: Animal[]; lots: Lot[] } {
  for (const k of queue) {
    if (k.name === 'pecuaria_evento') {
      const p = k.args.p, day = dayOf(k.em), hit = (a: Animal) => (p.animal ? a.id === p.animal : a.lote === p.lote);
      // no servidor, "3 dias" vale até o terceiro dia depois da aplicação
      const milk = p.carencia > 0 ? plus(day, p.carencia) : null, meat = p.carne > 0 ? plus(day, p.carne) : null;
      if (milk || meat) { animals = animals.map((a) => (hit(a) ? { ...a, carencia_ate: later(a.carencia_ate, milk), carne_ate: later(a.carne_ate, meat) } : a)); if (p.lote) lots = lots.map((l) => (l.id === p.lote ? { ...l, carencia_ate: later(l.carencia_ate, milk), carne_ate: later(l.carne_ate, meat) } : l)); }
      if (p.tipo === 'saude') animals = animals.map((a) => (hit(a) ? { ...a, saude: p.saude } : a));
      if (p.tipo === 'peso') animals = animals.map((a) => (a.id === p.animal ? { ...a, peso: p.quantidade } : a));
    }
    if (k.name === 'pecuaria_girar') animals = animals.map((a) => (k.args.p_animais.includes(a.id) ? { ...a, area: k.args.p_para } : a));
  }
  return { animals, lots };
}
/** Quanto a fila deste celular muda um tonel, em quilos. */
export const keptIn = (tank: string, queue: Kept[]) => queue.reduce((n, k) => {
  const a = k.args;
  if (a.p_tonel !== tank) return n;
  return n + (k.name === 'pecuaria_ordenha' ? a.p_litros * 1.03 : k.name === 'tonel_descartar' ? -a.p_quilos : k.name === 'tonel_mover' ? (a.p_tipo === 'entrada' ? a.p_quilos : -a.p_quilos) : 0);
}, 0);
/** Guarda a última resposta do servidor, para abrir sem sinal. */
export async function cached<T>(key: string, get: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const k = owner ? `syncronag-maps:curral:${owner}:${key}` : '', r = await Promise.resolve(get()).catch(() => ({ data: null, error: true }));
  if (r.data && !r.error) { if (k) write(k, r.data); return r.data as T; }
  return (k ? read(k) : null) as T | null;
}
/** Sair da conta apaga a cópia do rebanho. O que falta enviar fica, para quando a mesma pessoa voltar. */
export const dropHerd = (user: string) => { try { for (const k of Object.keys(localStorage)) if (k.startsWith(`syncronag-maps:curral:${user}:`)) localStorage.removeItem(k); } catch { /* sem armazenamento */ } };
