import { useState } from 'react';

/** Quantas linhas pedir de cada vez. */
export const STEP = 200;
/** Diz que a lista não acabou ali, e traz mais. Sem isto, parecia que o resto não existia. */
export function ShowMore({ shown, limit, onMore }: { shown: number; /** Quantas foram pedidas. */ limit: number; onMore: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  if (shown < limit) return null;
  return <p className="show-more"><span>Mostrando os {shown.toLocaleString('pt-BR')} mais novos.</span> <button type="button" disabled={busy} onClick={async () => { setBusy(true); try { await onMore(); } finally { setBusy(false); } }}>{busy ? 'Buscando' : 'Ver mais'}</button></p>;
}
