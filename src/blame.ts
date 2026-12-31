/** De quem foi a última falha: da internet ou do servidor. Sem isto, todo erro mandava a pessoa olhar a internet. */
type Fault = { at: number; kind: 'net' | 'server' | 'refused'; what: string };
let last: Fault | null = null, tell: ((text: string) => void) | null = null;
const KEEP = 'syncronag-maps:falhas-servidor', FRESH = 30000;
const waiting = (): string[] => { try { const l = JSON.parse(localStorage.getItem(KEEP) ?? '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string').slice(0, 5) : []; } catch { return []; } };
const store = (l: string[]) => { try { l.length ? localStorage.setItem(KEEP, JSON.stringify(l.slice(0, 5))) : localStorage.removeItem(KEEP); } catch { /* sem espaço: só não avisa o suporte */ } };
/** Só o nome da função ou da tabela: nada da fazenda vai no aviso. */
const nameOf = (url: string) => url.split('?')[0].replace(/.*\/v1\//, '').slice(0, 60);

/** Quem avisa o suporte. Registrado na entrada, para este arquivo não depender do banco. */
export const onServerFault = (f: (text: string) => void) => { tell = f; };
export function noteReply(url: string, r: { status: number; ok: boolean }) {
  const what = nameOf(url);
  if (r.status >= 500) { last = { at: Date.now(), kind: 'server', what }; const text = `Servidor falhou (${r.status}): ${what}`, l = waiting(); if (!l.includes(text) && what !== 'rpc/registrar_erro') store([...l, text]); }
  else if (r.status >= 400) last = { at: Date.now(), kind: 'refused', what };
  // voltou a responder: agora o aviso chega
  else if (r.ok && tell && what !== 'rpc/registrar_erro') { const l = waiting(); if (l.length) { store([]); l.forEach(tell); } }
}
export const noteDown = () => { last = { at: Date.now(), kind: 'net', what: '' }; };

const ASK = /Verifique a internet(?: e o arquivo)?(?: e tente de novo)?\.?/;
/** Troca "Verifique a internet" pela verdade, quando a internet está boa e quem falhou foi o servidor. */
export function truth(text: string, now = Date.now(), online = navigator.onLine): string {
  if (!ASK.test(text) || !online || !last || last.kind === 'net' || now - last.at > FRESH) return text;
  if (last.kind === 'refused') { tell?.(`O servidor recusou: ${last.what}`); return text.replace(ASK, 'O sistema não aceitou, e não é a sua internet. O suporte vai ser avisado.'); }
  return text.replace(ASK, 'O defeito é no servidor, e não na sua internet. O suporte vai ser avisado.');
}
