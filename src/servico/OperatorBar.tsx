import { useState } from 'react';
import type { Crop, Field } from '../types';
import { isApp } from '../native';
import { LevelTag } from '../os/Level';
import { firsts, LEVELS, today } from '../os/store';
import { Icon } from '../Icon';
import { KindArt } from './Kinds';
import { covers, titleOf, pct, colorOf, type Service, type Working } from './store';

/** "28/12", só quando ainda não chegou. */
const later = (s: Service) => (s.dia > today() ? s.dia.split('-').reverse().slice(0, 2).join('/') : '');

const Play = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l13-7.500z" fill="currentColor" /></svg>;
const Done = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l5 5L19.500 7" fill="none" stroke="currentColor" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Stop = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5.500" y="5.500" width="13" height="13" rx="1.500" fill="currentColor" /></svg>;

const dayName = (d: string) => { const now = today(), t = new Date(`${d}T12:00`), week = t.toLocaleDateString('pt-BR', { weekday: 'long' }), date = `${d.slice(8)}/${d.slice(5, 7)}`; return d < now ? 'Ficou para trás' : d === now ? `Hoje, ${week}` : `${week[0].toUpperCase()}${week.slice(1)}, ${date}`; };
const over = (s: Service) => !!s.bracal && s.feito >= 100;

/** Barra de quem trabalha no campo: desenho grande, número do talhão e um botão por vez. */
export function OperatorBar({ list, fields, crops, working, selected, me, task, onPick, onStart, onStop, onMark }: {
  list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null; me: string; /** Serviço aberto. */ task: string | null;
  onPick: (s: Service | null) => void; /** Braçal: começou, ou terminou. */ onMark: (s: Service, done: boolean) => void; onStart: (s: Service) => void; onStop: () => void;
}) {
  const [folded, setFolded] = useState(false);
  const number = (s: Service) => s.local ?? fields.find((f) => f.id === s.campo)?.number ?? '?', mates = (s: Service) => firsts((s.equipe ?? []).filter((e) => e.id !== me).map((e) => e.nome));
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
  const here = selected ? list.filter((s) => s.campo === selected) : [], one = list.find((s) => s.id === task && (s.local ? !here.length : s.campo === selected)) ?? (here.length === 1 ? here[0] : undefined);
  if (one) {
    const busy = one.bracal && one.status === 'andando', with_ = mates(one);
    return (
      <section className={`opbar ready${one.local ? ' place' : ''}`} aria-label={`${one.local ?? `Talhão ${number(one)}`}, ${titleOf(one)}`}>
        <KindArt kind={one.tipo} hand={one.bracal} color={colorOf(one, crops)} />
        <div className="op-text"><b>{number(one)}</b><span>{titleOf(one)}</span>{one.feito > 0 && covers(one) ? <small>{pct(one.feito)} feito</small> : later(one) && <small className="op-day">Dia {later(one)}</small>}</div>
        <button className="back" aria-label="Voltar" onClick={() => onPick(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        {!one.bracal ? <button className="round play" aria-label={one.feito ? 'Continuar o serviço' : 'Iniciar o serviço'} onClick={() => onStart(one)}><Play /></button>
          : busy ? <button className="round done" aria-label="Terminei o serviço" onClick={() => onMark(one, true)}><Done /></button> : !over(one) && <button className="round play" aria-label="Iniciar o serviço" onClick={() => onMark(one, false)}><Play /></button>}
        {(one.prioridade || with_) && <p className="op-extra">{one.prioridade && <LevelTag n={one.prioridade} name />}{with_ && <span>Com {with_}</span>}</p>}
        {one.recado && <p className="op-note"><b>Recado para você</b>{one.recado}</p>}
        {!one.bracal ? <p className="op-seen">Enquanto você trabalha, a administração vê onde você está. Ao parar, deixa de ver.</p>
          : busy ? <p className="op-state live">Fazendo. Quando acabar, toque no verde.</p> : over(one) ? <div className="op-finished"><p className="op-state">Terminado. O escritório vai fechar a ordem.</p><button onClick={() => onMark(one, false)}>Ainda não acabou</button></div> : <p className="op-seen">Toque para começar. No fim, toque de novo para avisar que terminou.</p>}
      </section>
    );
  }
  const shown = here.length ? here : list, left = shown.filter((s) => !over(s)).length;
  if (!shown.length) return null;
  if (folded && !here.length) return <section className="opbar folded"><button onClick={() => setFolded(false)}><Icon name="list" />Meu cronograma<b>{left}</b></button></section>;
  const days = [...new Set(shown.map((s) => dayName(s.dia)))];
  return (
    <section className="opbar agenda" aria-label="Meu cronograma">
      <header><h2>{here.length ? `Talhão ${number(here[0])}` : 'Meu cronograma'}</h2><button onClick={() => (here.length ? onPick(null) : setFolded(true))}>{here.length ? 'Ver tudo' : 'Ver o mapa'}</button></header>
      <div className="op-days">{days.map((d) => (
        <div key={d}><h3>{d}</h3><ul>{shown.filter((s) => dayName(s.dia) === d).sort((a, b) => +over(a) - +over(b)).map((s) => (
          <li key={s.id}><button className={`p${s.prioridade ?? 0}${over(s) ? ' over' : ''}`} onClick={() => onPick(s)}>
            {s.prioridade ? <LevelTag n={s.prioridade} /> : <i className="level" />}<KindArt kind={s.tipo} hand={s.bracal} color={colorOf(s, crops)} />
            <span className="what"><b>{titleOf(s)}</b><span>{s.local ?? `Talhão ${number(s)}`}</span>{(mates(s) || s.recado) && <small>{[mates(s) && `Com ${mates(s)}`, s.recado && 'Tem recado'].filter(Boolean).join('. ')}</small>}</span>
            {over(s) ? <span className="end"><Done /></span> : s.status === 'andando' ? <em>Fazendo</em> : s.feito > 0 && covers(s) ? <em>{pct(s.feito)}</em> : null}
          </button></li>))}</ul></div>))}</div>
      {shown.some((s) => s.prioridade) && <ul className="level-key">{LEVELS.map((l) => <li key={l.id}><LevelTag n={l.id} name /></li>)}</ul>}
    </section>
  );
}
