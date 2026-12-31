import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from '../Access';
import { plain } from '../find';
import { Icon } from '../Icon';
import { colorOf, covers, fetchSketch, pct, type Service, type Sketch } from '../servico/store';
import { br, num } from '../solo/store';
import type { Crop } from '../types';
import type { Acts } from './OrderTable';
import { LevelTag } from './Level';
import { WorkSketch } from './OrderView';
import { Before, Troubles } from './Past';
import type { Occurrence } from '../ocorrencia/store';
import { beforeOf, hours, isDraft, jobName, LEVELS, monday, money, plus, span, stateOf, sumCosts, teamOf, today, type Order } from './store';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1), long = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', o);
/** Os dias que aparecem no mês, de segunda a domingo: cinco ou seis semanas inteiras. */
export function monthDays(month: string): string[] {
  const first = `${month}-01`, [y, m] = month.split('-').map(Number), last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`, out: string[] = [];
  for (let d = monday(first); d <= last || out.length % 7; d = plus(d, 1)) out.push(d);
  return out;
}
export const moveMonth = (month: string, n: number) => { const [y, m] = month.split('-').map(Number), d = new Date(y, m - 1 + n, 1, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
type Cells = { o: Order; s?: Service; state: ReturnType<typeof stateOf>; place: string; team: string; /** Quem estava antes da transferência. */ before: string; text: string };
/** Acha por talhão, pessoa, serviço, máquina ou número: todas as palavras têm de aparecer. */
export const finds = (text: string, find: string) => { const t = plain(text); return plain(find).split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
const FILTERS: [string, string][] = [['programado', 'Não começou'], ['andando', 'Em andamento'], ['parado', 'Parado'], ['conferir', 'Para conferir'], ['feito', 'Finalizado']];
const toneOf = (t: string) => (FILTERS.some(([k]) => k === t) ? t : 'programado');

export type CalendarAt = { month: string; day: string | null; order: string | null };
/** O mês inteiro na tela do computador. O dia mostra quantos serviços tem; clicando, abre todos; clicando no serviço, a ordem inteira, como uma folha. */
export function Calendar({ orders, workOf, nameOf, crops, farm, at, onAt, acts, costs, onAdd, troublesOf, onPrint, onBackTo, note }: { troublesOf?: (o: Order) => Occurrence[]; orders: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; crops: Crop[]; farm: string; at: CalendarAt; onAt: (a: CalendarAt) => void; acts: Acts; costs: boolean; onAdd: (day: string) => void; onPrint?: (o: Order, s?: Service) => void; /** Devolver ao operador o que ele disse que terminou. */ onBackTo?: (o: Order, s: Service) => void; /** O que está esperando: enviar, conferir. */ note?: ReactNode }) {
  const [find, setFind] = useState(''), [who, setWho] = useState(''), { month, day, order } = at, days = monthDays(month), now = today();
  const all: Cells[] = orders.filter((o) => o.data >= days[0] && o.data <= days[days.length - 1] || o.id === order || o.data === day).map((o) => { const s = workOf(o), state = stateOf(o, s), place = o.local ?? (/^\d/.test(nameOf(o)) ? `Talhão ${nameOf(o)}` : nameOf(o)), team = teamOf(o).join(', '), before = beforeOf(o).join(', '); return { o, s, state, place, team, before, text: [place, team, before, jobName(o), o.tipo, o.maquina_nome, o.implemento_nome, o.numero, o.observacao].join(' ') }; });
  const people = [...new Set(all.flatMap((c) => teamOf(c.o)))].sort((a, b) => a.localeCompare(b, 'pt-BR')), wanted = all.filter((c) => (!who || teamOf(c.o).includes(who)) && finds(c.text, find)), on = (d: string) => wanted.filter((c) => c.o.data === d);
  const picked = order ? all.find((c) => c.o.id === order) : undefined, go = (x: Partial<CalendarAt>) => onAt({ ...at, ...x });
  return <>
    <div className="cal-bar">
      <button aria-label="Mês anterior" onClick={() => go({ month: moveMonth(month, -1) })}><Icon name="back" /></button><h2>{cap(long(`${month}-01`, { month: 'long', year: 'numeric' }))}</h2><button aria-label="Próximo mês" onClick={() => go({ month: moveMonth(month, 1) })}><Icon name="next" /></button>
      <button disabled={month === now.slice(0, 7)} onClick={() => go({ month: now.slice(0, 7) })}>Hoje</button>
      <input type="search" id="cal-find" aria-label="Buscar no mês" placeholder="Buscar talhão, pessoa ou OS" maxLength={60} value={find} onChange={(e) => setFind(e.target.value)} />
      {people.length > 1 && <select aria-label="Funcionário" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Todos os funcionários</option>{people.map((p) => <option key={p}>{p}</option>)}</select>}
      <ul className="cal-key">{LEVELS.map((l) => <li key={l.id}><LevelTag n={l.id} name /></li>)}</ul>
    </div>
    {note}
    <div className="cal" style={{ gridTemplateRows: `26px repeat(${days.length / 7}, minmax(50px, 1fr))` }}>
      {days.slice(0, 7).map((d) => <b key={d}>{cap(long(d, { weekday: 'long' }).replace('-feira', ''))}</b>)}
      {days.map((d) => { const list = on(d), left = list.filter((c) => c.o.aberta).length, check = list.filter((c) => c.state.tone === 'conferir').length, marks = [1, 2, 3, 0].map((p) => ({ p, n: list.filter((c) => (c.o.prioridade ?? 0) === p).length })).filter((x) => x.n); return (
        <button key={d} type="button" className={['cal-day', d.slice(0, 7) !== month && 'out', d < now && 'past', d === now && 'now', list.length && 'has'].filter(Boolean).join(' ')} data-day={d} aria-label={`${long(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length === 1 ? '1 serviço' : `${list.length} serviços`}`} onClick={() => go({ day: d })}>
          <i>{+d.slice(8)}</i>{list.length > 0 && <><span className={left ? 'n' : 'n done'}>{list.length}</span><span className="t">{!left ? 'tudo finalizado' : check ? `${check} para conferir` : list.length === 1 ? '1 serviço' : `${list.length} serviços`}</span>
            <span className="m">{list.length <= 6 ? marks.flatMap((x) => Array.from({ length: x.n }, (_, i) => <u key={`${x.p}${i}`} className={`pr${x.p}`} />)) : marks.map((x) => <u key={x.p} className={`pr${x.p} all`} style={{ flexGrow: x.n }} />)}</span></>}
        </button>); })}
    </div>
    {day && !picked && <Day key={day} day={day} list={on(day)} find={find} moved={orders.flatMap((o) => (o.mudancas ?? []).filter((m) => m.de === day && o.data !== day).slice(-1).map((m) => `${jobName(o)}, ${o.local ?? nameOf(o)}, passou para ${br(m.para)}`))} busy={acts.busy} onFind={setFind} onDay={(d) => onAt({ month: d.slice(0, 7), day: d, order: null })} onOpen={(id) => go({ order: id })} onAdd={day >= now ? () => onAdd(day) : undefined} onClose={() => go({ day: null })} />}
    {picked && <Sheet key={picked.o.id} troubles={troublesOf?.(picked.o) ?? []} c={picked} crops={crops} farm={farm} acts={acts} costs={costs} onPrint={onPrint} onBackTo={onBackTo} onClose={() => go({ order: null, ...(day && picked.o.data !== day && { day: picked.o.data, month: picked.o.data.slice(0, 7) }) })} />}
  </>;
}

/** Todos os serviços do dia. Em fazenda grande são dezenas: tem busca, e filtro pela situação. */
function Day({ day, list, find, moved, busy, onFind, onDay, onOpen, onAdd, onClose }: { day: string; list: Cells[]; find: string; /** O que saiu deste dia. */ moved: string[]; busy: boolean; onFind: (t: string) => void; onDay: (d: string) => void; onOpen: (id: string) => void; onAdd?: () => void; onClose: () => void }) {
  const [tone, setTone] = useState(''), count = (k: string) => list.filter((c) => toneOf(c.state.tone) === k).length;
  const shown = list.filter((c) => !tone || toneOf(c.state.tone) === tone).sort((a, b) => +(b.state.tone === 'conferir') - +(a.state.tone === 'conferir') || +b.o.aberta - +a.o.aberta || (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) || a.place.localeCompare(b.place, 'pt-BR', { numeric: true }) || a.o.numero.localeCompare(b.o.numero));
  return (
    <Modal wide loose title={cap(long(day, { weekday: 'long', day: 'numeric', month: 'long' }))} onClose={onClose}>
      <div className="day-win">
        <div className="day-bar">
          <input type="search" id="day-find" aria-label="Buscar no dia" autoFocus placeholder="Buscar por nome, talhão, serviço ou número da OS" maxLength={60} value={find} onChange={(e) => onFind(e.target.value)} />
          <button onClick={() => onDay(plus(day, -1))}><Icon name="back" />Dia anterior</button><button onClick={() => onDay(plus(day, 1))}>Próximo dia<Icon name="next" /></button>{onAdd && <button className="primary" disabled={busy} onClick={onAdd}>Adicionar serviço</button>}
        </div>
        {list.length > 1 && <div className="chips" role="group" aria-label="Situação"><button aria-pressed={!tone} onClick={() => setTone('')}>Todos ({list.length})</button>{FILTERS.filter(([k]) => count(k)).map(([k, name]) => <button key={k} aria-pressed={tone === k} onClick={() => setTone(tone === k ? '' : k)}>{name} ({count(k)})</button>)}</div>}
        {shown.length ? <ul className="day-cards">{shown.map((c) => <li key={c.o.id}><button type="button" className={`pr${c.o.prioridade ?? 0} ${c.o.aberta ? '' : 'over'}`} onClick={() => onOpen(c.o.id)}>
          <b>{jobName(c.o)}</b>{c.o.prioridade && <LevelTag n={c.o.prioridade} />}<span className="w">{c.place}</span><span>{c.team}{c.before && `, antes ${c.before}`}</span><span>{c.o.bracal ? 'Braçal' : [c.o.maquina_nome, c.o.implemento_nome].filter(Boolean).join(', ')}</span><span className={`state ${c.state.tone}`}>{c.state.text}</span>{c.state.note && <small>{c.state.note}</small>}<small>OS {c.o.numero}</small>
        </button></li>)}</ul> : <p className="empty">{find || tone ? 'Nenhum serviço com esta busca neste dia.' : 'Nenhum serviço neste dia.'}{(find || tone) && <button className="os-link" onClick={() => { onFind(''); setTone(''); }}>Limpar a busca</button>}</p>}
        {moved.length > 0 && <p className="solo-soft">{moved.join('. ')}.</p>}
      </div>
    </Modal>
  );
}

/** A ordem inteira em uma folha, como um PDF, com o que dá para fazer com ela do lado. */
function Sheet({ c: { o, s, state, place, team }, crops, farm, acts, costs, troubles, onPrint, onBackTo, onClose }: { troubles: Occurrence[]; c: Cells; crops: Crop[]; farm: string; acts: Acts; costs: boolean; onPrint?: (o: Order, s?: Service) => void; onBackTo?: (o: Order, s: Service) => void; onClose: () => void }) {
  const drawn = s && !s.bracal && !s.local && s.inicio_em ? s : undefined, [sketch, setSketch] = useState<Sketch | null>(null), recado = s?.recado ?? (o.missao as { recado?: string } | null)?.recado;
  useEffect(() => { if (!drawn) return; let on = true; fetchSketch(drawn).then((x) => { if (on) setSketch(x); }, () => {}); return () => { on = false; }; }, [drawn?.id, drawn?.feito]);
  const when = (iso?: string | null) => iso && new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), note = o.observacao?.trim(), job = jobName(o);
  type Row = [string, ReactNode];
  const block = (title: string, rows: Row[]) => { const list = rows.filter(([, v]) => v); return list.length > 0 && <section><h4>{title}</h4><dl>{list.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>; };
  return (
    <Modal wide loose title={`OS ${o.numero}`} onClose={onClose}>
      <div className="paper-win">
        <article className="paper">
          <header><div><small>{farm}</small><h3>Ordem de serviço</h3></div><div className="num"><small>Número</small><b>{o.numero}</b></div></header>
          <div className="big"><h2>{job}</h2><p>{place}</p><span className={`state ${state.tone}`}>{state.text}{state.note && `, ${state.note}`}</span></div>
          {block('O que fazer', [['Data', `${br(o.data)}${o.data_final && o.data_final !== o.data ? ` até ${br(o.data_final)}` : ''}, ${long(o.data, { weekday: 'long' })}`], ['Prioridade', o.prioridade && <LevelTag n={o.prioridade} name />], ['Área', o.area != null && `${num(Number(o.area), 1)} ha`], ['Recado para o operador', recado], ['Observação', note && note !== job && note], ['Produtos', o.ordens_produtos.length > 0 && <ul>{o.ordens_produtos.map((p) => <li key={p.item}>{p.nome}: {num(Number(p.quantidade), 3)} {p.unidade}</li>)}</ul>]])}
          {block('Quem e com o quê', [[teamOf(o).length > 1 ? 'Equipe' : 'Funcionário', team], ['Operador anterior', beforeOf(o).length > 0 && <Before order={o} />], ['Máquina', o.bracal ? 'Braçal, sem máquina' : o.maquina_nome], ['Implemento', !o.bracal && o.implemento_nome], ['Largura de trabalho', s && !s.bracal && Number(s.largura) > 0 && `${num(Number(s.largura), 1)} metros`], ['Horímetro', o.hor_inicial !== null && (o.aberta ? num(Number(o.hor_inicial), 1) : `${num(Number(o.hor_inicial), 1)} a ${num(Number(o.hor_final ?? o.hor_inicial), 1)}`)]])}
          {troubles.length > 0 && <section><h4>{troubles.length === 1 ? 'Ocorrência neste serviço' : 'Ocorrências neste serviço'}</h4><div className="paper-past"><Troubles list={troubles} /></div></section>}
          {block('Andamento', [['Começou', when(s?.inicio_em)], ['Feito', drawn && covers(drawn) && pct(drawn.feito)], ['Terminou', s?.terminou_em && `${when(s.terminou_em)}${s.terminou_por ? `, disse ${s.terminou_por}` : ''}`], ['Horas', hours(o) > 0 && span(hours(o))], ['Diesel', (o.diesel_gasto ?? o.abastecido) ? `${num(Number(o.diesel_gasto ?? o.abastecido), 1)} L` : ''], [o.aberta ? 'Custo até agora' : 'Custo', costs && o.ordens_custos && money(sumCosts([o]).total)]])}
          {sketch && drawn && (sketch.shape.length > 0 || sketch.lines.length > 0) && <section><h4>O que já foi feito no talhão</h4><WorkSketch sketch={sketch} color={colorOf(drawn, crops)} trail={false} /></section>}
          {block('Histórico da ordem', [['Aberta por', o.por_nome], ['Enviada ao celular', when(o.enviada_em)], ['Mudou de dia', (o.mudancas?.length ?? 0) > 0 && <ul>{o.mudancas!.map((m) => <li key={m.em}>de {br(m.de)} para {br(m.para)}{m.motivo && `, ${m.motivo.toLowerCase()}`}{m.por && `, por ${m.por}`}</li>)}</ul>], ['Finalizada por', !o.aberta && o.conferida_por]])}
        </article>
        <nav className="paper-acts" aria-label="O que fazer com esta ordem">
          <button onClick={onClose}><Icon name="back" />Voltar para o dia</button>
          {o.aberta && <>
            {acts.close && <button className="primary" disabled={acts.busy} onClick={() => acts.close!(o)}>Finalizar</button>}
            {acts.send && !s && <button disabled={acts.busy} onClick={() => acts.send!(o)}>{isDraft(o) ? 'Enviar ao celular' : 'Programar no celular'}</button>}
            {onBackTo && s && state.tone === 'conferir' && <button disabled={acts.busy} onClick={() => onBackTo(o, s)}>Devolver ao operador</button>}
            {acts.hand && <button disabled={acts.busy} onClick={() => acts.hand!(o)}>Transferir</button>}
            {acts.pass && !o.por_dia && <button disabled={acts.busy} onClick={() => acts.pass!(o)}>Passar de data</button>}
          </>}
          {onPrint && <button onClick={() => onPrint(o, s)}>Imprimir ou PDF</button>}
          <button disabled={acts.busy} onClick={() => acts.edit(o)}>Corrigir</button>
          {o.aberta && <button className="danger" disabled={acts.busy} onClick={() => acts.remove(o)}>Excluir</button>}
        </nav>
      </div>
    </Modal>
  );
}
