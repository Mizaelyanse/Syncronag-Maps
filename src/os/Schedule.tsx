import { useState } from 'react';
import { Icon } from '../Icon';
import { colorOf, type Service } from '../servico/store';
import { KindArt } from '../servico/Kinds';
import type { Crop } from '../types';
import { LevelTag } from './Level';
import { firsts, isDraft, kindOfService, LEVELS, monday, plus, stateOf, teamOf, today, type Order } from './store';

const short = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const week = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '');

/** A semana em sete colunas. O Escritório monta tudo e envia de uma vez. */
export function Schedule({ orders, workOf, nameOf, crops, busy, onDay, onAdd, onOpen, onPass, onSend }: { orders: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; crops: Crop[]; busy: boolean; /** Primeiro dia da semana mostrada. */ onDay: { from: string; set: (d: string) => void }; onAdd: (day: string) => void; onOpen: (o: Order) => void; /** Mudar de dia. */ onPass: (o: Order) => void; onSend: (list: Order[]) => void }) {
  const [who, setWho] = useState(''), { from, set } = onDay, days = Array.from({ length: 7 }, (_, i) => plus(from, i)), now = today();
  const people = [...new Set(orders.filter((o) => o.aberta || (o.data >= from && o.data <= days[6])).flatMap(teamOf))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const mine = orders.filter((o) => o.data >= from && o.data <= days[6] && (!who || teamOf(o).includes(who))), drafts = mine.filter((o) => isDraft(o) && !workOf(o)), per = [...new Set(drafts.flatMap(teamOf))].map((n) => `${n.split(' ')[0]} ${drafts.filter((o) => teamOf(o).includes(n)).length}`);
  /** O que saiu deste dia, para a semana não perder a memória. */
  const moved = (d: string) => orders.filter((o) => !who || teamOf(o).includes(who)).flatMap((o) => (o.mudancas ?? []).filter((m) => m.de === d && o.data !== d).slice(-1).map((m) => ({ o, m })));
  return <>
    <div className="week-bar">
      <div className="row"><button aria-label="Semana anterior" onClick={() => set(plus(from, -7))}><Icon name="back" /></button><b>{short(from)} a {short(days[6])}</b><button aria-label="Próxima semana" onClick={() => set(plus(from, 7))}><Icon name="next" /></button>{from !== monday(now) && <button onClick={() => set(monday(now))}>Esta semana</button>}</div>
      {people.length > 1 && <label>Funcionário<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Todos</option>{people.map((p) => <option key={p}>{p}</option>)}</select></label>}
      <ul className="level-key">{LEVELS.map((l) => <li key={l.id}><LevelTag n={l.id} name /></li>)}</ul>
    </div>
    <div className="week">{days.map((d) => { const list = mine.filter((o) => o.data === d).sort((a, b) => (a.prioridade ?? 9) - (b.prioridade ?? 9) || a.numero.localeCompare(b.numero)); return (
      <section key={d} className={d === now ? 'now' : d < now ? 'gone' : ''} aria-label={`${week(d)}, ${short(d)}`}>
        <h3>{week(d)}<span>{d === now ? 'hoje' : short(d)}</span></h3>
        {list.map((o) => { const s = workOf(o), st = stateOf(o, s), came = o.mudancas?.at(-1); return (
          <div key={o.id} className="job-box"><button className={`job p${o.prioridade ?? 0} ${st.tone}`} disabled={!o.aberta || busy} onClick={() => onOpen(o)}>
            <span className="top">{o.prioridade && <LevelTag n={o.prioridade} />}<KindArt kind={s?.tipo ?? kindOfService(o.tipo) ?? 'outro'} hand={o.bracal} color={s ? colorOf(s, crops) : colorOf({ tipo: kindOfService(o.tipo) ?? 'outro', bracal: o.bracal } as Service, crops)} /></span>
            <b>{o.tipo}</b><span>{/^\d/.test(nameOf(o)) ? `Talhão ${nameOf(o)}` : nameOf(o)}</span><span>{firsts(teamOf(o))}</span><small className={`state ${st.tone}`}>{st.text}</small>{st.note && <small>{st.note}</small>}{came && <small>veio de {short(came.de)}{came.motivo && `, ${came.motivo.toLowerCase()}`}</small>}
          </button>{o.aberta && s && <button className="pass" disabled={busy} onClick={() => onPass(o)}>Passar de data</button>}</div>); })}
        {moved(d).map(({ o, m }) => <p key={o.id + m.em} className="job-gone">{o.tipo}, {/^\d/.test(nameOf(o)) ? `talhão ${nameOf(o)}` : nameOf(o)}<small>passou para {short(m.para)}</small></p>)}
        {d >= now && <button className="add" disabled={busy} onClick={() => onAdd(d)} aria-label={`Adicionar na ${week(d)}, ${short(d)}`}>Adicionar</button>}
      </section>); })}</div>
    {drafts.length > 0 ? <div className="week-send"><p><b>{drafts.length === 1 ? '1 ordem guardada' : `${drafts.length} ordens guardadas`}, falta enviar</b><span>{per.join(', ')}</span></p><button className="primary" disabled={busy} onClick={() => onSend(drafts)}>{busy ? 'Enviando' : 'Enviar cronograma'}</button></div>
      : <p className="solo-soft week-tip">Toque em Adicionar no dia, monte a semana e envie tudo de uma vez.</p>}
  </>;
}
