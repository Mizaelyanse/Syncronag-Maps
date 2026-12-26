import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';

/** No celular, o menu de baixo aparece também nas telas principais. Dentro de um formulário não, para não perder o que foi digitado. */
export const PageNav = createContext<ReactNode>(null);
/** Tela cheia por cima do mapa, com o botão de voltar. */
export function Page({ icon, title, back, onBack, children }: { icon: IconName; title: string; back: string; onBack: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), nav = useContext(PageNav);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="solo-page" onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onBack(); }}>
      <header><button onClick={onBack}><Icon name="back" />{back}</button><Icon name={icon} /><h1>{title}</h1></header>
      <div className="solo-body"><div className="solo-width">{children}</div></div>
      {back === 'Mapa' && nav}
    </dialog>
  );
}
