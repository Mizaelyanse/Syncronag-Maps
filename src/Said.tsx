import { useEffect, useRef, useState } from 'react';

/** O recado de que deu certo. Fica por cima de qualquer tela ou janela aberta: antes nascia no mapa, atrás delas. */
const EVENT = 'syncronag-maps:dito';
export const said = (text: string) => { dispatchEvent(new CustomEvent(EVENT, { detail: text })); };

export function Said() {
  const [now, setNow] = useState<{ text: string; n: number } | null>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { const hear = (e: Event) => { const text = String((e as CustomEvent<string>).detail ?? '').trim(); if (text) setNow((o) => ({ text, n: (o?.n ?? 0) + 1 })); }; addEventListener(EVENT, hear); return () => removeEventListener(EVENT, hear); }, []);
  // cada recado volta para a frente do que tiver aberto; WebView antigo, sem isto, mostra do jeito comum
  useEffect(() => { const b = box.current; if (!b || !now) return; try { if (b.matches(':popover-open')) b.hidePopover(); b.showPopover(); } catch { /* sem popover */ } const t = setTimeout(() => setNow(null), Math.min(9000, 4500 + now.text.length * 35)); return () => clearTimeout(t); }, [now]);
  return now && <div ref={box} popover="manual" className="toast said" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M7 12.500l3.300 3.300L17 9" /></svg><p>{now.text}</p></div>;
}
