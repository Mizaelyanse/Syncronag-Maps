import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export type MoreItem = { label: string; run: () => void; danger?: boolean; disabled?: boolean } | false | null | undefined | '';
/** O que não é do dia a dia fica aqui: três pontinhos, ou um botão com texto, que abrem a lista. */
export function More({ items, of, label, disabled }: { items: MoreItem[]; /** De que é, para quem usa leitor de tela. */ of: string; /** Texto no lugar dos três pontinhos. */ label?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null), list = items.filter((i): i is Exclude<MoreItem, false | null | undefined | ''> => !!i);
  if (!list.length) return null;
  return <><button ref={button} type="button" className={label ? 'row-more-text' : 'row-more'} aria-haspopup="menu" aria-expanded={open} aria-label={label ? undefined : `Mais opções: ${of}`} disabled={disabled} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>{label ?? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12v0 M12 12v0 M19 12v0" /></svg>}</button>
    {open && <List anchor={button.current!} of={of} list={list} onClose={() => { setOpen(false); button.current?.focus(); }} />}</>;
}
function List({ anchor, of, list, onClose }: { anchor: HTMLElement; of: string; list: Exclude<MoreItem, false | null | undefined | ''>[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // por cima de tudo, até de outra janela, e sem ser cortada pela tabela
  useLayoutEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    const a = anchor.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight;
    d.style.left = `${Math.max(8, Math.min(a.right - w, innerWidth - w - 8))}px`;
    d.style.top = `${a.bottom + 4 + h > innerHeight - 8 ? Math.max(8, a.top - h - 4) : a.bottom + 4}px`;
  }, []);
  useEffect(() => { addEventListener('resize', onClose); return () => removeEventListener('resize', onClose); }, []);
  return (
    <dialog ref={ref} className="row-more-list" role="menu" aria-label={`Opções: ${of}`} onClick={(e) => { e.stopPropagation(); if (e.target === ref.current) onClose(); }} onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const all = [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')], i = all.indexOf(document.activeElement as HTMLButtonElement); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus(); } }}>
      {list.map((i) => <button key={i.label} type="button" role="menuitem" className={i.danger ? 'danger' : ''} disabled={i.disabled} onClick={() => { onClose(); i.run(); }}>{i.label}</button>)}
    </dialog>
  );
}
