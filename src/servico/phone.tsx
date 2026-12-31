import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Modal } from '../Access';
import { watch, type Fix } from '../recorder';
import { read, write } from '../storage';

/** O que pode atrapalhar a gravação. `economia` ligada é ruim; os outros, desligados. */
export type Ready = { exata: boolean; gps: boolean; avisos: boolean; bateria: boolean; economia: boolean; ligado: boolean };
export type Item = 'exata' | 'gps' | 'avisos' | 'bateria' | 'economia';
export type FieldJob = { servico: string; folha: string; titulo: string; chave: string; url: string; apikey: string; oeste: number; norte: number; leste: number; sul: number; mx: number; my: number; tolerancia: number; folga: number; /** Mesmo serviço depois de o aplicativo fechar: segue no mesmo arquivo. */ continua: boolean };
type Field = {
  acordado(o: { ligar: boolean }): Promise<void>; bateria(): Promise<{ livre: boolean }>; liberarBateria(): Promise<void>;
  pronto(): Promise<Ready>; resolver(o: { item: Item }): Promise<void>;
  gravar(o: FieldJob): Promise<void>; pararGravacao(): Promise<void>; pintou(o: { ate: number; metros?: number; ms?: number }): Promise<void>; pontos(o: { desde: number }): Promise<{ pontos: [number, number, number, number][] }>;
  guardar(o: { nome: string; texto?: string }): Promise<void>; guardado(o: { nome: string }): Promise<{ texto?: string }>;
  vigiar(o: { url?: string; apikey?: string; chave?: string }): Promise<void>; visto(o: { agora: string }): Promise<void>; avisar(o: { titulo: string; texto: string }): Promise<void>; lembretes(o: { itens: { id: string; em: number; titulo: string; texto: string }[] }): Promise<void>;
  addListener(event: 'ponto', fn: (f: Fix) => void): Promise<PluginListenerHandle>;
};
const field = registerPlugin<Field>('Campo');
/** Aplicativo Android já com esta parte. */
const has = () => Capacitor.isPluginAvailable('Campo');
/** Durante o serviço, o celular continua enviando com a tela apagada. */
export const stayAwake = (on: boolean) => { if (has()) field.acordado({ ligar: on }).catch(() => {}); };

/** Grava pelo serviço do Android, que não dorme com a tela apagada. Se ele não ligar, vai pelo caminho de antes. */
export async function record(job: FieldJob, onFix: (f: Fix) => void, onDenied: () => void): Promise<() => void> {
  const before = () => watch(onFix, (denied) => { if (denied) onDenied(); }, job.titulo, 'Serviço em andamento. Pode guardar o celular.', 0);
  if (!has()) return before();
  let off = false, other: (() => void) | null = null, t = 0;
  const sub = await field.addListener('ponto', onFix), leave = () => { clearTimeout(t); sub.remove().catch(() => {}); field.pararGravacao().catch(() => {}); };
  const change = async () => { leave(); const s = await before(); if (off) s(); else other = s; };
  try { await field.gravar(job); } catch (e: any) {
    if (e?.code === 'NEGADO') { leave(); onDenied(); return () => {}; }
    await change();
    return () => { off = true; other?.(); };
  }
  t = window.setTimeout(() => field.pronto().then((r) => { if (!r.ligado && !off) change(); }, () => {}), 4000);
  return () => { off = true; other ? other() : leave(); };
}
/** O que o Android recebeu depois desta hora. */
export const missed = async (since: number): Promise<Fix[]> => (has() ? (await field.pontos({ desde: since })).pontos.map(([time, longitude, latitude, accuracy]) => ({ time, longitude, latitude, accuracy })) : []);
export const painted = (until: number, metros = 0, ms = 0) => { if (has()) field.pintou({ ate: until, metros, ms }).catch(() => {}); };
export const nativeField = has;
/** Aviso de serviço novo com o aplicativo fechado. Sem dados, desliga. */
/** Lembretes que o próprio celular toca, até sem internet. A versão antiga do aplicativo não conhece. */
export const setReminders = (itens: { id: string; em: number; titulo: string; texto: string }[]) => { if (has()) field.lembretes({ itens }).catch(() => {}); };
export const watchNews = (o?: { url: string; apikey: string; chave: string }) => { if (has()) field.vigiar(o ?? {}).catch(() => {}); };
/** O aplicativo está na tela e já mostrou o que chegou: não precisa avisar de novo depois. Dois minutos de folga, para relógio adiantado não engolir um aviso. */
export const newsSeen = () => { if (has() && document.visibilityState === 'visible') field.visto({ agora: new Date(Date.now() - 12e4).toISOString() }).catch(() => {}); };
/** Notificação comum do celular, para quando a tela está apagada ou em outro aplicativo. */
export const notify = (titulo: string, texto: string) => { if (has() && document.visibilityState !== 'visible') field.avisar({ titulo, texto }).catch(() => {}); };
/** O armazenamento da página só chega ao disco de tempos em tempos: o celular que desliga perdia até um minuto. */
export const keepSafe = (name: string, v: unknown) => { if (has()) field.guardar({ nome: name, ...(v ? { texto: JSON.stringify(v) } : {}) }).catch(() => {}); };
export const readSafe = async (name: string): Promise<any> => { if (!has()) return null; try { return JSON.parse((await field.guardado({ nome: name })).texto ?? 'null'); } catch { return null; } };

const NEEDS: { id: Item; bad: (r: Ready) => boolean; name: string; why: string; must?: boolean }[] = [
  { id: 'gps', bad: (r) => !r.gps, name: 'Ligar a localização', why: 'Sem ela o serviço não é gravado.', must: true },
  { id: 'exata', bad: (r) => !r.exata, name: 'Permitir a localização exata', why: 'Escolha "Exata" e "Durante o uso do app".', must: true },
  { id: 'avisos', bad: (r) => !r.avisos, name: 'Permitir avisos', why: 'O celular avisa se o GPS parar no meio do serviço.' },
  { id: 'bateria', bad: (r) => !r.bateria, name: 'Deixar funcionar com a tela apagada', why: 'Sem isto, o Android pode fechar o aplicativo no bolso.' },
  { id: 'economia', bad: (r) => r.economia, name: 'Desligar a economia de bateria', why: 'Ela atrasa o GPS. O melhor é deixar o celular no carregador do trator.' },
];
/** Confere o celular antes de cada início. Com tudo certo, começa direto. */
export function useFieldReady() {
  const [state, setState] = useState<{ go: () => void; ready: Ready } | null>(null);
  const ask = (go: () => void) => { if (!has()) return go(); field.pronto().then((ready) => (NEEDS.some((n) => n.bad(ready)) ? setState({ go, ready }) : go()), go); };
  useEffect(() => {
    if (!state) return;
    // voltou da tela do Android: confere de novo
    const look = () => { if (document.visibilityState === 'visible') field.pronto().then((ready) => setState((s) => s && { ...s, ready })).catch(() => {}); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [!!state]);
  const left = state ? NEEDS.filter((n) => n.bad(state.ready)) : [], close = () => setState(null), fix = (id: Item) => field.resolver({ item: id }).then(() => field.pronto()).then((ready) => setState((s) => s && { ...s, ready })).catch(() => {});
  const dialog = state && (
    <Modal title={left.length ? 'Antes de iniciar' : 'Tudo certo'} onClose={close}>
      {left.length ? <ul className="field-ready">{left.map((n) => <li key={n.id}><div><b>{n.name}</b><span>{n.why}</span></div><button onClick={() => fix(n.id)}>Arrumar</button></li>)}</ul> : <p>O celular está pronto. Pode iniciar e guardar no bolso.</p>}
      <div className="row"><button className={left.length ? undefined : 'primary'} disabled={left.some((n) => n.must)} onClick={() => { close(); state.go(); }}>{left.length ? 'Iniciar mesmo assim' : 'Iniciar'}</button><button onClick={close}>Voltar</button></div>
    </Modal>
  );
  return { ask, dialog };
}

const LATER = 'syncronag-maps:bateria-depois';
/** Sem esta permissão, há celular que fecha o aplicativo no bolso para economizar bateria. O Android pergunta uma vez só. */
export function AskBattery() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!has()) return;
    const look = () => { if (document.visibilityState === 'visible') field.bateria().then(({ livre }) => setAsk(!livre && Date.now() > (Number(read(LATER)) || 0))).catch(() => {}); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  if (!ask) return null;
  return (
    <div className="ask-alerts" role="status">
      <p>Para o serviço não parar com a tela apagada, permita que o aplicativo funcione em segundo plano.</p>
      <button className="primary" onClick={() => { setAsk(false); field.liberarBateria().catch(() => {}); }}>Permitir</button>
      <button onClick={() => { write(LATER, Date.now() + 864e5); setAsk(false); }}>Agora não</button>
    </div>
  );
}
