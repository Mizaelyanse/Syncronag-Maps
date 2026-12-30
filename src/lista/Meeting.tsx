import { Icon } from '../Icon';
import { jobName, monday, plus, stateOf, teamOf, firsts, today, type Order } from '../os/store';
import type { Service } from '../servico/store';
import { falls, WEEK, type Routines } from './store';

const short = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`, dayOf = (iso: string) => new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(0, 10), week = (d: string) => WEEK[new Date(`${d}T12:00`).getDay()];
/** Dia em que o serviço terminou. Vazio: ainda não. */
export const endedOn = (o: Order, s?: Service) => (o.terminou_em ? dayOf(o.terminou_em) : s?.terminou_em ? dayOf(s.terminou_em) : !o.aberta ? o.data_final ?? o.data : null);

export type Meeting = { asked: Order[]; done: Order[]; left: Order[]; own: Order[]; routines: { nome: string; n: number; of: number; missed: string[] }[] };
/** Da segunda ao domingo: o que foi pedido, o que foi feito, e o que apareceu. */
export function meetingOf(orders: Order[], workOf: (o: Order) => Service | undefined, r: Pick<Routines, 'list' | 'marks'>, from: string, now: string): Meeting {
  const to = plus(from, 6), end = (o: Order) => endedOn(o, workOf(o)), inWeek = (d: string | null) => !!d && d >= from && d <= to;
  const asked = orders.filter((o) => !o.aberta_por_operador && o.data <= to && (inWeek(end(o)) || end(o) === null || end(o)! > to));
  const days = Array.from({ length: 7 }, (_, i) => plus(from, i)).filter((d) => d < now || d === now);
  return {
    asked, done: asked.filter((o) => inWeek(end(o))), left: asked.filter((o) => !inWeek(end(o))), own: orders.filter((o) => o.aberta_por_operador && o.data >= from && o.data <= to),
    routines: r.list.map((x) => { const due = days.filter((d) => falls(x, d)), ok = due.filter((d) => r.marks.some((m) => m.rotina === x.id && m.dia === d && m.feita)); return { nome: x.nome, n: ok.length, of: due.length, missed: due.filter((d) => d !== now && !ok.includes(d)) }; }).filter((x) => x.of),
  };
}

/** Na sexta a chefia senta com a equipe e vê em uma tela só. */
export function MeetingView({ orders, workOf, nameOf, routines, from, onWeek }: { orders: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; routines: Routines; from: string; onWeek: (d: string) => void }) {
  const now = today(), m = meetingOf(orders, workOf, routines, from, now), where = (o: Order) => (/^\d/.test(nameOf(o)) ? `talhão ${nameOf(o)}` : nameOf(o));
  const line = (o: Order, note?: string | false) => <li key={o.id}><b>{jobName(o)}</b><span>{[where(o), firsts(teamOf(o)), note].filter(Boolean).join(', ')}</span></li>;
  return <div className="meeting">
    <div className="week-bar"><div className="row"><button aria-label="Semana anterior" onClick={() => onWeek(plus(from, -7))}><Icon name="back" /></button><b>{short(from)} a {short(plus(from, 6))}</b><button aria-label="Próxima semana" disabled={plus(from, 7) > now} onClick={() => onWeek(plus(from, 7))}><Icon name="next" /></button>{from !== monday(now) && <button onClick={() => onWeek(monday(now))}>Esta semana</button>}</div></div>
    <p className="meeting-sum"><b>Pedido: {m.asked.length}. Feito: {m.done.length}.</b>{m.own.length > 0 && ` ${m.own.length} ${m.own.length === 1 ? 'aberta' : 'abertas'} pelos operadores.`}</p>
    <div className="meeting-cols">
      <section><h3>Não foi feito</h3>{m.left.length ? <ul>{m.left.map((o) => line(o, stateOf(o, workOf(o)).note || stateOf(o, workOf(o)).text.toLowerCase()))}</ul> : <p className="solo-soft">Tudo o que foi pedido foi feito.</p>}</section>
      <section><h3>O que foi feito</h3>{m.done.length ? <ul>{m.done.map((o) => line(o, week(endedOn(o, workOf(o))!)))}</ul> : <p className="solo-soft">Nada terminou nesta semana ainda.</p>}</section>
      <section><h3>Abertas pelos operadores</h3>{m.own.length ? <ul>{m.own.map((o) => line(o, week(o.data)))}</ul> : <p className="solo-soft">Nenhuma.</p>}</section>
      {m.routines.length > 0 && <section><h3>Rotina</h3><ul>{m.routines.map((r) => <li key={r.nome}><b>{r.nome}</b><span>{r.n} de {r.of}{r.missed.length > 0 && `, não feito ${r.missed.map(week).join(', ')}`}</span></li>)}</ul></section>}
    </div>
  </div>;
}
