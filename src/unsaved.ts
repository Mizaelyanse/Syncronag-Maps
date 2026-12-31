import { useEffect, useRef } from 'react';
import { isApp } from './native';

/** O que está preenchido e ainda não foi guardado. Fechar a aba do navegador pergunta antes. */
const open = new Set<() => boolean>();
export const anyUnsaved = () => [...open].some((f) => f());
if (typeof window !== 'undefined' && !isApp) addEventListener('beforeunload', (e) => { if (anyUnsaved()) e.preventDefault(); });
export function useUnsaved(check: () => boolean) {
  const now = useRef(check); now.current = check;
  useEffect(() => { const f = () => now.current(); open.add(f); return () => { open.delete(f); }; }, []);
}
