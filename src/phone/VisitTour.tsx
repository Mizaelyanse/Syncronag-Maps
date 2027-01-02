import { useEffect, useLayoutEffect, useState } from 'react';
import { Modal } from '../Access';
import { read, write } from '../storage';
import { useBack } from './sheet';

/** Cada passo aponta um botão de verdade, na tela de verdade. `field`: com a ficha de um talhão aberta. */
type Step = { at: string; title: string; text: string; field?: boolean };
const STEPS: Step[] = [
  { at: '.maplibregl-ctrl-geolocate', title: 'Onde você está', text: 'Toque neste botão e permita a localização. Uma bolinha azul mostra você no mapa.' },
  { at: '.visit-go', title: 'Ir até um talhão', text: 'Toque em um talhão no mapa para abrir a ficha. Depois, toque em Navegar pelo trajeto e siga a linha vermelha.', field: true },
  { at: '.visit-go', title: 'Ir até um talhão', text: 'Toque em um talhão no mapa para abrir a ficha. Depois, toque em Abrir no Google Maps para ir até ele.', field: true },
  { at: '.op-nav .op-go', title: 'Anotar o que você viu', text: 'Toque aqui, escolha o talhão e escreva. Dá para juntar fotos. No fim, toque em Enviar para o Escritório. Sem sinal, a anotação vai depois, sozinha.' },
];
const KEY = (id: string) => `syncronag-maps:tutorial:${id}`;

/** Pergunta uma vez, na primeira entrada do visitante. */
export function VisitTour({ id, routed, hasField, again, onField, onClose }: { id: string; /** A fazenda desenhou as estradas. */ routed: boolean; hasField: boolean; /** Pediu para ver de novo: começa direto. */ again: boolean; /** Abre ou fecha a ficha de um talhão, para mostrar. */ onField: (open: boolean) => void; onClose: () => void }) {
  const steps = STEPS.filter((_, i) => (i === 1 ? routed && hasField : i === 2 ? !routed && hasField : true)), [n, setN] = useState(again ? 0 : -1), step = steps[n], [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const end = () => { write(KEY(id), true); onField(false); onClose(); };
  useBack(end);
  useEffect(() => { if (step) onField(!!step.field); }, [n]);
  // o botão pode mudar de lugar enquanto a ficha sobe
  useLayoutEffect(() => {
    if (!step) return;
    setBox(null);
    const look = () => { const r = document.querySelector(step.at)?.getBoundingClientRect(); setBox((old) => { const b = r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; return JSON.stringify(old) === JSON.stringify(b) ? old : b; }); };
    look();
    const t = setInterval(look, 120);
    return () => clearInterval(t);
  }, [n]);
  if (!step) return (
    <Modal loose title="Quer um tutorial rápido?" onClose={end}>
      <p>São {steps.length} passos: ver onde você está{hasField && ', chegar a um talhão'} e anotar o que viu.</p>
      <div className="tour-ask"><button className="primary" onClick={() => setN(0)}>Sim, quero ver</button><button onClick={end}>Não, obrigado</button></div>
    </Modal>
  );
  const low = !!box && box.y + box.h / 2 > innerHeight / 2, last = n === steps.length - 1;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Tutorial">
      {box ? <i className="tour-hole" style={{ left: box.x - 7, top: box.y - 7, width: box.w + 14, height: box.h + 14 }} /> : <i className="tour-dark" />}
      <div className="tour-say" style={box ? (low ? { bottom: innerHeight - box.y + 22 } : { top: box.y + box.h + 22 }) : { bottom: 120 }}>
        <small>{n + 1} de {steps.length}</small><h2>{step.title}</h2><p aria-live="polite">{step.text}</p>
        <div><button className="primary" autoFocus onClick={() => (last ? end() : setN(n + 1))}>{last ? 'Entendi' : 'Próximo'}</button>{n > 0 && <button onClick={() => setN(n - 1)}>Voltar</button>}{!last && <button className="quit" onClick={end}>Sair</button>}</div>
      </div>
    </div>
  );
}
export const tourSeen = (id: string) => !!read(KEY(id));
