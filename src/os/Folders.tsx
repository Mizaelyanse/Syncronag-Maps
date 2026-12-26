import { useMemo, useState } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import { FieldSelect } from '../solo/Review';
import { LayerView, Notice, Pies, ToDo, Verdict } from '../solo/SoilView';
import { br, latest, num, type SoilRow } from '../solo/store';
import type { Data } from '../types';
import type { User } from '../session';
import { isHere } from '../presence';
import { Costs } from './Costs';
import { OrderForm } from './OrderForm';
import { Page } from './Page';
import { Registers } from './Registers';
import { Stock } from './Stock';
import { byService, canCare, check, days, hours, money, span, sumCosts, useSetup, type Order } from './store';
import { KindArt } from '../servico/Kinds';
import { covers, pct, daysOf, kindOf, type Service, type Services } from '../servico/store';
import './os.css';

const times = (n: number) => `${n} ${n === 1 ? 'ordem' : 'ordens'}`;

/** As pastas do talhão, como no computador: cada assunto no seu lugar, sem despejar tudo na ficha. */
export function FieldFolders({ soil, orders, work, onSoil, onOrders, onWork }: { /** Vazio esconde a pasta. */ soil?: SoilRow[]; orders?: Order[]; /** Quantos serviços do campo e quando foi o último. */ work?: { n: number; last: string }; onWork: () => void; onSoil: () => void; onOrders: () => void }) {
  const dates = soil ? [...new Set(soil.map((r) => r.data))].sort() : [];
  if (!soil && !orders && !work) return null;
  return (
    <section className="field-folders">
      {soil && <button className="folder" onClick={onSoil} disabled={!dates.length}><Icon name="soil" /><b>Análise de solo</b><span>{dates.length ? `${dates.length} ${dates.length === 1 ? 'análise' : 'análises'}` : 'Nenhuma'}</span>{dates.length > 0 && <small>Última em {br(dates.at(-1)!)}</small>}</button>}
      {orders && <button className="folder" onClick={onOrders}><Icon name="tool" /><b>Ordens de serviço</b><span>{orders.length ? times(orders.length) : 'Nenhuma'}</span>{orders.length > 0 && <small>Última em {br(orders[0].data)}</small>}</button>}
      {work && <button className="folder" onClick={onWork} disabled={!work.n}><Icon name="pin" /><b>Serviços</b><span>{work.n ? `${work.n} ${work.n === 1 ? 'serviço' : 'serviços'}` : 'Nenhum'}</span>{work.n > 0 && <small>Último em {work.last}</small>}</button>}
    </section>
  );
}

/** Pasta de análises para quem só consulta. O administrador tem a página completa. */
export function SoilFolder({ rows, campo, title, season, onBack }: { /** Só as da safra aberta. */ rows: SoilRow[]; campo: string; title: string; season: string; onBack: () => void }) {
  const [when, setWhen] = useState<string>();
  const dates = [...new Set(rows.filter((r) => r.campo === campo).map((r) => r.data))].sort().reverse(), current = latest(rows, campo, when);
  return (
    <Page icon="soil" title="Análise de solo" back="Voltar" onBack={onBack}>
      <h2>{title}</h2><p className="solo-soft">{season}</p>
      {dates.length > 1 && <div className="chips solo-dates" role="group" aria-label="Análises">{dates.map((d, i) => <button key={d} aria-pressed={d === current?.data} onClick={() => setWhen(i ? d : undefined)}>{br(d)}{i === 0 && ', atual'}</button>)}</div>}
      {current ? <><Verdict current={current} /><Pies current={current} /><section><h3>O que fazer</h3><ToDo current={current} /></section><details className="solo-numbers"><summary>Ver número por número</summary>{current.layers.map((l) => <LayerView key={l.id} layer={l} />)}</details><Notice /></> : <p className="solo-soft">Nenhuma análise.</p>}
    </Page>
  );
}

function OrderLine({ o, name, work, unsent, onSee, acts }: { o: Order; /** Aberta que poderia ter ido para o operador e não foi. */ unsent?: () => void; /** Pintura programada nesta ordem. */ work?: Service; onSee: (s: Service) => void; /** Talhão, quando a lista mistura vários. */ name?: string; acts?: { busy: boolean; edit: () => void; remove: () => void; close?: () => void } }) {
  const c = o.ordens_custos, cost = c && sumCosts([o]), diesel = o.diesel_gasto ?? o.abastecido;
  return (
    <li>
      <div>
        <b>OS {o.numero}</b>
        <span>{[name, br(o.data), o.aberta ? 'em aberto' : o.horas != null ? `${o.data_final && o.data_final !== o.data ? `até ${br(o.data_final)}, ` : ''}${span(o.horas)} em ${days(o.data, o.data_final ?? o.data)}` : `das ${o.inicio.slice(0, 5)} às ${o.fim.slice(0, 5)} (${span(hours(o))})`].filter(Boolean).join(', ')}</span>
        <p>{[o.funcionario_nome, o.maquina_nome, o.implemento_nome].filter(Boolean).join(', ')}</p>
        {(o.hor_inicial !== null || diesel !== null) && <p>{[o.hor_inicial !== null && (o.aberta ? `Horímetro inicial ${num(o.hor_inicial, 1)}` : `Horímetro ${num(o.hor_inicial, 1)} a ${num(o.hor_final!, 1)} (${num(o.hor_final! - o.hor_inicial, 1)} h)`), diesel !== null && `diesel ${num(diesel, 1)} L`, o.abastecido && `abastecido ${num(o.abastecido, 1)} L`].filter(Boolean).join(', ')}</p>}
        {o.ordens_produtos.length > 0 && <p>{o.ordens_produtos.map((p) => `${p.nome}: ${num(p.quantidade)} ${p.unidade}${o.area ? ` (${num(p.quantidade / o.area)} por ha)` : ''}`).join(', ')}</p>}
        {o.observacao && <p>{o.observacao}</p>}
        {!work && unsent && <p className="os-work os-note"><span>Sem missão no celular do operador: ela foi excluída ou nunca foi enviada.</span><button className="primary" onClick={unsent}>Enviar agora</button></p>}
        {work?.recado && <p>Recado: {work.recado}</p>}
        {work && <p className="os-work"><KindArt kind={work.tipo} color={kindOf(work.tipo).color} /><span>{work.status === 'programado' ? `Enviado para ${o.funcionario_nome.split(' ')[0]}, esperando iniciar` : covers(work) ? `Pintura ${work.feito ? pct(work.feito) : 'menos de 1%'} feita, ${daysOf(work)}` : work.status === 'andando' ? 'Fazendo agora' : `Executado em ${daysOf(work)}`}</span>{work.status !== 'programado' && <button onClick={() => onSee(work)}>Ver no mapa</button>}</p>}
        {cost && <p className="os-cost">{money(cost.total)}{o.aberta ? ' até agora' : (c!.mao_obra === null || c!.diesel === null) && ', falta valor para completar'}</p>}
      </div>
      {acts && <div className="acts">{o.aberta && acts.close && <button className="primary" disabled={acts.busy} onClick={acts.close}>Fechar OS</button>}<button disabled={acts.busy} onClick={acts.edit}>Corrigir</button><button className="danger" disabled={acts.busy} onClick={acts.remove}>Excluir</button></div>}
    </li>
  );
}

/** Histórico de ordens de serviço, só para consultar: um ano por vez, uma pasta por serviço. Com `desk`, é o Registro de OS: abrir, enviar, fechar e corrigir ficam só lá. */
export function OrdersPage({ data, user, orders, reload, costs = false, desk = false, season, field: first, services, onSee, onNote, onBack }: { data: Data; user: User; /** Só as da safra aberta. */ orders: Order[]; reload: () => Promise<void>; /** Já abre nos custos. */ costs?: boolean; /** Registro de OS, do Editor. */ desk?: boolean; season: string; field?: string; services: Services; /** Mostra no mapa o que foi pintado. */ onSee: (s: Service) => Promise<void>; onNote: (text: string) => void; onBack: () => void }) {
  const [field, setField] = useState(first);
  const [year, setYear] = useState<string>();
  const [open, setOpen] = useState<string>();
  const care = desk && canCare(user), adm = user.papel === 'ADM';
  const [tab, setTab] = useState<'list' | 'costs'>(costs ? 'costs' : 'list');
  const [form, setForm] = useState<{ edit?: Order } | null>(desk && !orders.some((o) => o.aberta) ? {} : null);
  const [removing, setRemoving] = useState<Order | null>(null);
  const { busy, error, act } = useAction(reload);
  const f = data.fields.find((x) => x.id === field), nameOf = (id: string) => { const x = data.fields.find((y) => y.id === id); return x ? `talhão ${x.number}` : 'talhão excluído'; };
  const all = field ? orders.filter((o) => o.campo === field) : orders, waiting = all.filter((o) => o.aberta), own = all.filter((o) => !o.aberta);
  const years = [...new Set(own.map((o) => o.data.slice(0, 4)))].sort().reverse(), y = year && years.includes(year) ? year : years[0];
  const list = own.filter((o) => o.data.slice(0, 4) === y), groups = byService(list), total = list.reduce((s, o) => s + hours(o), 0), most = Math.max(1, ...groups.map((g) => g.orders.length));
  const fields = data.fields.map((x) => ({ x, n: list.filter((o) => o.campo === x.id).length })).filter((r) => r.n).sort((a, b) => b.n - a.n || a.x.number.localeCompare(b.x.number, 'pt-BR', { numeric: true }));
  const line = (o: Order, mixed: boolean) => <OrderLine key={o.id} o={o} name={mixed ? nameOf(o.campo) : undefined} work={services.list.find((s) => s.ordem === o.id)} unsent={care && services.on && services.ready && o.aberta ? () => setForm({ edit: o }) : undefined} onSee={(s) => act(() => onSee(s))} acts={care ? { busy, edit: () => setForm({ edit: o }), remove: () => setRemoving(o), close: services.closeOrder && (() => services.closeOrder!(o)) } : undefined} />;
  const spent = adm ? sumCosts(list).total : 0;
  const back = () => { if (field && !first) { setField(undefined); setOpen(undefined); } else onBack(); };
  if (form) return <Editing data={data} user={user} field={field} edit={form.edit} season={season} orders={orders} services={services} onCancel={() => setForm(null)} onSaved={async (text) => { onNote(text); await Promise.all([reload(), services.load()]); setForm(null); }} />;
  const ask = removing && <Confirm title={`Excluir a OS ${removing.numero}?`} text="Ela sai do histórico do talhão, e o que tinha descontado volta para o estoque. Não dá para desfazer. A exclusão fica sinalizada na auditoria, com o seu nome." ok="Excluir OS" onYes={() => act(async () => check((await cloud!.rpc('ordem_excluir', { p_id: removing.id })).error))} onClose={() => setRemoving(null)} />;
  if (desk) return (
    <Page icon="tool" title="Registro de OS" back="Mapa" onBack={onBack}>
      <div className="solo-title"><div><h2>{waiting.length ? (waiting.length === 1 ? '1 ordem em aberto' : `${waiting.length} ordens em aberto`) : 'Nenhuma ordem em aberto'}</h2><p className="solo-soft">{waiting.length ? 'Quando o serviço terminar, feche com a data e o horímetro finais.' : 'As fechadas ficam no Histórico de OS.'}</p></div><button className="primary" onClick={() => setForm({})}>Nova OS</button></div>
      {error && <p className="warn" role="alert">{error}</p>}
      {waiting.length > 0 && <ul className="os-list os-open">{waiting.map((o) => line(o, true))}</ul>}
      {own.length > 0 && <details className="os-fix"><summary>Corrigir ou excluir uma OS já fechada</summary><ul className="os-list">{[...own].sort((a, b) => b.data.localeCompare(a.data)).map((o) => line(o, true))}</ul></details>}
      {ask}
    </Page>
  );
  return (
    <Page icon="tool" title={canCare(user) ? 'Histórico de OS' : 'Ordens de serviço'} back={field && !first ? 'Voltar' : first ? 'Voltar' : 'Mapa'} onBack={back}>
      <div className="solo-title"><div><h2>{f ? `Talhão ${f.number}${f.name ? `, ${f.name}` : ''}` : 'Todos os talhões'}</h2><p className="solo-soft">{[season, f && formatHa(hectares(f.geometry)), y && `${times(list.length)} em ${y}`, total > 0 && `${span(total)} de serviço`, spent > 0 && `${money(spent)}`].filter(Boolean).join(', ')}</p></div></div>
      {adm && !field && <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>Ordens</button><button role="tab" aria-selected={tab === 'costs'} onClick={() => setTab('costs')}>Custos por talhão</button></div>}
      {error && <p className="warn" role="alert">{error}</p>}
      {adm && !field && tab === 'costs' ? <Costs data={data} orders={orders} onField={(id) => { setField(id); setOpen(undefined); }} /> : <>
      {years.length > 1 && <div className="chips solo-dates" role="group" aria-label="Ano">{years.map((v) => <button key={v} aria-pressed={v === y} onClick={() => { setYear(v); setOpen(undefined); }}>{v}</button>)}</div>}
      {waiting.length > 0 && (canCare(user) ? <p className="solo-soft">{waiting.length === 1 ? '1 ordem em aberto está' : `${waiting.length} ordens em aberto estão`} no Registro de OS. {waiting.length === 1 ? 'Ela entra' : 'Elas entram'} aqui depois de fechar.</p> : <section className="os-open"><h3>{waiting.length === 1 ? '1 ordem em aberto' : `${waiting.length} ordens em aberto`}</h3><ul className="os-list">{waiting.map((o) => line(o, !field))}</ul></section>)}
      {!list.length ? <p className="solo-soft">Nenhuma ordem {waiting.length ? 'fechada' : 'de serviço'} nesta safra.</p> : <>
        <section><h3>Por serviço</h3>
          <ul className="os-groups">{groups.map((g) => (
            <li key={g.tipo} className={open === g.tipo ? 'open' : ''}>
              <button aria-expanded={open === g.tipo} onClick={() => setOpen(open === g.tipo ? undefined : g.tipo)}><Icon name="file" /><b>{g.tipo}</b><span>{g.orders.length} {g.orders.length === 1 ? 'vez' : 'vezes'}{g.hours > 0 && `, ${span(g.hours)}`}</span><i aria-hidden="true"><u style={{ width: `${(g.orders.length / most) * 100}%` }} /></i></button>
              {open === g.tipo && <ul className="os-list">{g.orders.map((o) => line(o, !field))}</ul>}
            </li>))}</ul></section>
        {!field && fields.length > 0 && <section><h3>Por talhão</h3><div className="folders os-fields">{fields.map(({ x, n }) => <button key={x.id} className="folder" onClick={() => { setField(x.id); setOpen(undefined); }}><b>Talhão {x.number}</b><span>{times(n)}</span></button>)}</div></section>}
      </>}
      {!field && data.fields.length > 0 && <label className="solo-other">Abrir um talhão<FieldSelect data={data} value="" label="Abrir um talhão" onChange={(id) => { setField(id); setOpen(undefined); }} /></label>}
      </>}
    </Page>
  );
}

/** Tela de lançar ou corrigir, com os cadastros carregados na hora. */
function Editing({ data, user, season, field, edit, orders, services, onSaved, onCancel }: { data: Data; user: User; season: string; field?: string; edit?: Order; orders: Order[]; services: Services; onSaved: (text: string) => Promise<void>; onCancel: () => void }) {
  const { setup, failed, load } = useSetup(user);
  /** Cadastro aberto por cima: o que já foi digitado na ordem continua lá. */
  const [aside, setAside] = useState<'cadastros' | 'estoque' | null>(null);
  const back = () => { setAside(null); load(); };
  const here = useMemo(() => ({ ...data, fields: data.fields.filter((f) => f.id === edit?.campo || isHere(data, f.id, data.seasonId)) }), [data, edit]);
  return (
    <Page icon="tool" title={edit ? `Corrigir a OS ${edit.numero}` : 'Registro de OS'} back="Voltar" onBack={onCancel}>
      <p className="solo-soft">Fica na {/^safr/i.test(season) ? season : `safra ${season}`}.</p>
      {failed && !setup ? <p className="warn">Não consegui carregar os cadastros. Verifique a internet.</p> : !setup ? <p className="solo-soft">Carregando.</p> : <OrderForm data={here} setup={setup} field={field} edit={edit} painting={services.on} linked={services.list.find((s) => s.ordem !== null && s.ordem === edit?.id)} onSaved={onSaved} onCancel={onCancel} onRegister={() => setAside('cadastros')} onStock={() => setAside('estoque')} />}
      {aside === 'cadastros' && <Registers user={user} back="Voltar à ordem" onBack={back} />}
      {aside === 'estoque' && <Stock user={user} orders={new Map(orders.map((o) => [o.id, o.numero]))} back="Voltar à ordem" onBack={back} />}
    </Page>
  );
}
