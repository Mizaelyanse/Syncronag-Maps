import { useEffect, useRef, useState, type PointerEvent as Drag, type ReactNode } from 'react';
import { Modal } from '../Access';
import type { Crop, Field } from '../types';
import { labelPoint } from '../geo';
import { isApp } from '../native';
import { LevelTag } from '../os/Level';
import { firsts, today } from '../os/store';
import { Icon } from '../Icon';
import { KindArt } from './Kinds';
import { covers, titleOf, pct, colorOf, type Service, type Working } from './store';
import './operator.css';

/** "28/12", só quando ainda não chegou. */
const later = (s: Service) => (s.dia > today() ? s.dia.split('-').reverse().slice(0, 2).join('/') : '');
const dayName = (d: string) => { const now = today(), t = new Date(`${d}T12:00`), week = t.toLocaleDateString('pt-BR', { weekday: 'long' }), date = `${d.slice(8)}/${d.slice(5, 7)}`; return d < now ? 'Ficou para trás' : d === now ? `Hoje, ${week}` : `${week[0].toUpperCase()}${week.slice(1)}, ${date}`; };
/** Braçal, já pedido para finalizar. */
const over = (s: Service) => !!s.bracal && s.feito >= 100;

/** A tela de quem trabalha no campo: o mapa no meio, os serviços em uma folha que sobe e desce, e o menu embaixo. */
export function OperatorHome({ on, list, fields, crops, working, selected, me, task, out, onPick, onStart, onStop, onMark, onOut, onHerd, onAccount, onWhole, onRoute }: {
  /** Com o Acompanhamento ativo. */ on: boolean; list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null; me: string; /** Serviço aberto. */ task: string | null; /** Como se chama o lançamento de tonel. Vazio quando não há nenhum liberado. */ out: string;
  /** Abre o serviço, e leva o mapa até o talhão. */ onPick: (s: Service | null) => void; /** Braçal: pede para finalizar, ou desiste do pedido. */ onMark: (s: Service, done: boolean) => void;
  onStart: (s: Service) => void; onStop: () => void; onOut: () => void; onHerd?: () => void; onAccount: () => void; /** Enquadra a fazenda. */ onWhole: () => void; /** Leva pelo trajeto da fazenda. Sem trajeto, abre o Google Maps. */ onRoute?: (campo: string) => void;
}) {
  const [size, setSize] = useState<'min' | 'mid' | 'high'>('mid'), [shut, setShut] = useState<Record<string, boolean>>({}), [asking, setAsking] = useState<Service | null>(null);
  /** Trabalhando: a parte em que ele para. */
  const [open, setOpen] = useState(false);
  const running = working?.service.id;
  useEffect(() => { setOpen(false); setSize('mid'); }, [running]);
  useEffect(() => { if (task || selected) setSize('mid'); }, [task, selected]);
  // os botões do mapa ficam sempre logo acima da folha, que muda de altura
  useEffect(() => {
    const bar = document.querySelector('.folha'), root = document.documentElement.style;
    if (!bar) return;
    const watch = new ResizeObserver(() => root.setProperty('--opbar', `${Math.round(innerHeight - bar.getBoundingClientRect().top)}px`));
    watch.observe(bar);
    return () => { watch.disconnect(); root.removeProperty('--opbar'); };
  });

  /** Puxar a folha para cima ou para baixo. O dedo termina fora dela, então quem escuta o fim é a tela toda. */
  const moved = useRef(false);
  const drag = (up: () => void, down: () => void) => ({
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
  const higher = () => setSize(size === 'min' ? 'mid' : 'high'), lower = () => setSize(size === 'high' ? 'mid' : 'min');

  const number = (s: Service) => fields.find((f) => f.id === s.campo)?.number ?? '?', where = (s: Service) => s.local ?? `Talhão ${number(s)}`, mates = (s: Service) => firsts((s.equipe ?? []).filter((e) => e.id !== me).map((e) => e.nome));
  const here = selected ? list.filter((s) => s.campo === selected) : [], one = here.find((s) => s.id === task) ?? (here.length === 1 ? here[0] : !here.length ? list.find((s) => s.id === task) : undefined);
  const todo = list.filter((s) => !over(s)), next = [...todo].sort((a, b) => a.dia.localeCompare(b.dia) || (a.prioridade ?? 9) - (b.prioridade ?? 9))[0];
  const back = () => { onPick(null); setSize('mid'); };

  const handle = (label: string, act: () => void) => <button type="button" className="puxa" aria-label={label} onClick={act} />;
  let sheet: ReactNode = null, cls = '';
  if (working) {
    const s = working.service;
    const say = working.blind ? 'Procurando o sinal do GPS.' : working.phase === 'on' ? (working.late ? 'Trabalhando sem internet. A pintura fica guardada e segue sozinha quando o sinal voltar.' : isApp ? 'Trabalhando. Pode guardar o celular.' : 'Trabalhando. Deixe a tela ligada.') : working.phase === 'indo' ? `Vá até o talhão ${number(s)}.` : 'Você saiu do talhão. Volte para continuar.';
    const line = <p className={working.phase === 'on' && !working.blind ? 'op-say live' : 'op-say'} role="status">{say}</p>, bar = covers(s) && <i className="op-bar"><u style={{ width: `${working.percent}%` }} /></i>;
    cls = 'run';
    sheet = open ? <div {...drag(() => {}, () => setOpen(false))}>
      {handle('Voltar para o mapa', () => setOpen(false))}
      <div className="op-one"><KindArt kind={s.tipo} color={colorOf(s, crops)} /><div><h2>{titleOf(s)}</h2><p>{where(s)}</p></div>{covers(s) && <strong>{pct(working.percent)}</strong>}</div>
      {bar}{line}
      {s.recado && <p className="op-note"><b>Recado para você</b>{s.recado}</p>}
      <div className="op-acts"><button className="halt" onClick={() => { setOpen(false); onStop(); }}>Parar serviço</button></div>
      <div className="op-links"><button onClick={() => setOpen(false)}>Continuar trabalhando</button></div>
    </div> : <div {...drag(() => setOpen(true), () => {})}>
      {handle('Abrir o serviço', () => setOpen(true))}
      <button className="op-going" onClick={() => setOpen(true)}><i />Serviço em andamento</button>
      <div className="op-now"><b>{titleOf(s)}, {where(s).replace(/^Talhão/, 'talhão')}</b>{covers(s) && <strong>{pct(working.percent)}</strong>}</div>
      {line}{bar}
    </div>;
  } else if (one) {
    const with_ = mates(one), f = fields.find((x) => x.id === one.campo), at = f && labelPoint(f.geometry);
    cls = 'one';
    sheet = <>
      <div {...drag(() => {}, back)}>
        {handle('Voltar para a lista', back)}
        <div className="op-one"><KindArt kind={one.tipo} hand={one.bracal} color={colorOf(one, crops)} /><div><h2>{titleOf(one)}</h2><p>{where(one)}{later(one) && `, dia ${later(one)}`}</p></div>{one.prioridade && <LevelTag n={one.prioridade} name />}</div>
      </div>
      <div className="op-body">
        {with_ && <p className="op-with">Com {with_}</p>}
        {one.feito > 0 && covers(one) && <><i className="op-bar"><u style={{ width: `${one.feito}%` }} /></i><p className="op-with">{pct(one.feito)} feito</p></>}
        {one.devolvido && !over(one) && <p className="op-note sent-back"><b>O Editor devolveu</b>{one.devolvido}</p>}
        {one.recado && <p className="op-note"><b>Recado para você</b>{one.recado}</p>}
        <div className="op-acts">{over(one)
          ? <><p className="op-state">Pedido enviado. Falta o Editor conferir e fechar.</p><button onClick={() => onMark(one, false)}>Cancelar pedido</button></>
          : one.bracal ? <button className="go" onClick={() => setAsking(one)}>Finalizar</button> : <button className="go start" onClick={() => onStart(one)}>{one.feito ? 'Continuar' : 'Iniciar'}</button>}</div>
        <div className="op-links">
          {at && (onRoute ? <button onClick={() => onRoute(one.campo)}>Como chegar</button> : <a href={`https://www.google.com/maps/dir/?api=1&destination=${at[1].toFixed(6)},${at[0].toFixed(6)}`} target="_blank" rel="noreferrer">Como chegar</a>)}
          <button className="back" onClick={back}>Voltar para a lista</button>
        </div>
        {!one.bracal && <p className="op-seen">Enquanto você trabalha, a administração vê onde você está. Ao parar, deixa de ver.</p>}
      </div>
    </>;
  } else if (on) {
    const shown = here.length ? here : list, left = shown.filter((s) => !over(s)).length, high = size === 'high';
    const days = [...new Set(shown.map((s) => dayName(s.dia)))], now = today(), first = shown.find((s) => s.dia >= now)?.dia;
    /** Abertos: o que ficou para trás e o próximo dia de serviço. Com a folha em cima, todos. */
    const isOpen = (d: string, of: Service[]) => !(shut[d] ?? (!high && !here.length && of[0].dia >= now && of[0].dia !== first));
    cls = 'agenda';
    sheet = <>
      <header {...drag(higher, lower)}>
        {handle(high ? 'Baixar a lista' : 'Subir a lista', () => setSize(high ? 'mid' : size === 'min' ? 'mid' : 'high'))}
        <div className="op-title"><h2>{here.length ? `Talhão ${number(here[0])}` : 'Seus serviços'}</h2>{here.length ? <button onClick={back}>Ver tudo</button> : list.length > 0 && <button onClick={() => setSize(high ? 'mid' : 'high')}>{high ? 'Ver o mapa' : 'Ver todos'}</button>}</div>
        <p>{!list.length ? 'Nenhum serviço para você agora.' : left === 0 ? 'Tudo entregue. Falta o Editor conferir.' : `${left} para fazer`}</p>
      </header>
      {size !== 'min' && shown.length > 0 && <div className="op-days">{days.map((d) => { const of = shown.filter((s) => dayName(s.dia) === d).sort((a, b) => +over(a) - +over(b)), show = isOpen(d, of); return (
        <div key={d} className="day">
          <button className="day-head" aria-expanded={show} onClick={() => setShut({ ...shut, [d]: show })}><b>{d}</b><span>{of.length}</span><Icon name={show ? 'down' : 'next'} /></button>
          {show && <ul>{of.map((s) => (
            <li key={s.id} className={over(s) ? 'over' : ''}>
              <button onClick={() => onPick(s)}>
                <KindArt kind={s.tipo} hand={s.bracal} color={colorOf(s, crops)} />
                <span className="what"><b>{titleOf(s)}</b><span>{where(s)}{mates(s) && `, com ${mates(s)}`}</span>{s.devolvido && !over(s) ? <small className="returned">Devolvido pelo Editor</small> : s.dia < now ? <small>Era para {s.dia.slice(8)}/{s.dia.slice(5, 7)}</small> : s.recado && <small>Tem recado</small>}</span>
                {over(s) ? <em>Pedido enviado</em> : s.feito > 0 && covers(s) ? <em>{pct(s.feito)}</em> : null}
                {s.prioridade && <LevelTag n={s.prioridade} />}
              </button>
            </li>))}</ul>}
        </div>); })}</div>}
    </>;
  }
  const map = () => { if (working) { setOpen(false); return onWhole(); } setSize(!task && !selected && size === 'mid' ? 'min' : 'mid'); onPick(null); onWhole(); };
  const services = () => { if (working) return setOpen(true); onPick(null); setSize('high'); };
  const go = () => { if (working) return setOpen(!open); if (next) onPick(next); else setSize('mid'); };
  const inList = !!(working ? open : one || size === 'high');
  return (
    <div className={`op-home${on ? '' : ' bare'}`}>
      {onHerd && <button className="op-herd" onClick={onHerd}><Icon name="cow" />Pecuária</button>}
      {sheet && <section className={`opbar folha ${cls} ${size}`} aria-label={working ? 'Serviço em andamento' : one ? `${titleOf(one)}, ${where(one)}` : 'Seus serviços'}>{sheet}</section>}
      <nav className="op-nav" aria-label="Menu">
        <button aria-current={!inList || undefined} onClick={map}><Icon name="map" />Mapa</button>
        {on && <button className="op-list" aria-current={inList || undefined} onClick={services}><Icon name="list" />Serviços</button>}
        {on && <button className="op-go" aria-label={working ? 'Serviço em andamento' : next ? `Próximo serviço: ${titleOf(next)}, ${where(next)}` : 'Seus serviços'} onClick={go}><KindArt kind={working?.service.tipo ?? next?.tipo ?? 'preparo'} hand={working ? false : next?.bracal} color="#fff" /></button>}
        {out && <button className="op-tanks" onClick={onOut}><Icon name="silo" />{out}</button>}
        <button className="op-me" onClick={onAccount}><Icon name="user" />Conta</button>
      </nav>
      {asking && (
        <Modal title="Pedir para finalizar?" onClose={() => setAsking(null)}>
          <p>{titleOf(asking)}, {asking.local ?? `talhão ${number(asking)}`}. O Editor recebe o aviso, confere o serviço e fecha a ordem.</p>
          <div className="row"><button className="primary" onClick={() => { onMark(asking, true); setAsking(null); }}>Sim, terminei</button><button onClick={() => setAsking(null)}>Ainda não</button></div>
        </Modal>
      )}
    </div>
  );
}
