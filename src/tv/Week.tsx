import { formatHa } from '../geo';
import { type TankKind, amountOf, fillOf, isLow, tankLabel, tankOf } from '../painel/tanks';
import { Vessel } from '../painel/Vessel';
import type { Data, Farm } from '../types';
import { SITUATION, type Situation } from '../servico/situation';
import type { Task, Week } from './api';

/** Agenda, resumo da semana e tonéis na TV. Nome de funcionário e custo nunca chegam aqui. */

export type Row = Task & { where: string; state: Situation; /** O dia marcado já passou. É um aviso ao lado, e não uma situação. */ late: boolean };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (day: string, n: number) => { const d = new Date(`${day}T12:00`); d.setDate(d.getDate() + n); return iso(d); };
const br = (d: string) => d.split('-').slice(1).reverse().join('/');
const today = () => new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });

/** O que é da fazenda da TV, ou fora dos talhões, com a situação de cada um. */
export function weekList(week: Week, data: Data, now = today()): Row[] {
  return week.ordens.flatMap((o): Row[] => {
    const f = data.fields.find((x) => x.id === o.campo);
    if (!o.local && (!f || f.farmId !== data.farmId)) return [];
    // servidor de antes da 1.69 não manda a palavra pronta
    const state: Situation = o.situacao ?? (o.feita ? 'feito' : o.andando ? 'andando' : o.conferir ? 'conferir' : 'esperando');
    return [{ ...o, where: o.local ? o.local[0].toUpperCase() + o.local.slice(1) : `Talhão ${f!.number}`, state, late: !o.por_dia && state !== 'feito' && state !== 'conferir' && o.dia < now }];
  });
}
const LEVEL: Record<number, string> = { 1: '#d93a2b', 2: '#f0b429', 3: '#2f9e55' };

const CARDS = 5;
export function AgendaScene({ monday, list, now: going, done }: { monday: string; list: Row[]; /** Andando ou parado agora: fica grande, em cima da semana. */ now: Row[]; /** Porcentagem por talhão e serviço. */ done: Record<string, number> }) {
  // no domingo a semana de trabalho acabou: mostra hoje e os próximos seis dias
  const now = today(), start = now === plus(monday, 6) ? now : monday, days = Array.from({ length: 7 }, (_, i) => plus(start, i)), old = list.filter((r) => r.dia < start && r.state !== 'feito'), rank = { andando: 0, parado: 1, esperando: 2, conferir: 3, feito: 4 };
  // domingo só aparece quando há serviço, ou quando é hoje
  const shown = days.filter((d) => new Date(`${d}T12:00`).getDay() !== 0 || d === now || list.some((r) => r.dia === d));
  return (
    <section className="tv-season tv-agenda">
      <h2>Agenda da semana<span className="tv-legend">{[1, 2, 3].map((n) => <span key={n}><i style={{ background: LEVEL[n] }} />{['Urgente', 'Importante', 'Pode esperar'][n - 1]}</span>)}</span></h2><p>{br(start)} a {br(plus(start, 6))}{old.length > 0 && <b> {old.length} {old.length === 1 ? 'serviço ficou' : 'serviços ficaram'} de dias anteriores</b>}</p>
      {going.length > 0 && <div className="tv-today"><h3>Agora na fazenda</h3><ul>{going.sort((a, b) => rank[a.state] - rank[b.state]).slice(0, 4).map((r) => <li key={r.id} style={{ borderColor: SITUATION[r.state].color }}><b>{r.nome}</b><span>{r.where}</span><em style={{ color: SITUATION[r.state].color }}>{r.state === 'andando' && !r.bracal && done[`${r.campo}|${r.nome}`] ? `${Math.floor(done[`${r.campo}|${r.nome}`])}%` : SITUATION[r.state].name}</em></li>)}</ul></div>}
      <div className="tv-days" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>{shown.map((d) => {
        const of = list.filter((r) => r.dia === d).sort((a, b) => rank[a.state] - rank[b.state] || +b.late - +a.late || (a.prioridade ?? 9) - (b.prioridade ?? 9)), week = new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', '');
        return <div key={d} className={d === now ? 'today' : ''}>
          <h3>{week[0].toUpperCase() + week.slice(1)}<span>{d === now ? 'Hoje' : br(d)}</span></h3>
          <ul>{of.slice(0, of.length > CARDS ? CARDS - 1 : CARDS).map((r) => <li key={r.id} className={r.state} style={{ borderColor: (r.prioridade && LEVEL[r.prioridade]) || '#6a5d53' }}><b>{r.nome}</b><span>{r.where}{r.numero && <small>OS {r.numero}</small>}</span><em style={{ color: SITUATION[r.state].color }}>{SITUATION[r.state].name}</em>{r.late && <em className="late">Atrasado</em>}</li>)}</ul>
          {of.length > CARDS && <p>E mais {of.length - CARDS + 1}</p>}{!of.length && <p>Livre</p>}
        </div>; })}</div>
    </section>
  );
}

/** Na Lista de serviços não há semana: falta fazer, fazendo e feito hoje. */
export function ListScene({ week, list }: { week: Week; list: Row[] }) {
  const now = today(), routines = (week.rotinas ?? []).map((r) => ({ id: r.id, nome: r.nome, where: r.local ?? 'Rotina', state: (r.feita ? 'feito' : 'esperando') as Situation, prioridade: null as number | null, numero: null as string | null }));
  const all = [...list.map((r) => ({ id: r.id, nome: r.nome, where: r.where, state: r.state, prioridade: r.prioridade, numero: r.numero ?? null, dia: r.dia })), ...routines.map((r) => ({ ...r, dia: now }))];
  const cols: [string, typeof all][] = [['Falta fazer', all.filter((r) => r.state === 'esperando' || r.state === 'parado').sort((a, b) => (a.prioridade ?? 9) - (b.prioridade ?? 9))], ['Fazendo', all.filter((r) => r.state === 'andando')], ['Feito hoje', all.filter((r) => r.state === 'conferir' || (r.state === 'feito' && r.dia === now))]], MAX = 7;
  return (
    <section className="tv-season tv-agenda tv-list">
      <h2>Serviços de hoje</h2>
      <div className="tv-days">{cols.map(([name, of]) => <div key={name} className={name === 'Fazendo' ? 'today' : ''}><h3>{name}<span>{of.length}</span></h3>
        <ul>{of.slice(0, of.length > MAX ? MAX - 1 : MAX).map((r) => <li key={r.id} className={r.state} style={{ borderColor: (r.prioridade && LEVEL[r.prioridade]) || SITUATION[r.state].color }}><b>{r.nome}</b><span>{r.where}{r.numero && <small>OS {r.numero}</small>}</span>{(r.state === 'parado' || r.state === 'conferir') && <em style={{ color: SITUATION[r.state].color }}>{SITUATION[r.state].name}</em>}</li>)}</ul>
        {of.length > MAX && <p>E mais {of.length - MAX + 1}</p>}{!of.length && <p>{name === 'Fazendo' ? 'Ninguém agora' : name === 'Feito hoje' ? 'Nada ainda' : 'Tudo feito'}</p>}</div>)}</div>
    </section>
  );
}

export type Alert = { text: string; tone: 'bad' | 'low' | 'good' };
/** O que pede atenção, o mais grave primeiro. */
export function alertsOf(week: Week, list: Row[], soon: string[]): Alert[] {
  const late = list.filter((r) => r.late), urgent = list.filter((r) => r.prioridade === 1 && r.state === 'esperando'), check = list.filter((r) => r.state === 'conferir').length, low = week.toneis.map((t) => fillOf(t, week.estoque)).filter(isLow);
  return [
    ...low.map((f): Alert => ({ tone: 'bad', text: `${f.tank.nome} acabando: tem ${amountOf(f.amount, f.tank.tipo)}` })),
    ...urgent.slice(0, 3).map((r): Alert => ({ tone: 'bad', text: `Urgente: ${r.nome}, ${r.where}${r.late ? `, era para ${br(r.dia)}` : `, ${br(r.dia)}`}` })),
    ...(late.length ? [{ tone: 'low', text: late.length === 1 ? `Atrasado: ${late[0].nome}, ${late[0].where}` : `${late.length} serviços atrasados` } as Alert] : []),
    ...(check ? [{ tone: 'low', text: check === 1 ? '1 serviço aguardando conferência' : `${check} serviços aguardando conferência` } as Alert] : []),
    ...soon.slice(0, 2).map((text): Alert => ({ tone: 'good', text })),
  ].slice(0, 7);
}

export function WeekScene({ monday, list, alerts }: { monday: string; list: Row[]; alerts: Alert[] }) {
  const done = list.filter((r) => r.state === 'feito'), left = list.filter((r) => r.state !== 'feito' && r.state !== 'andando' && r.dia <= plus(monday, 6)).length, going = list.filter((r) => r.state === 'andando').length, by = new Map<string, number>();
  for (const r of done) if (Number(r.area) > 0) by.set(r.nome, (by.get(r.nome) ?? 0) + Number(r.area));
  const rows = [...by].sort((a, b) => b[1] - a[1]).slice(0, 5), total = [...by.values()].reduce((a, b) => a + b, 0);
  return (
    <section className="tv-season tv-week">
      <h2>Resumo da semana</h2>
      <div className="tv-big"><div><b>{done.length}</b>{done.length === 1 ? 'serviço concluído' : 'serviços concluídos'}</div><div><b>{going}</b>em andamento</div><div><b>{left}</b>para fazer ou conferir</div></div>
      <div className="tv-two">
        <div><h3>Área feita{total > 0 && `: ${formatHa(total)}`}</h3>{rows.length ? <ul className="tv-bars">{rows.map(([k, n]) => <li key={k}><b>{k}</b><span>{formatHa(n)}</span><i><u style={{ width: `${(n / rows[0][1]) * 100}%`, background: '#f08a1a' }} /></i></li>)}</ul> : <p>Nenhuma ordem com área fechada nesta semana.</p>}</div>
        <div><h3>Atenção</h3>{alerts.length ? <ul className="tv-alerts">{alerts.map((a) => <li key={a.text} className={a.tone}>{a.text}</li>)}</ul> : <p>Tudo em dia.</p>}</div>
      </div>
    </section>
  );
}

export function TanksScene({ week, farms }: { week: Week; farms: Farm[] }) {
  const list = week.toneis.map((t) => fillOf(t, week.estoque)).filter((f) => !f.lost).sort((a, b) => +isLow(b) - +isLow(a)).slice(0, 8);
  return (
    <section className="tv-season">
      <h2>Silos e tonéis</h2>
      <ul className={`tv-tanks${list.length > 4 ? ' many' : ''}`}>{list.map((f) => { const t = f.tank, milk = t.tipo === 'leite', where = farms.find((x) => x.id === t.centro)?.name; return <li key={t.id} className={isLow(f) ? 'low' : ''}>
        <Vessel kind={t.tipo as TankKind} color={tankOf(t.tipo).color} level={f.level} label={t.nome} />
        <b>{t.nome}</b><strong>{milk ? `${Math.round(f.amount / 1.03).toLocaleString('pt-BR')} litros` : amountOf(f.amount, t.tipo)}</strong><span>{isLow(f) ? 'Acabando' : [Math.round(f.level * 100) + '% cheio', tankLabel(t), where].filter(Boolean).join(', ')}</span></li>; })}</ul>
    </section>
  );
}
