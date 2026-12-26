import { useEffect, useRef, type PointerEvent as Drag } from 'react';

/** Os botões do mapa ficam sempre logo acima da folha, que muda de altura. */
export function useSheetTop() {
  useEffect(() => {
    const bar = document.querySelector('.opbar'), root = document.documentElement.style;
    if (!bar) return;
    const watch = new ResizeObserver(() => root.setProperty('--opbar', `${Math.round(innerHeight - bar.getBoundingClientRect().top)}px`));
    watch.observe(bar);
    return () => { watch.disconnect(); root.removeProperty('--opbar'); };
  });
}

/** Puxar a folha para cima ou para baixo. O dedo termina fora dela, então quem escuta o fim é a tela toda. */
export function useDrag() {
  const moved = useRef(false);
  return (up: () => void, down: () => void) => ({
    onPointerDown: (e: Drag) => {
      const from = e.clientY, off = () => { removeEventListener('pointerup', end); removeEventListener('pointercancel', off); };
      const end = (x: PointerEvent) => { off(); const d = x.clientY - from; if (Math.abs(d) < 24) return; moved.current = true; setTimeout(() => { moved.current = false; }, 50); (d < 0 ? up : down)(); };
      moved.current = false;
      addEventListener('pointerup', end);
      addEventListener('pointercancel', off);
    },
    // depois de puxar, o que estava embaixo do dedo não conta como toque
    onClickCapture: (e: { stopPropagation(): void; preventDefault(): void }) => { if (moved.current) { moved.current = false; e.stopPropagation(); e.preventDefault(); } },
  });
}

/** O botão voltar do Android, e o Esc, fecham o que está aberto em vez de sair do aplicativo. */
export function useBack(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const Watcher = (window as any).CloseWatcher;
    if (Watcher) { const w = new Watcher(); w.onclose = () => close.current(); return () => w.destroy(); }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close.current(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
}
