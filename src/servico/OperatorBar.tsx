import { useState } from 'react';
import type { Crop, Field } from '../types';
import { isApp } from '../native';
import { KindArt } from './Kinds';
import { colorOf, kindOf, type Service, type Working } from './store';

const Play = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l13-7.500z" fill="currentColor" /></svg>;
const Stop = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.500" y="5.500" width="13" height="13" rx="1.500" fill="currentColor" /></svg>;
const Pause = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z" fill="currentColor" /></svg>;
const Check = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500" fill="none" stroke="currentColor" strokeWidth="3.200" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Barra de quem trabalha no campo: desenho grande, número do talhão e um botão por vez. */
export function OperatorBar({ list, fields, crops, working, selected, onPick, onStart, onStop }: {
  list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null;
  onPick: (campo: string | null) => void; onStart: (s: Service) => void; onStop: (done: boolean) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const number = (s: Service) => fields.find((f) => f.id === s.campo)?.number ?? '?';
  if (working) {
    const s = working.service, k = kindOf(s.tipo), color = colorOf(s, crops);
    return (
      <section className="opbar running" aria-label="Serviço em andamento">
        {asking ? <>
          <div className="op-ask">
            <button className="later" onClick={() => { setAsking(false); onStop(false); }}><i><Pause /></i>Volto depois</button>
            <button className="finish" onClick={() => { setAsking(false); onStop(true); }}><i><Check /></i>Terminei</button>
          </div>
          <button className="link" onClick={() => setAsking(false)}>Continuar trabalhando</button>
        </> : <>
          <KindArt kind={s.tipo} color={color} />
          <div className="op-text"><b>{number(s)}</b><span>{k.name}</span></div>
          <div className="op-pct"><b>{working.percent}%</b><i><u style={{ width: `${working.percent}%`, background: color }} /></i></div>
          <button className="round stop" aria-label="Parar o serviço" onClick={() => setAsking(true)}><Stop /></button>
          <p className={working.phase === 'on' && !working.blind ? 'live' : 'wait'} role="status">{working.blind ? 'Procurando o sinal do GPS.' : working.phase === 'on' ? (isApp ? 'Trabalhando. Pode guardar o celular.' : 'Trabalhando. Deixe a tela ligada.') : working.phase === 'indo' ? `Vá até o talhão ${number(s)}.` : 'Você saiu do talhão. Volte para continuar.'}</p>
        </>}
      </section>
    );
  }
  const here = list.filter((s) => s.campo === selected), one = here.find((s) => s.id === chosen) ?? (here.length === 1 ? here[0] : undefined);
  if (one) {
    return (
      <section className="opbar ready" aria-label={`Talhão ${number(one)}, ${kindOf(one.tipo).name}`}>
        <KindArt kind={one.tipo} color={colorOf(one, crops)} />
        <div className="op-text"><b>{number(one)}</b><span>{kindOf(one.tipo).name}</span>{one.feito > 0 && <small>{one.feito}% feito</small>}</div>
        <button className="back" aria-label="Voltar" onClick={() => { setChosen(null); onPick(null); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        <button className="round play" aria-label={one.feito ? 'Continuar o serviço' : 'Iniciar o serviço'} onClick={() => onStart(one)}><Play /></button>
        <p className="op-seen">Enquanto você trabalha, a administração vê onde você está. Ao parar, deixa de ver.</p>
      </section>
    );
  }
  const shown = here.length ? here : list;
  if (!shown.length) return null;
  return (
    <section className="opbar tasks" aria-label="Serviços para fazer">
      {shown.map((s) => (
        <button key={s.id} onClick={() => { setChosen(s.id); onPick(s.campo); }}>
          <KindArt kind={s.tipo} color={colorOf(s, crops)} /><b>{number(s)}</b><span>{kindOf(s.tipo).name}</span>
          {s.feito > 0 && <i><u style={{ width: `${s.feito}%`, background: colorOf(s, crops) }} /></i>}
        </button>
      ))}
    </section>
  );
}
