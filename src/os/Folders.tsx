import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Confirm, useAction } from '../Access';
import { formatHa, hectares } from '../geo';
import { Icon, type IconName } from '../Icon';
import type { User } from '../session';
import { FieldSelect } from '../solo/Review';
import { LayerView, Notice, Pies, ToDo, Verdict } from '../solo/SoilView';
import { br, latest, num, type SoilRow } from '../solo/store';
import type { Data } from '../types';
import { OrderForm } from './OrderForm';
import { byService, canFix, canRegister, hours, span, today, type Order, type Orders } from './store';
import './os.css';

/** Tela cheia por cima do mapa, com o botão de voltar. */
export function Page({ icon, title, back, onBack, children }: { icon: IconName; title: string; back: string; onBack: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="solo-page" onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); onBack(); }}>
      <header><button onClick={onBack}><Icon name="back" />{back}</button><Icon name={icon} /><h1>{title}</h1></header>
      <div className="solo-body"><div className="solo-width">{children}</div></div>
    </dialog>
  );
}

const times = (n: number) => `${n} ${n === 1 ? 'ordem' : 'ordens'}`;

/** As pastas do talhão, como no computador: cada assunto no seu lugar, sem despejar tudo na ficha. */
export function FieldFolders({ soil, orders, onSoil, onOrders }: { /** Vazio esconde a pasta. */ soil?: SoilRow[]; orders?: Order[]; onSoil: () => void; onOrders: () => void }) {
  const dates = soil ? [...new Set(soil.map((r) => r.data))].sort() : [];
  if (!soil && !orders) return null;
  return (
    <section className="field-folders">
      {soil && <button className="folder" onClick={onSoil} disabled={!dates.length}><Icon name="soil" /><b>Análise de solo</b><span>{dates.length ? `${dates.length} ${dates.length === 1 ? 'análise' : 'análises'}` : 'Nenhuma'}</span>{dates.length > 0 && <small>Última em {br(dates.at(-1)!)}</small>}</button>}
      {orders && <button className="folder" onClick={onOrders}><Icon name="tool" /><b>Ordens de serviço</b><span>{orders.length ? times(orders.length) : 'Nenhuma'}</span>{orders.length > 0 && <small>Última em {br(orders[0].data)}</small>}</button>}
    </section>
  );
}

/** Pasta de análises para quem só consulta. O administrador tem a página completa. */
export function SoilFolder({ rows, campo, title, onBack }: { rows: SoilRow[]; campo: string; title: string; onBack: () => void }) {
  const [when, setWhen] = useState<string>();
  const dates = [...new Set(rows.filter((r) => r.campo === campo).map((r) => r.data))].sort().reverse(), current = latest(rows, campo, when);
  return (
    <Page icon="soil" title="Análise de solo" back="Voltar" onBack={onBack}>
      <h2>{title}</h2>
      {dates.length > 1 && <div className="chips solo-dates" role="group" aria-label="Análises">{dates.map((d, i) => <button key={d} aria-pressed={d === current?.data} onClick={() => setWhen(i ? d : undefined)}>{br(d)}{i === 0 && ', atual'}</button>)}</div>}
      {current ? <><Verdict current={current} /><Pies current={current} /><section><h3>O que fazer</h3><ToDo current={current} /></section><details className="solo-numbers"><summary>Ver número por número</summary>{current.layers.map((l) => <LayerView key={l.id} layer={l} />)}</details><Notice /></> : <p className="solo-soft">Nenhuma análise.</p>}
    </Page>
  );
}

const at = (t: string | null) => t?.slice(0, 5);
function OrderLine({ o, name, ha, me, busy, onEdit, onRemove }: { o: Order; /** Talhão, quando a lista mistura vários. */ name?: string; ha: number; me: User; busy: boolean; onEdit: () => void; onRemove: () => void }) {
  const h = hours(o);
  return (
    <li>
      <div>
        <b>{o.numero ? `OS ${o.numero}` : o.recusada ? 'Não foi aceita' : 'Esperando a internet'}</b>
        <span>{[name && `${o.tipo}, ${name}`, br(o.data), o.inicio && o.fim && `das ${at(o.inicio)} às ${at(o.fim)} (${span(h)})`, o.por_nome].filter(Boolean).join(', ')}</span>
        {(o.produto || o.dose !== null) && <p>{[o.produto, o.dose !== null && `${num(o.dose)} ${o.unidade}${o.unidade.endsWith('/ha') && ha ? `, ${num(o.dose * ha, 1)} ${o.unidade.split('/')[0]} no talhão` : ''}`].filter(Boolean).join(': ')}</p>}
        {o.observacao && <p>{o.observacao}</p>}
      </div>
      {o.numero && <div className="acts">{canFix(me, o) && <button disabled={busy} onClick={onEdit}>Corrigir</button>}{me.papel === 'ADM' && <button className="danger" disabled={busy} onClick={onRemove}>Excluir</button>}</div>}
    </li>
  );
}

/** Histórico de ordens de serviço: de um talhão, ou de todos para o administrador. Um ano por vez, uma pasta por serviço. */
export function OrdersPage({ data, me, orders, field: first, onNote, onBack }: { data: Data; me: User; orders: Orders; field?: string; onNote: (text: string) => void; onBack: () => void }) {
  const [field, setField] = useState(first);
  const [year, setYear] = useState<string>();
  const [open, setOpen] = useState<string>();
  const [form, setForm] = useState<{ edit?: Order } | null>(null);
  const [removing, setRemoving] = useState<Order | null>(null);
  const { busy, error, act } = useAction(async () => {});
  const f = data.fields.find((x) => x.id === field), nameOf = (id: string) => { const x = data.fields.find((y) => y.id === id); return x ? `talhão ${x.number}` : 'talhão excluído'; };
  const own = field ? orders.list.filter((o) => o.campo === field) : orders.list;
  const years = [...new Set([today().slice(0, 4), ...own.map((o) => o.data.slice(0, 4))])].sort().reverse(), y = year && years.includes(year) ? year : years[0];
  const list = own.filter((o) => o.data.startsWith(y)), groups = byService(list), total = list.reduce((s, o) => s + hours(o), 0), most = Math.max(1, ...groups.map((g) => g.orders.length));
  const fields = data.fields.map((x) => ({ x, n: list.filter((o) => o.campo === x.id).length })).filter((r) => r.n).sort((a, b) => b.n - a.n || a.x.number.localeCompare(b.x.number, 'pt-BR', { numeric: true }));
  const line = (o: Order, mixed: boolean) => { const x = data.fields.find((q) => q.id === o.campo); return <OrderLine key={o.id} o={o} name={mixed ? nameOf(o.campo) : undefined} ha={x ? hectares(x.geometry) : 0} me={me} busy={busy} onEdit={() => setForm({ edit: o })} onRemove={() => setRemoving(o)} />; };
  const back = () => { if (field && !first) { setField(undefined); setOpen(undefined); } else onBack(); };
  return (
    <Page icon="tool" title="Ordens de serviço" back={field && !first ? 'Voltar' : first ? 'Voltar' : 'Mapa'} onBack={back}>
      <div className="solo-title"><div><h2>{f ? `Talhão ${f.number}${f.name ? `, ${f.name}` : ''}` : 'Todos os talhões'}</h2><p className="solo-soft">{[f && formatHa(hectares(f.geometry)), `${times(list.length)} em ${y}`, total > 0 && `${span(total)} de serviço`].filter(Boolean).join(', ')}</p></div>
        {canRegister(me) && <button className="primary" onClick={() => setForm({})}>Registrar OS</button>}</div>
      <div className="chips solo-dates" role="group" aria-label="Ano">{years.map((v) => <button key={v} aria-pressed={v === y} onClick={() => { setYear(v); setOpen(undefined); }}>{v}</button>)}</div>
      {error && <p className="warn" role="alert">{error}</p>}
      {!list.length ? <p className="solo-soft">Nenhum serviço registrado em {y}.</p> : <>
        <section><h3>Por serviço</h3>
          <ul className="os-groups">{groups.map((g) => (
            <li key={g.tipo} className={open === g.tipo ? 'open' : ''}>
              <button aria-expanded={open === g.tipo} onClick={() => setOpen(open === g.tipo ? undefined : g.tipo)}><Icon name="file" /><b>{g.tipo}</b><span>{g.orders.length} {g.orders.length === 1 ? 'vez' : 'vezes'}{g.hours > 0 && `, ${span(g.hours)}`}</span><i aria-hidden="true"><u style={{ width: `${(g.orders.length / most) * 100}%` }} /></i></button>
              {open === g.tipo && <ul className="os-list">{g.orders.map((o) => line(o, !field))}</ul>}
            </li>))}</ul></section>
        {!field && fields.length > 0 && <section><h3>Por talhão</h3><div className="folders os-fields">{fields.map(({ x, n }) => <button key={x.id} className="folder" onClick={() => { setField(x.id); setOpen(undefined); }}><b>Talhão {x.number}</b><span>{times(n)}</span></button>)}</div></section>}
      </>}
      {!field && data.fields.length > 0 && <label className="solo-other">Abrir um talhão<FieldSelect data={data} value="" label="Abrir um talhão" onChange={(id) => { setField(id); setOpen(undefined); }} /></label>}
      {form && <OrderForm data={data} orders={orders} field={field} edit={form.edit} onDone={onNote} onClose={() => setForm(null)} />}
      {removing && <Confirm title={`Excluir a OS ${removing.numero}?`} text={`${removing.tipo}, ${nameOf(removing.campo)}, em ${br(removing.data)}. Sai do histórico, e não dá para desfazer.`} ok="Excluir OS" onYes={() => act(() => orders.remove(removing.id))} onClose={() => setRemoving(null)} />}
    </Page>
  );
}
