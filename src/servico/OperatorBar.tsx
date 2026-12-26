import { useEffect, useState } from 'react';
import { Modal } from '../Access';
import type { Crop, Field } from '../types';
import { isApp } from '../native';
import { LevelTag } from '../os/Level';
import { firsts, today } from '../os/store';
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
export function OperatorBar({ list, fields, crops, working, selected, me, task, onPick, onStart, onStop, onMark, outName, onOut }: {
  list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null; me: string; /** Serviço aberto. */ task: string | null;
  /** Abre na lista, ou mostra no mapa. */ onPick: (s: Service | null, map?: boolean) => void; /** Braçal: pede para finalizar, ou desiste do pedido. */ onMark: (s: Service, done: boolean) => void; /** Quando ele também dá entrada. */ outName?: string; /** Dar saída nos tonéis liberados. */ onOut?: () => void; onStart: (s: Service) => void; onStop: () => void;
}) {
  const [folded, setFolded] = useState(false), [shut, setShut] = useState<Record<string, boolean>>({}), [asking, setAsking] = useState<Service | null>(null);
  // a altura muda com o recado: os botões do mapa ficam sempre logo acima da barra
  useEffect(() => {
    const bar = document.querySelector('.opbar'), root = document.documentElement.style;
    if (!bar) return;
    const watch = new ResizeObserver(() => root.setProperty('--opbar', `${Math.round(innerHeight - bar.getBoundingClientRect().top - 12)}px`));
    watch.observe(bar);
    return () => { watch.disconnect(); root.removeProperty('--opbar'); };
  });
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
  const here = selected ? list.filter((s) => s.campo === selected) : [], one = here.find((s) => s.id === task) ?? (here.length === 1 ? here[0] : undefined);
  const dialog = asking && (
    <Modal title="Pedir para finalizar?" onClose={() => setAsking(null)}>
      <p>{titleOf(asking)}, {asking.local ?? `talhão ${number(asking)}`}. O Editor recebe o aviso, confere o serviço e fecha a ordem.</p>
      <div className="row"><button className="primary" onClick={() => { onMark(asking, true); setAsking(null); }}>Sim, terminei</button><button onClick={() => setAsking(null)}>Ainda não</button></div>
    </Modal>
  );
  /** O que dá para fazer com um serviço, igual na lista e no mapa. */
  const actions = (s: Service, map: boolean) => (over(s)
    ? <><p className="op-state">Pedido enviado. Falta o Editor conferir e fechar.</p><button onClick={() => onMark(s, false)}>Cancelar pedido</button></>
    : <>{s.bracal ? <button className="primary go" onClick={() => setAsking(s)}><Done />Finalizar</button> : <button className="go start" onClick={() => onStart(s)}><Play />{s.feito ? 'Continuar' : 'Iniciar'}</button>}{map && !s.local && <button onClick={() => onPick(s, true)}><Icon name="pin" />Ver no mapa</button>}</>);
  const about = (s: Service) => <>
    {s.devolvido && !over(s) && <p className="op-note sent-back"><b>O Editor devolveu</b>{s.devolvido}</p>}
    {s.recado && <p className="op-note"><b>Recado para você</b>{s.recado}</p>}
  </>;
  if (one) {
    const with_ = mates(one);
    return (
      <section className="opbar ready" aria-label={`Talhão ${number(one)}, ${titleOf(one)}`}>
        <KindArt kind={one.tipo} hand={one.bracal} color={colorOf(one, crops)} />
        <div className="op-text"><b>{number(one)}</b><span>{titleOf(one)}</span>{one.feito > 0 && covers(one) ? <small>{pct(one.feito)} feito</small> : later(one) && <small className="op-day">Dia {later(one)}</small>}</div>
        <button className="back" onClick={() => { setFolded(false); onPick(null); }}><Icon name="list" />Lista</button>
        {(one.prioridade || with_) && <p className="op-extra">{one.prioridade && <LevelTag n={one.prioridade} name />}{with_ && <span>Com {with_}</span>}</p>}
        {about(one)}
        <div className="op-acts">{actions(one, false)}</div>
        {!one.bracal && <p className="op-seen">Enquanto você trabalha, a administração vê onde você está. Ao parar, deixa de ver.</p>}
        {dialog}
      </section>
    );
  }
  const shown = here.length ? here : list, left = shown.filter((s) => !over(s)).length;
  if (!shown.length) return null;
  if (folded && !here.length) return <section className="opbar folded"><button onClick={() => setFolded(false)}><Icon name="list" />Meu cronograma<b>{left}</b></button></section>;
  const days = [...new Set(shown.map((s) => dayName(s.dia)))], now = today(), first = shown.find((s) => s.dia >= now)?.dia;
  /** Abertos: o que ficou para trás e o próximo dia de serviço. Os outros ficam minimizados. */
  const isOpen = (d: string, list: Service[]) => !(shut[d] ?? (here.length === 0 && list[0].dia >= now && list[0].dia !== first && !list.some((s) => s.id === task)));
  return (
    <section className="opbar agenda" aria-label="Meu cronograma">
      <header><h2>{here.length ? `Talhão ${number(here[0])}` : 'Meu cronograma'}<small>{left === 1 ? '1 serviço para fazer' : `${left} serviços para fazer`}</small></h2><button onClick={() => (here.length ? onPick(null) : setFolded(true))}>{here.length ? <><Icon name="list" />Ver tudo</> : <><Icon name="down" />Minimizar</>}</button></header>
      {onOut && !here.length && <button className="op-tanks inside" onClick={onOut}><Icon name="box" />{outName ?? 'Dar saída em tonel'}</button>}
      <div className="op-days">{days.map((d) => { const of = shown.filter((s) => dayName(s.dia) === d).sort((a, b) => +over(a) - +over(b)), open = isOpen(d, of); return (
        <div key={d} className="day">
          <button className="day-head" aria-expanded={open} onClick={() => setShut({ ...shut, [d]: open })}><b>{d}</b>{!open && <span className="dots" aria-hidden="true">{of.slice(0, 6).map((s) => <i key={s.id} className={`p${s.prioridade ?? 0}`} />)}</span>}<span>{of.length}</span><Icon name={open ? 'down' : 'next'} /></button>
          {open && <ul>{of.map((s) => { const wide = s.id === task; return (
            <li key={s.id} className={`p${s.prioridade ?? 0}${over(s) ? ' over' : ''}${wide ? ' wide' : ''}`}>
              <button aria-expanded={wide} onClick={() => onPick(wide ? null : s)}>
                {s.prioridade && <LevelTag n={s.prioridade} />}<KindArt kind={s.tipo} hand={s.bracal} color={colorOf(s, crops)} />
                <span className="what"><b>{titleOf(s)}</b><span>{s.local ?? `Talhão ${number(s)}`}</span>{!wide && (s.devolvido && !over(s) ? <small className="returned">Devolvido pelo Editor</small> : s.dia < now ? <small>Era para {s.dia.slice(8)}/{s.dia.slice(5, 7)}</small> : s.recado && <small>Tem recado</small>)}</span>
                {over(s) ? <em>Pedido enviado</em> : s.feito > 0 && covers(s) ? <em>{pct(s.feito)}</em> : null}
              </button>
              {wide && <div className="more">{(s.prioridade || mates(s)) && <p className="op-extra">{s.prioridade && <LevelTag n={s.prioridade} name />}{mates(s) && <span>Com {mates(s)}</span>}</p>}{about(s)}<div className="op-acts">{actions(s, true)}</div></div>}
            </li>); })}</ul>}
        </div>); })}</div>
      {dialog}
    </section>
  );
}
