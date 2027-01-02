import { useState } from 'react';
import { Modal } from '../Access';
import { closedText, isClosed } from '../os/shut';
import { SPRAY } from '../os/store';
import { read, write } from '../storage';
import { farmDate } from '../zone';
import type { Service } from './store';

/** O que se veste para aplicar defensivo. */
export const GEAR = ['Macacão e avental', 'Luvas', 'Botas', 'Máscara ou respirador', 'Óculos ou viseira', 'Touca árabe'];
const KEY = 'syncronag-maps:epi', had = (): string[] => { const l = read(KEY); return Array.isArray(l) ? l : []; };
/** Uma vez por serviço e por dia: quem só parou e continua não responde de novo. */
const stamp = (s: Service) => `${s.id}:${farmDate()}`;
/** Só a pulverização pede. Nos outros serviços, só quando o talhão ainda está fechado. */
export const needsGear = (s: Service) => (((!s.bracal && (s.tipo === 'pulverizacao' || SPRAY.includes(s.nome ?? ''))) || !!isClosed(s.campo)) && !had().includes(stamp(s)));
type Tell = (s: Service, itens: string[], falta: string | null) => void;

/** Pergunta antes de começar. Sem internet também: a resposta vai depois. */
export function useGear(tell: Tell, onLack: () => void) {
  const [asking, setAsking] = useState<{ s: Service; go: () => void } | null>(null);
  const ask = (s: Service, go: () => void) => (needsGear(s) ? setAsking({ s, go }) : go());
  const dialog = asking && <GearAsk s={asking.s} onClose={() => setAsking(null)} onReady={() => { const { s, go } = asking; write(KEY, [...had(), stamp(s)].slice(-40)); tell(s, GEAR, null); setAsking(null); go(); }} onLack={(have) => { const left = GEAR.filter((g) => !have.includes(g)); tell(asking.s, have, have.length ? left.join(', ') : 'não disse o quê'); setAsking(null); onLack(); }} />;
  return { ask, dialog };
}
function GearAsk({ s, onReady, onLack, onClose }: { s: Service; onReady: () => void; onLack: (have: string[]) => void; onClose: () => void }) {
  const [on, setOn] = useState<string[]>([]), closed = isClosed(s.campo), all = on.length === GEAR.length;
  return (
    <Modal loose title="Você está com o EPI?" onClose={onClose}>
      <p>{closed ? `Este talhão recebeu defensivo e está fechado até ${closedText(closed.ate)}. ` : ''}Marque o que você está usando.</p>
      <div className="gear">{GEAR.map((g) => <label key={g}><input type="checkbox" checked={on.includes(g)} onChange={(e) => setOn(e.target.checked ? [...on, g] : on.filter((x) => x !== g))} />{g}</label>)}</div>
      <div className="gear-acts"><button type="button" className="primary" disabled={!all} onClick={onReady}>Estou com tudo, começar</button><button type="button" disabled={all} onClick={() => onLack(on)}>Falta alguma coisa</button></div>
      <p className="solo-soft">Se faltar, o Escritório é avisado e o serviço não começa.</p>
    </Modal>
  );
}
