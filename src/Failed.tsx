import { useState } from 'react';
import { truth } from './blame';

/** Não carregou: diz de quem foi a falha e deixa tentar de novo sem fechar a tela. */
export function Failed({ text = 'Não consegui carregar. Verifique a internet.', onRetry }: { text?: string; onRetry: () => unknown }) {
  const [busy, setBusy] = useState(false), [say, setSay] = useState(() => truth(text));
  const again = async () => { setBusy(true); try { await onRetry(); } catch { /* o texto já diz */ } finally { setBusy(false); setSay(truth(text)); } };
  return <p className="warn retry" role="alert"><span>{say}</span><button type="button" disabled={busy} onClick={again}>{busy ? 'Tentando' : 'Tentar de novo'}</button></p>;
}
