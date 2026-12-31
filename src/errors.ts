import { onServerFault } from './blame';
import { cloud } from './cloud';
import { isApp, VERSION } from './native';

/** Só o necessário para achar o defeito: sem endereço, sem dados da fazenda. */
const clean = (t: string) => t.replace(/https?:\/\/[^\s)]*\/([\w.-]+\.js)/g, '$1').replace(/https?:\/\/\S+/g, '(endereço)').replace(/-?\d{1,3}\.\d{4,}/g, '(número)');
// rede caindo não é defeito, e o aviso do navegador sobre tamanho de tela é inofensivo
const NOISE = /ResizeObserver|Failed to fetch|NetworkError|Load failed|network|aborted|AbortError|Script error/i;
const sent = new Set<string>();

/** Avisa o suporte de uma falha do sistema. Nunca atrapalha quem está usando. */
export function report(error: unknown, where = '') {
  try {
    const e = error as { message?: string; stack?: string } | null;
    const message = clean(String(e?.message ?? error ?? '')).slice(0, 300);
    if (!cloud || !import.meta.env.PROD || !message || NOISE.test(message) || sent.has(message) || sent.size >= 10) return;
    sent.add(message);
    cloud.rpc('registrar_erro', { p_mensagem: message, p_onde: clean(`${where}\n${e?.stack ?? ''}`).trim().slice(0, 1500), p_versao: VERSION, p_aplicativo: isApp, p_agente: navigator.userAgent.slice(0, 300) }).then(() => {}, () => {});
  } catch { /* relatar não pode causar outro erro */ }
}

export function watchErrors() {
  onServerFault((text) => report(new Error(text)));
  addEventListener('error', (e) => { if (e.error) report(e.error); });
  addEventListener('unhandledrejection', (e) => report(e.reason));
}
