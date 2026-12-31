import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from '../Access';
import type { Crop, Field } from '../types';
import { labelPoint } from '../geo';
import { COMPACT, isApp } from '../native';
import { LevelTag } from '../os/Level';
import { firsts, today, type Order } from '../os/store';
import { Icon } from '../Icon';
import { TaskOrder } from './TaskOrder';
import { REASONS, SITUATION, situationOf, unanswered } from './situation';
import { StreetAsk } from '../linhas/StreetsPanel';
import { covers, handsOn, titleOf, pct, streetText, type Service, type Working } from './store';
import { useDrag, useSheetTop } from '../phone/sheet';
import { MyOccurrence, OpenOccurrence, type NewOccurrence } from '../ocorrencia/Operator';
import type { Occurrence, Phone } from '../ocorrencia/store';
import { AskProducts, type UsedLine } from '../lista/ProductsUsed';
import { OpenOs, type Opening } from '../lista/OpenOs';
import type { Routine, Support } from '../lista/store';
import { SPRAY } from '../os/store';
import './operator.css';
import { farmDate } from '../zone';

/** O dia da tarefa, junto do nome: "Hoje" ou "28/12". */
const When = ({ s }: { s: Service }) => <i className="when">{s.dia === today() ? 'Hoje' : s.dia.split('-').reverse().slice(0, 2).join('/')}</i>;
/** A pasta com a ordem de serviço: trator, implemento, produtos e tudo que o Escritório preencheu. */
const Folder = ({ s, onClick }: { s: Service; onClick: () => void }) => <button type="button" className="os-folder" aria-label={`Abrir a OS: ${titleOf(s)}`} onClick={onClick}><Icon name="file" />OS</button>;
const dayName = (d: string) => { const now = today(), t = new Date(`${d}T12:00`), week = t.toLocaleDateString('pt-BR', { weekday: 'long' }), date = `${d.slice(8)}/${d.slice(5, 7)}`; return d < now ? 'Ficou para trás' : d === now ? `Hoje, ${week}` : `${week[0].toUpperCase()}${week.slice(1)}, ${date}`; };
/** Já disse que terminou: falta o Escritório conferir. */
const over = (s: Service) => situationOf(s) === 'conferir';

/** No celular o mapa abre limpo, e a lista vem pelo ícone. No computador ela fica ao lado. */
const rest = () => (matchMedia(COMPACT).matches ? 'off' : 'mid');
/** A tela de quem trabalha no campo: o mapa no meio, os serviços em uma folha que sobe e desce, e o menu embaixo. */
/** O que muda quando a empresa trabalha pela Lista. */
export type ListKit = { routines: { r: Routine; done: boolean; pending: boolean }[]; onRoutine: (r: Routine, done: boolean) => void; places: string[]; support: Support; onOpen: (o: Opening) => void; onUsed: (s: Service, l: UsedLine[]) => void };
/** O botão vermelho: o que houve, a que está aberta e para quem ligar. */
export type TroubleKit = { mine: Occurrence | null; machines: { id: string; nome: string }[]; machineOf: (s?: Service) => string | null; phones: Phone[]; onOpen: (o: NewOccurrence, s?: Service) => void; onDone: (o: Occurrence, back: boolean) => void; onSwap: (o: Occurrence, machine: string) => void };
export function OperatorHome({ onHistory, counts, street, kit, trouble, on, list, fields, crops, working, selected, me, task, out, orderOf, onPick, onStart, onStop, onSay, onMark, onOut, onHerd, onAccount, onWhole, onRoute, onReport, onChanged, askHour }: {
  /** Contar falhas e Replantio abrem a tela das linhas. */ counts?: (s: Service) => { label: string; open: () => void } | undefined;
  /** As ordens dele, já finalizadas. */ onHistory?: () => void;
  /** Talhão com linhas: a rua em que o celular ficou em dúvida. */ street?: { id: string; k: number; last: number; onPick: (k: number | null) => void; onSay: (k: number) => void };
  /** Cronograma: a chefia mudou o serviço dele. Vazio quando a fazenda não usa. */ onChanged?: (s?: Service) => void; /** Respondeu sobre outro dia: pergunta a hora em que parou. */ askHour?: (s: Service) => void;
  /** O relatório do próprio serviço. */ onReport?: (s: Service) => void;
  /** Vazio no Cronograma. */ kit?: ListKit; trouble?: TroubleKit; /** Com o Acompanhamento ativo. */ on: boolean; list: Service[]; fields: Field[]; crops: Crop[]; working: Working | null; selected: string | null; me: string; /** Serviço aberto. */ task: string | null; /** Como se chama o lançamento de tonel. Vazio quando não há nenhum liberado. */ out: string;
  /** A ordem que mandou o serviço. */ orderOf: (s: Service) => Order | undefined; /** Abre o serviço, e leva o mapa até o talhão. */ onPick: (s: Service | null) => void; /** Braçal: começa, para, pede para finalizar ou desiste do pedido. */ onMark: (s: Service, what: 'inicio' | 'pausa' | 'fim' | 'desiste') => void;
  onStart: (s: Service) => void; onStop: () => void; /** Ao parar: terminou, ou continua depois, e por quê. */ onSay: (s: Service, done: boolean, why?: string | null, /** Quando foi, se ele só respondeu depois. */ at?: string) => void; onOut: () => void; onHerd?: () => void; onAccount: () => void; /** Enquadra a fazenda. */ onWhole: () => void; /** Leva pelo trajeto da fazenda. Sem trajeto, abre o Google Maps. */ onRoute?: (campo: string) => void;
}) {
  const [size, setSize] = useState<'off' | 'mid' | 'high'>(rest), [shut, setShut] = useState<Record<string, boolean>>({}), [asking, setAsking] = useState<Service | null>(null), /** Pasta aberta. */ [reading, setReading] = useState<Service | null>(null);
  /** Trabalhando: a parte em que ele para. */
  const [open, setOpen] = useState(false);
  /** Continua depois: por quê? `running` é o que está pintando agora. */
  const [later, setLater] = useState<{ s: Service; running: boolean } | null>(null);
  /** Perguntas do dia anterior que ele deixou para responder depois, só nesta abertura. */
  const [skipped, setSkipped] = useState<string[]>([]);
  /** O botão vermelho foi tocado. */ const [bad, setBad] = useState(false);
  /** Abrindo a própria OS. */ const [opening, setOpening] = useState(false);
  /** Terminou um serviço que gasta produto: quanto usou? */ const [using, setUsing] = useState<Service | null>(null);
  const finished = (s: Service) => { const o = orderOf(s); if (kit && o && SPRAY.includes(o.tipo) && !o.ordens_produtos.length) setUsing(s); };
  const running = working?.service.id;
  useEffect(() => { setOpen(false); setSize(rest()); }, [running]);
  useEffect(() => { if (task || (selected && list.filter((s) => s.campo === selected).length > 1)) setSize('mid'); }, [task, selected]);
  useSheetTop();
  const drag = useDrag();
  const higher = () => setSize('high'), lower = () => { if (size === 'high') return setSize('mid'); onPick(null); setSize(rest()); };

  const number = (s: Service) => fields.find((f) => f.id === s.campo)?.number ?? '?', where = (s: Service) => s.local ?? `Talhão ${number(s)}`, mates = (s: Service) => firsts((s.equipe ?? []).filter((e) => e.id !== me).map((e) => e.nome));
  const here = selected ? list.filter((s) => s.campo === selected) : [], one = here.find((s) => s.id === task) ?? (here.length === 1 ? here[0] : !here.length ? list.find((s) => s.id === task) : undefined);
  const mine = (s: Service) => handsOn(s).some((x) => x.id === me);
  const todo = list.filter((s) => !over(s)), next = [...todo].sort((a, b) => +mine(b) - +mine(a) || a.dia.localeCompare(b.dia) || (a.prioridade ?? 9) - (b.prioridade ?? 9))[0];
  const back = () => { onPick(null); setSize('mid'); }, close = () => { onPick(null); setSize(rest()); };

  const handle = (label: string, act: () => void) => <button type="button" className="puxa" aria-label={label} onClick={act} />;
  let sheet: ReactNode = null, cls = '';
  if (working) {
    const s = working.service;
    const say = working.blind ? 'Procurando o sinal do GPS.' : working.phase === 'on' ? (working.late ? 'Trabalhando sem internet. A pintura fica guardada e segue sozinha quando o sinal voltar.' : isApp ? 'Trabalhando. Pode guardar o celular.' : 'Trabalhando. Deixe a tela ligada.') : working.phase === 'indo' ? `Vá até o talhão ${number(s)}.` : 'Você saiu do talhão. Volte para continuar.';
    const line = <p className={working.phase === 'on' && !working.blind ? 'op-say live' : 'op-say'} role="status">{say}</p>, bar = covers(s) && <i className="op-bar"><u style={{ width: `${working.percent}%` }} /></i>;
    cls = 'run';
    sheet = open ? <div {...drag(() => {}, () => setOpen(false))}>
      {handle('Voltar para o mapa', () => setOpen(false))}
      <div className="op-one"><Folder s={s} onClick={() => setReading(s)} /><div><h2>{titleOf(s)}</h2><p>{where(s)}{!kit && <>, <When s={s} /></>}</p></div>{covers(s) && <strong>{pct(working.percent)}</strong>}</div>
      {working.lanes && <p className="op-with">Rua feita: {streetText(working.lanes)}</p>}
      {bar}{line}
      {s.recado && <p className="op-note"><b>Recado para você</b>{s.recado}</p>}
      <div className="op-acts two"><button className="done" onClick={() => { setOpen(false); onStop(); onSay(s, true); finished(s); }}><Icon name="check" />Terminei</button><button className="halt" onClick={() => setLater({ s, running: true })}>Continuo depois</button></div>
      <div className="op-links"><button onClick={() => setOpen(false)}>Continuar trabalhando</button></div>
    </div> : <div {...drag(() => setOpen(true), () => {})}>
      {handle('Abrir o serviço', () => setOpen(true))}
      <button className="op-going" onClick={() => setOpen(true)}><i />Serviço em andamento</button>
      <div className="op-now"><b>{titleOf(s)}, {where(s).replace(/^Talhão/, 'talhão')}</b>{covers(s) && <strong>{pct(working.percent)}</strong>}</div>
      {working.lanes && <p className="op-with">Rua feita: {streetText(working.lanes)}</p>}
      {line}{bar}
      {street && <StreetAsk key={street.id} k={street.k} last={street.last} onPick={street.onPick} onSay={street.onSay} />}
    </div>;
  } else if (one) {
    const with_ = mates(one), f = fields.find((x) => x.id === one.campo), at = f && labelPoint(f.geometry);
    cls = 'one';
    sheet = <>
      <div {...drag(() => {}, close)}>
        {handle('Voltar para o mapa', close)}
        <div className="op-one"><Folder s={one} onClick={() => setReading(one)} /><div><h2>{titleOf(one)}</h2><p>{where(one)}{!kit && <>, <When s={one} /></>}</p></div>{one.prioridade && <LevelTag n={one.prioridade} name />}</div>
      </div>
      <div className="op-body">
        {with_ && <p className="op-with">Com {with_}</p>}
        {one.feito > 0 && covers(one) && <><i className="op-bar"><u style={{ width: `${one.feito}%` }} /></i><p className="op-with">{pct(one.feito)} feito</p></>}
        {one.devolvido && !over(one) && <p className="op-note sent-back"><b>O Escritório devolveu</b>{one.devolvido}</p>}
        {one.recado && <p className="op-note"><b>Recado para você</b>{one.recado}</p>}
        {over(one) ? <div className="op-acts"><p className="op-state">Aguardando conferência. O Escritório confere e finaliza.</p><button onClick={() => (one.bracal ? onMark(one, 'desiste') : onSay(one, false))}>Ainda não terminei</button></div>
          : one.bracal && handsOn(one).length > 0 && <p className="op-say live" role="status">{mine(one) ? 'Você está fazendo este serviço. Quando terminar, toque em Terminei.' : `${firsts(handsOn(one).map((x) => x.nome))} já começou.`}</p>}
        {!over(one) && situationOf(one) === 'parado' && <p className="op-with">Parado{one.parou_motivo ? `: ${one.parou_motivo.toLowerCase()}` : ''}</p>}
        <div className="op-links">
          {at && (onRoute ? <button onClick={() => onRoute(one.campo)}>Como chegar</button> : <a href={`https://www.google.com/maps/dir/?api=1&destination=${at[1].toFixed(6)},${at[0].toFixed(6)}`} target="_blank" rel="noreferrer">Como chegar</a>)}
          {one.bracal && !over(one) && (mine(one) ? <button onClick={() => setLater({ s: one, running: false })}>Continuo depois</button> : <button onClick={() => setAsking(one)}>Já terminei</button>)}
          {!one.bracal && !over(one) && one.inicio_em && <button onClick={() => { onSay(one, true); finished(one); }}>Já terminei</button>}
          <button className="back" onClick={back}>Voltar para a lista</button>
        </div>
        {!one.bracal && <p className="op-seen">Enquanto você trabalha, o Escritório e a chefia veem onde você está. Ao parar, deixa de ver.</p>}
      </div>
    </>;
  } else if (on && size !== 'off') {
    const shown = here.length ? here : list, left = shown.filter((s) => !over(s)).length, high = size === 'high';
    const group = (s: Service) => (kit ? (s.operador === me || s.equipe?.some((e) => e.id === me) ? 'Para você' : 'Quem puder') : dayName(s.dia)), days = [...new Set(shown.map(group))].sort((a, b) => (kit ? a.localeCompare(b) : 0)), now = today(), first = shown.find((s) => s.dia >= now)?.dia;
    /** Abertos: o que ficou para trás e o próximo dia de serviço. Com a folha em cima, todos. */
    const isOpen = (d: string, of: Service[]) => !(shut[d] ?? (!kit && !high && !here.length && of[0].dia >= now && of[0].dia !== first));
    cls = 'agenda';
    sheet = <>
      <header {...drag(higher, lower)}>
        {handle(high ? 'Baixar a lista' : 'Subir a lista', () => setSize(high ? 'mid' : 'high'))}
        <div className="op-title"><h2>{here.length ? `Talhão ${number(here[0])}` : 'Seus serviços'}</h2>{here.length ? <button onClick={back}>Ver tudo</button> : list.length > 0 && <button onClick={() => setSize(high ? 'mid' : 'high')}>{high ? 'Ver o mapa' : 'Ver todos'}</button>}</div>
        <p>{!list.length ? 'Nenhum serviço para você agora.' : left === 0 ? 'Tudo entregue. Falta o Escritório conferir.' : `${left} para fazer`}</p>
      </header>
      <div className="op-list">
      {shown.length > 0 && <div className="op-days">{days.map((d) => { const of = shown.filter((s) => group(s) === d).sort((a, b) => +over(a) - +over(b)), show = isOpen(d, of); return (
        <div key={d} className="day">
          <button className="day-head" aria-expanded={show} onClick={() => setShut({ ...shut, [d]: show })}><b>{d}</b><span>{of.length}</span><Icon name={show ? 'down' : 'next'} /></button>
          {show && <ul>{of.map((s) => (
            <li key={s.id} className={over(s) ? 'given' : ''}>
              <Folder s={s} onClick={() => setReading(s)} />
              <button className="job" onClick={() => onPick(s)}>
                <span className="what"><b>{titleOf(s)} {!kit && <When s={s} />}</b><span>{where(s)}{mates(s) && `, com ${mates(s)}`}</span>{s.devolvido && !over(s) ? <small className="returned">Devolvido pelo Escritório</small> : s.recado && <small>Tem recado</small>}{situationOf(s) !== 'esperando' && <em className="situa"><i style={{ background: SITUATION[situationOf(s)].color }} />{over(s) ? 'Aguardando conferência' : SITUATION[situationOf(s)].name}{!over(s) && !s.bracal && covers(s) && s.feito > 0 && `, ${pct(s.feito)}`}</em>}</span>
                {s.prioridade && <LevelTag n={s.prioridade} />}
              </button>
            </li>))}</ul>}
        </div>); })}</div>}
      {kit && !here.length && <div className="op-list-top"><button className="open-own" onClick={() => setOpening(true)}><b>+</b> Abrir serviço</button>
        {kit.routines.length > 0 && <><h3>Rotina de hoje</h3><ul className="op-routine">{kit.routines.map(({ r, done, pending }) => <li key={r.id} className={done ? 'done' : ''}><span><b>{r.nome}</b>{r.local && <small>{r.local}</small>}</span><button aria-pressed={done} onClick={() => kit.onRoutine(r, !done)}>{done ? <><Icon name="check" />Feito</> : 'Feito'}{pending && <small>vai quando houver sinal</small>}</button></li>)}</ul></>}</div>}
      {(onHistory || onChanged) && !here.length && <div className="op-links">{onHistory && <button className="mine-log" onClick={onHistory}><Icon name="file" />Meu histórico</button>}{onChanged && <button onClick={() => onChanged()}>Mudaram o meu serviço</button>}</div>}
      </div>
    </>;
  }
  /** Em que serviço ele está, para a ocorrência já nascer preenchida. */
  const doing = working?.service ?? list.find(mine) ?? one;
  /** Ficou aberto de ontem, e ele não disse se terminou. */
  const old = working ? undefined : list.find((s) => !skipped.includes(s.id) && unanswered(s, me, today()));
  const map = () => { if (working) setOpen(false); else close(); onWhole(); };
  const services = () => { if (working) return setOpen(true); onPick(null); setSize('high'); };
  /** Um botão só: leva ao próximo serviço, começa o que está aberto, e depois para ou finaliza. */
  const now = one && !over(one) ? one : null, came = useRef(0);
  const ball = working ? { icon: open ? 'close' : 'stop', label: open ? 'Fechar' : 'Parar', cls: open ? '' : ' stop', run: () => setOpen(!open) } as const
    : now && mine(now) && counts?.(now) ? { icon: 'play', label: counts(now)!.label, cls: ' go start', run: () => counts(now)!.open() } as const
    : now && mine(now) ? { icon: 'check', label: 'Terminei', cls: ' go', run: () => setAsking(now) } as const
    // dois toques seguidos no próximo serviço não podem começar sem querer
    : now ? { icon: 'play', label: situationOf(now) === 'parado' ? 'Continuar' : 'Iniciar', cls: ' go start', run: () => { if (Date.now() - came.current < 600) return; if (now.bracal) onMark(now, 'inicio'); else onStart(now); } } as const
    : next ? { icon: mine(next) ? 'check' : 'play', label: mine(next) ? 'Abrir' : 'Próximo', cls: '', run: () => { came.current = Date.now(); onPick(next); } } as const
    : kit ? { icon: 'list', label: 'Abrir', cls: '', run: () => setOpening(true) } as const
    : { icon: 'play', label: 'Próximo', cls: '', run: () => setSize('mid') } as const;
  const inList = !!(working ? open : one || size === 'high');
  return (
    <div className={`op-home${on ? '' : ' bare'}`}>
      {onHerd && <button className="op-herd" aria-label="Pecuária" title="Pecuária" onClick={onHerd}><Icon name="cow" /></button>}
      {on && !working && <button className="tasks" aria-label={`Seus serviços: ${todo.length} para fazer`} onClick={services}><Icon name="tasks" />{todo.length > 0 && <em className="dot-n">{todo.length}</em>}</button>}
      {sheet && <section className={`opbar folha ${cls} ${size}`} aria-label={working ? 'Serviço em andamento' : one ? `${titleOf(one)}, ${where(one)}` : 'Seus serviços'}>{sheet}</section>}
      <nav className="op-nav" aria-label="Menu">
        <button aria-current={!inList || undefined} onClick={map}><Icon name="map" />Mapa</button>
        {on && trouble ? <button className="op-bad" onClick={() => setBad(true)}><span className="kind line"><Icon name="alert" /></span>Ocorrência</button> : on && <button className="op-list" aria-current={inList || undefined} onClick={services}><Icon name="list" />Serviços</button>}
{on && <button className={`op-go play${ball.cls}`} aria-label={ball.label === 'Abrir' ? 'Abrir serviço' : now || working || !next ? undefined : `${ball.label}: ${titleOf(next)}, ${where(next)}`} onClick={ball.run}><span className="kind line"><Icon name={ball.icon} /></span>{ball.label}</button>}
        {out && <button className="op-tanks" aria-label={`${out} de tonel`} onClick={onOut}><Icon name="silo" />Tonéis</button>}
        <button className="op-me" onClick={onAccount}><Icon name="user" />Conta</button>
      </nav>
      {reading && <TaskOrder s={list.find((x) => x.id === reading.id) ?? reading} order={orderOf(reading)} where={where(reading)} crop={crops.find((c) => c.id === reading.cultura)?.name} onReport={onReport && !reading.bracal && !reading.local && reading.inicio_em && working?.service.id !== reading.id ? () => { const x = reading; setReading(null); onReport(x); } : undefined} onClose={() => setReading(null)} />}
      {trouble?.mine && !bad && <MyOccurrence key={trouble.mine.id} o={trouble.mine} old={dayOfIso(trouble.mine.inicio_em) < today()} machines={trouble.machines} canResume={!!trouble.mine.servico && trouble.mine.parado && list.some((s) => s.id === trouble.mine!.servico && !over(s)) && !working} onDone={(b) => trouble.onDone(trouble.mine!, b)} onSwap={(m) => trouble.onSwap(trouble.mine!, m)} />}
      {bad && trouble && <OpenOccurrence about={doing ? `${titleOf(doing)}, ${where(doing).replace(/^Talhão/, 'talhão')}` : ''} machines={trouble.machines} machine={trouble.machineOf(doing)} phones={trouble.phones} onSend={(o) => { setBad(false); setOpen(false); trouble.onOpen(o, doing); }} onClose={() => setBad(false)} />}
      {opening && kit && <OpenOs fields={fields} places={kit.places} support={kit.support} onOpen={(o) => { setOpening(false); kit.onOpen(o); }} onClose={() => setOpening(false)} />}
      {using && kit && <AskProducts title={`${titleOf(using)}, ${where(using).replace(/^Talhão/, 'talhão')}`} list={kit.support.produtos} onSave={(l) => { kit.onUsed(using, l); setUsing(null); }} onSkip={() => setUsing(null)} />}
      {later && <Later onChanged={onChanged && (() => { const s = later.s; setLater(null); setOpen(false); if (later.running) onStop(); else if (s.bracal) onMark(s, 'pausa'); onChanged(s); })} title={`${titleOf(later.s)}, ${where(later.s).replace(/^Talhão/, 'talhão')}`} onPick={(why) => { setLater(null); setOpen(false); if (later.running) onStop(); else if (later.s.bracal) onMark(later.s, 'pausa'); onSay(later.s, false, why); if (later.s === old) askHour?.(later.s); }} onClose={() => setLater(null)} />}
      {old && !asking && !later && !reading && !opening && !using && (
        <Modal title="Terminou?" onClose={() => setSkipped([...skipped, old.id])}>
          <p>{dayAgo(old)} você começou <b>{titleOf(old)}, {where(old).replace(/^Talhão/, 'talhão')}</b>{covers(old) && !old.bracal && old.feito > 0 && `, com ${pct(old.feito)} feito`}.</p>
          <div className="choices"><button className="primary" onClick={() => { if (old.bracal) onMark(old, 'fim'); onSay(old, true, null, old.mudou_em); finished(old); askHour?.(old); }}>Sim, terminei</button><button onClick={() => setLater({ s: old, running: false })}>Não terminei</button></div>
        </Modal>
      )}
      {asking && (
        <Modal title="Terminou?" onClose={() => setAsking(null)}>
          <p>{titleOf(asking)}, {asking.local ?? `talhão ${number(asking)}`}. O Escritório recebe o aviso, confere o serviço e finaliza.</p>
          <div className="row"><button className="primary" onClick={() => { onMark(asking, 'fim'); finished(asking); setAsking(null); }}>Sim, terminei</button><button onClick={() => setAsking(null)}>Ainda não</button></div>
        </Modal>
      )}
    </div>
  );
}

const dayOfIso = (iso: string) => farmDate(iso);
const dayAgo = (s: Service) => { const d = farmDate(s.mudou_em), y = new Date(Date.parse(`${today()}T12:00`) - 864e5).toISOString().slice(0, 10); return d === y ? 'Ontem' : `No dia ${d.slice(8)}/${d.slice(5, 7)}`; };
/** Por que fica para depois. Um toque só, e dá para não dizer. */
function Later({ title, onPick, onChanged, onClose }: { onChanged?: () => void; title: string; onPick: (why: string | null) => void; onClose: () => void }) {
  return <Modal title="Por que não terminou?" onClose={onClose}><p>{title}. O serviço continua na sua lista, com o que já foi feito.</p><div className="choices reasons">{REASONS.map((x) => <button key={x} onClick={() => onPick(x)}>{x}</button>)}{onChanged && <button onClick={onChanged}>Mudaram o meu serviço</button>}<button onClick={() => onPick(null)}>Outro motivo</button></div><div className="row"><button onClick={onClose}>Voltar</button></div></Modal>;
}
