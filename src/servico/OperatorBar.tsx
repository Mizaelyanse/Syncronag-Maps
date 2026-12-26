import { useState } from 'react';
import type { Crop, Field } from '../types';
import { isApp } from '../native';
import { today } from '../os/store';
import { KindArt } from './Kinds';
import { covers, titleOf, pct, colorOf, type Service, type Working } from './store';

/** "28/12", só quando ainda não chegou. */
const later = (s: Service) => (s.dia > today() ? s.dia.split('-').reverse().slice(0, 2).join('/') : '');

const Play = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l13-7.500z" fill="currentColor" /></svg>;
const Stop = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.500" y="5.500" width="13" height="13" rx="1.500" fill="currentColor" /></svg>;

/** Barra de quem trabalha no campo: desenho grande, número do talhão e um botão por vez. */
export function OperatorBar({ list, fields, crops, working, selected, onPick, onStart, onStop }: {
  list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null;
  onPick: (campo: string | null) => void; onStart: (s: Service) => void; onStop: () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const number = (s: Service) => fields.find((f) => f.id === s.campo)?.number ?? '?';
  if (working) {
    const s = working.service, color = colorOf(s, crops);
    return (
      <section className="opbar running" aria-label="Serviço em andamento">
        <>
          <KindArt kind={s.tipo} color={color} />
          <div className="op-text"><b>{number(s)}</b><span>{titleOf(s)}</span></div>
          <div className="op-pct">{covers(s) ? <><b>{pct(working.percent)}</b><i><u style={{ width: `${working.percent}%`, background: color }} /></i></> : <b className="plain">{titleOf(s)}</b>}</div>
          {s.recado && <details className="op-note"><summary>Ver o recado</summary>{s.recado}</details>}
          <button className="round stop" aria-label="Parar o serviço" onClick={onStop}><Stop /></button>
          <p className={working.phase === 'on' && !working.blind ? 'live' : 'wait'} role="status">{working.blind ? 'Procurando o sinal do GPS.' : working.phase === 'on' ? (isApp ? 'Trabalhando. Pode guardar o celular.' : 'Trabalhando. Deixe a tela ligada.') : working.phase === 'indo' ? `Vá até o talhão ${number(s)}.` : 'Você saiu do talhão. Volte para continuar.'}</p>
        </>
      </section>
    );
  }
  const here = list.filter((s) => s.campo === selected), one = here.find((s) => s.id === chosen) ?? (here.length === 1 ? here[0] : undefined);
  if (one) {
    return (
      <section className="opbar ready" aria-label={`Talhão ${number(one)}, ${titleOf(one)}`}>
        <KindArt kind={one.tipo} color={colorOf(one, crops)} />
        <div className="op-text"><b>{number(one)}</b><span>{titleOf(one)}</span>{one.feito > 0 && covers(one) ? <small>{pct(one.feito)} feito</small> : later(one) && <small className="op-day">Dia {later(one)}</small>}</div>
        <button className="back" aria-label="Voltar" onClick={() => { setChosen(null); onPick(null); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        <button className="round play" aria-label={one.feito ? 'Continuar o serviço' : 'Iniciar o serviço'} onClick={() => onStart(one)}><Play /></button>
        {one.recado && <p className="op-note"><b>Recado para você</b>{one.recado}</p>}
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
          <KindArt kind={s.tipo} color={colorOf(s, crops)} /><b>{number(s)}</b><span>{titleOf(s)}</span>{later(s) && <small className="op-day">Dia {later(s)}</small>}{s.recado && <small className="op-has">Tem recado</small>}
          {s.feito > 0 && covers(s) && <i><u style={{ width: `${s.feito}%`, background: colorOf(s, crops) }} /></i>}
        </button>
      ))}
    </section>
  );
}
