import { useEffect, useRef, useState } from 'react';
import { cloud } from '../cloud';
import { isApp } from '../native';
import { read, write } from '../storage';
import { watchNews } from './phone';

/** Chave pública dos avisos. A privada fica só no servidor. */
const KEY = 'BCCibDx2jQ7cbuLbXNIYjYsV8kK6d5vOJ7K0v0lVI_5ebbcOj4W0UPZa5QHhEWViZXWzetL6HC1Dt1OQozwSCRM';
const LATER = 'syncronag-maps:avisos-depois';
const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent), installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const can = !isApp && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (t: string) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function join() {
  const reg = await navigator.serviceWorker.ready, sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) })), k = sub.toJSON().keys!;
  const { error } = await cloud!.rpc('aviso_ligar', { p_endereco: sub.endpoint, p_chave: k.p256dh, p_segredo: k.auth });
  if (error) throw new Error(error.message);
}
/** Ao sair da conta, este celular deixa de receber. */
export async function leaveAlerts() {
  watchNews();
  if (!can) return;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await cloud!.rpc('aviso_desligar', { p_endereco: sub.endpoint });
    await sub.unsubscribe();
  } catch { /* sem internet: quem entrar depois assume o aparelho */ }
}
/** Pede ao servidor para avisar os operadores, um aviso por pessoa. Falhar não atrapalha a ordem, que já foi salva. */
export const tellOperators = (servicos: string[]) => { if (servicos.length) cloud!.functions.invoke('avisar', { body: { servicos } }).catch(() => {}); };

/** Som e vibração de serviço novo com o aplicativo aberto. */
function ring() {
  navigator.vibrate?.([300, 150, 300]);
  try {
    const ctx = new AudioContext();
    [880, 1175].forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.22;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.2);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch { /* sem som */ }
}
/** Avisa quando entra um serviço que não estava na lista. O que já estava ao abrir não toca. */
export function useArrival(on: boolean, ready: boolean, ids: string[], onNew: (ids: string[]) => void) {
  const seen = useRef<Set<string> | null>(null), key = ids.join(), batch = useRef<string[]>([]), t = useRef(0), tell = useRef(onNew);
  tell.current = onNew;
  useEffect(() => {
    if (!on || !ready) return;
    const old = seen.current, fresh = old ? ids.filter((x) => !old.has(x)) : [];
    seen.current = new Set([...(old ?? []), ...ids]);
    if (!fresh.length) return;
    // o cronograma chega um por um: junta e avisa uma vez
    batch.current.push(...fresh);
    clearTimeout(t.current);
    t.current = window.setTimeout(() => { const all = batch.current; batch.current = []; ring(); tell.current(all); }, 500);
  }, [on, ready, key]);
}

/** Convite para ligar o aviso neste celular. Some depois de ligado. */
export function AskAlerts({ security }: { /** Na tela do suporte. */ security?: boolean } = {}) {
  const [state, setState] = useState<'ask' | 'busy' | 'fail' | 'off'>(() => (Date.now() < (Number(read(LATER)) || 0) ? 'off' : can ? (Notification.permission === 'default' ? 'ask' : 'off') : apple && !isApp && !installed ? 'ask' : 'off'));
  // já permitido: confere se o aparelho continua no nome desta pessoa
  useEffect(() => { if (can && Notification.permission === 'granted') join().catch(() => {}); }, []);
  if (state === 'off') return null;
  const later = () => { write(LATER, Date.now() + 7 * 864e5); setState('off'); };
  const allow = async () => {
    setState('busy');
    try {
      if ((await Notification.requestPermission()) !== 'granted') return later();
      await join();
      setState('off');
    } catch { setState('fail'); }
  };
  return (
    <div className={security ? 'ask-alerts inline' : 'ask-alerts'} role="status">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <p>{!can ? `Para receber ${security ? 'alerta de segurança' : 'aviso de serviço novo'} no iPhone: toque em compartilhar e em Adicionar à Tela de Início. Depois, abra por lá.` : state === 'fail' ? 'Não consegui ligar o aviso. Verifique a internet.' : security ? 'Receber neste aparelho um aviso de senhas erradas e de entradas no suporte?' : 'Receber aviso quando chegar serviço?'}</p>
      {can && <button className="primary" disabled={state === 'busy'} onClick={allow}>{state === 'fail' ? 'Tentar de novo' : 'Sim'}</button>}
      <button onClick={later}>{can ? 'Agora não' : 'Entendi'}</button>
    </div>
  );
}
