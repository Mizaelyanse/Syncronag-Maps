import { useMemo, useState } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import { LayerView, Notice, Pies, ToDo, Verdict } from '../solo/SoilView';
import { br, latest, num, type SoilRow } from '../solo/store';
import type { Data } from '../types';
import type { User } from '../session';
import { isHere, seasonOf } from '../presence';
import { Costs } from './Costs';
import { OrderForm } from './OrderForm';
import { OrderTable } from './OrderTable';
import { Page } from './Page';
import { Registers } from './Registers';
import { Stock } from './Stock';
import { inPeriod, check, days, hours, money, span, sumCosts, useSetup, type Order } from './store';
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

/** Uma ordem fechada, só para ler. */
function OrderLine({ o, work, onSee }: { o: Order; /** Pintura feita nesta ordem. */ work?: Service; onSee: (s: Service) => void }) {
  const c = o.ordens_custos, cost = c && sumCosts([o]), diesel = o.diesel_gasto ?? o.abastecido;
  return (
    <li>
      <div>
        <b>{o.tipo}</b>
        <span>OS {o.numero}, {br(o.data)}{o.horas != null ? `${o.data_final && o.data_final !== o.data ? ` até ${br(o.data_final)}` : ''}, ${span(o.horas)} em ${days(o.data, o.data_final ?? o.data)}` : `, das ${o.inicio.slice(0, 5)} às ${o.fim.slice(0, 5)} (${span(hours(o))})`}</span>
        <p>{[o.funcionario_nome, o.maquina_nome, o.implemento_nome].filter(Boolean).join(', ')}</p>
        {(o.hor_inicial !== null || diesel !== null) && <p>{[o.hor_inicial !== null && `Horímetro ${num(o.hor_inicial, 1)} a ${num(o.hor_final!, 1)} (${num(o.hor_final! - o.hor_inicial, 1)} h)`, diesel !== null && `diesel ${num(diesel, 1)} L`, o.abastecido && `abastecido ${num(o.abastecido, 1)} L`].filter(Boolean).join(', ')}</p>}
        {o.ordens_produtos.length > 0 && <p>{o.ordens_produtos.map((p) => `${p.nome}: ${num(p.quantidade)} ${p.unidade}${o.area ? ` (${num(p.quantidade / o.area)} por ha)` : ''}`).join(', ')}</p>}
        {o.observacao && <p>{o.observacao}</p>}
        {work?.recado && <p>Recado: {work.recado}</p>}
        {work && work.status !== 'programado' && <p className="os-work"><KindArt kind={work.tipo} color={kindOf(work.tipo).color} /><span>{covers(work) ? `Pintura ${work.feito ? pct(work.feito) : 'menos de 1%'} feita, ${daysOf(work)}` : `Executado em ${daysOf(work)}`}</span><button onClick={() => onSee(work)}>Ver no mapa</button></p>}
        {cost && <p className="os-cost">{money(cost.total)}{(c!.mao_obra === null || c!.diesel === null) && ', falta valor para completar'}</p>}
      </div>
    </li>
  );
}

/** Pastinha azul, como as do computador. */
const BlueFolder = () => <svg className="blue-folder" viewBox="0 0 48 40" aria-hidden="true"><path d="M2 7a4 4 0 0 1 4-4h11l5 5h20a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#1f6fc4" /><path d="M2 15a3 3 0 0 1 3-3h38a3 3 0 0 1 3 3v18a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#55a9f5" /></svg>;

/** Histórico das ordens já fechadas: uma pasta por talhão, com busca por data. Só consulta. */
export function OrdersPage({ data, user, orders, every, reload, costs = false, field: first, services, onSee, onBack }: { data: Data; user: User; /** Só as da safra aberta, para os custos. */ orders: Order[]; /** De todas as safras. */ every: Order[]; reload: () => Promise<void>; /** Já abre nos custos. */ costs?: boolean; field?: string; services: Services; /** Mostra no mapa o que foi pintado. */ onSee: (s: Service) => Promise<void>; onBack: () => void }) {
  const [field, setField] = useState(first), [from, setFrom] = useState(''), [to, setTo] = useState(''), [kind, setKind] = useState('');
  const adm = user.papel === 'ADM', [tab, setTab] = useState<'list' | 'costs'>(costs ? 'costs' : 'list'), { error, act } = useAction(reload);
  const closed = every.filter((o) => !o.aberta), open = every.filter((o) => o.aberta), workOf = (o: Order) => services.list.find((s) => s.ordem === o.id), f = data.fields.find((x) => x.id === field), known = new Set(data.fields.map((x) => x.id));
  const nameOf = (id: string) => data.fields.find((x) => x.id === id)?.number ?? 'Excluído';
  const pick = (id?: string) => { setField(id); setFrom(''); setTo(''); setKind(''); };
  if (field) {
    const own = closed.filter((o) => (field === GONE ? !known.has(o.campo) : o.campo === field)), kinds = [...new Set(own.map((o) => o.tipo))].sort((a, b) => a.localeCompare(b, 'pt-BR')), list = inPeriod(own, from, to).filter((o) => !kind || o.tipo === kind), total = list.reduce((s, o) => s + hours(o), 0), spent = adm ? sumCosts(list).total : 0, waiting = open.filter((o) => o.campo === field).length;
    return (
      <Page icon="file" title="Histórico de OS" back={first ? 'Voltar' : 'Pastas'} onBack={() => (first ? onBack() : pick())}>
        <h2>{f ? `Talhão ${f.number}${f.name ? `, ${f.name}` : ''}` : 'Talhões excluídos'}</h2>
        <p className="solo-soft">{[f && formatHa(hectares(f.geometry)), times(list.length), total > 0 && `${span(total)} de serviço`, spent > 0 && money(spent)].filter(Boolean).join(', ')}</p>
        {waiting > 0 && <p className="solo-soft">{waiting === 1 ? 'Mais 1 em aberto. Ela entra' : `Mais ${waiting} em aberto. Elas entram`} aqui depois de fechar.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        {own.length > 0 && <div className="os-when"><label>De<input id="os-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label><label>Até<input id="os-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>{kinds.length > 1 && <label>Serviço<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Todos</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>}{(from || to || kind) && <button onClick={() => pick(field)}>Limpar</button>}</div>}
        {!list.length ? <p className="empty">{own.length ? 'Nenhuma ordem neste período.' : 'Nenhuma ordem fechada neste talhão.'}</p> : data.seasons.map((s) => ({ s, rows: list.filter((o) => seasonOf(data, o) === s.id) })).filter((g) => g.rows.length).sort((a, b) => b.rows[0].data.localeCompare(a.rows[0].data)).map(({ s, rows }) => <section key={s.id}><h3>{/^safr/i.test(s.name) ? s.name : `Safra ${s.name}`}</h3><ul className="os-list">{rows.map((o) => <OrderLine key={o.id} o={o} work={workOf(o)} onSee={(x) => act(() => onSee(x))} />)}</ul></section>)}
      </Page>
    );
  }
  const farms = data.farms.map((farm) => ({ farm, list: data.fields.filter((x) => x.farmId === farm.id).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true })) })).filter((g) => g.list.length), lost = closed.filter((o) => !known.has(o.campo)).length, count = (id: string) => closed.filter((o) => o.campo === id).length;
  const folder = (id: string, name: string, n: number) => <button key={id} disabled={!n} onClick={() => pick(id)}><BlueFolder /><b>{name}</b><small>{n ? times(n) : 'Vazia'}</small></button>;
  return (
    <Page icon="file" title={adm ? 'Ordens de serviço' : 'Histórico de OS'} back="Mapa" onBack={onBack}>
      {adm && <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>Ordens</button><button role="tab" aria-selected={tab === 'costs'} onClick={() => setTab('costs')}>Custos por talhão</button></div>}
      {adm && tab === 'costs' ? <Costs data={data} orders={orders} onField={pick} /> : <>
        {adm && open.length > 0 && <section><h2>{open.length === 1 ? '1 ordem em aberto' : `${open.length} ordens em aberto`}</h2><OrderTable list={open} workOf={workOf} nameOf={nameOf} /></section>}
        <h2>{adm ? 'Histórico por talhão' : 'Uma pasta por talhão'}</h2><p className="solo-soft">Só as ordens já fechadas. Abra a pasta para ver tudo e procurar por data.</p>
        {farms.map(({ farm, list }) => <section key={farm.id}>{farms.length > 1 && <h3>{farm.name}</h3>}<div className="blue-folders">{list.map((x) => folder(x.id, x.number, count(x.id)))}</div></section>)}
        {lost > 0 && <section><div className="blue-folders">{folder(GONE, 'Talhões excluídos', lost)}</div></section>}
        {!farms.length && !lost && <p className="empty">Nenhum talhão desenhado ainda.</p>}
      </>}
    </Page>
  );
}
const GONE = 'excluidos';

/** Registro de OS, do Editor: abrir, enviar, acompanhar na tabela e fechar. Fechou, sai daqui e vai para o Histórico. */
export function RegisterPage({ data, user, every, reload, season, services, onNote, onBack }: { data: Data; user: User; every: Order[]; reload: () => Promise<void>; season: string; services: Services; onNote: (text: string) => void; onBack: () => void }) {
  const open = every.filter((o) => o.aberta), [form, setForm] = useState<{ edit?: Order } | null>(open.length ? null : {}), [sent, setSent] = useState<{ numero: string; to: string } | null>(null), [removing, setRemoving] = useState<Order | null>(null), [fixing, setFixing] = useState<string | null>(null), { busy, error, act } = useAction(reload);
  const nameOf = (id: string) => data.fields.find((x) => x.id === id)?.number ?? 'Excluído', old = every.find((o) => !o.aberta && o.numero === fixing?.trim());
  if (form) return <Editing data={data} user={user} edit={form.edit} season={season} orders={every} services={services} onCancel={() => setForm(null)} onSaved={async (text, to) => { await Promise.all([reload(), services.load()]); setSent(to ?? null); if (!to) onNote(text); setFixing(null); setForm(null); }} />;
  return (
    <Page icon="tool" title="Registro de OS" back="Mapa" onBack={onBack}>
      {sent && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>Ordem enviada para {sent.to} e registrada</b><p>A OS {sent.numero} fica na tabela até você fechar. Depois ela vai para o Histórico.</p></div><button onClick={() => setSent(null)}>Entendi</button></div>}
      <div className="solo-title"><div><h2>{open.length ? (open.length === 1 ? '1 ordem para fechar' : `${open.length} ordens para fechar`) : 'Nenhuma ordem em aberto'}</h2>{open.length ? <p className="solo-soft sort-tip">Toque no título de uma coluna para ordenar.</p> : <p className="solo-soft">As fechadas estão no Histórico de OS.</p>}</div><button className="primary" onClick={() => { setSent(null); setForm({}); }}>Nova OS</button></div>
      {error && <p className="warn" role="alert">{error}</p>}
      {open.length > 0 && <OrderTable list={open} workOf={(o) => services.list.find((s) => s.ordem === o.id)} nameOf={nameOf} fresh={sent?.numero} acts={{ busy, close: services.closeOrder, edit: (o) => setForm({ edit: o }), remove: setRemoving, send: services.on && services.ready ? (o) => setForm({ edit: o }) : undefined }} />}
      {every.some((o) => !o.aberta) && (fixing === null ? <button className="os-link os-fix" onClick={() => setFixing('')}>Fechou uma OS errada? Corrigir pelo número</button> : <div className="os-when os-fix"><label>Número da OS fechada<input id="os-fix" inputMode="numeric" maxLength={12} autoFocus value={fixing} onChange={(e) => setFixing(e.target.value)} /></label>{old ? <><p>{old.tipo}, talhão {nameOf(old.campo)}, {br(old.data)}, {old.funcionario_nome}</p><button disabled={busy} onClick={() => setForm({ edit: old })}>Corrigir</button><button className="danger" disabled={busy} onClick={() => setRemoving(old)}>Excluir</button></> : fixing.trim().length > 5 && <p>Não encontrei uma OS fechada com este número.</p>}<button onClick={() => setFixing(null)}>Cancelar</button></div>)}
      {removing && <Confirm title={`Excluir a OS ${removing.numero}?`} text={`${removing.aberta ? 'Ela sai da tabela' : 'Ela sai do histórico do talhão'}, e o que tinha descontado volta para o estoque. Não dá para desfazer. A exclusão fica sinalizada na auditoria, com o seu nome.`} ok="Excluir OS" onYes={() => act(async () => check((await cloud!.rpc('ordem_excluir', { p_id: removing.id })).error))} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

/** Tela de lançar ou corrigir, com os cadastros carregados na hora. */
function Editing({ data, user, season, edit, orders, services, onSaved, onCancel }: { data: Data; user: User; season: string; edit?: Order; orders: Order[]; services: Services; onSaved: (text: string, sent?: { numero: string; to: string }) => Promise<void>; onCancel: () => void }) {
  const { setup, failed, load } = useSetup(user);
  /** Cadastro aberto por cima: o que já foi digitado na ordem continua lá. */
  const [aside, setAside] = useState<'cadastros' | 'estoque' | null>(null);
  const back = () => { setAside(null); load(); };
  const here = useMemo(() => ({ ...data, fields: data.fields.filter((f) => f.id === edit?.campo || isHere(data, f.id, data.seasonId)) }), [data, edit]);
  return (
    <Page icon="tool" title={edit ? `Corrigir a OS ${edit.numero}` : 'Registro de OS'} back="Voltar" onBack={onCancel}>
      <p className="solo-soft">Fica na {/^safr/i.test(season) ? season : `safra ${season}`}.</p>
      {failed && !setup ? <p className="warn">Não consegui carregar os cadastros. Verifique a internet.</p> : !setup ? <p className="solo-soft">Carregando.</p> : <OrderForm data={here} setup={setup} edit={edit} painting={services.on} linked={services.list.find((s) => s.ordem !== null && s.ordem === edit?.id)} onSaved={onSaved} onCancel={onCancel} onRegister={() => setAside('cadastros')} onStock={() => setAside('estoque')} />}
      {aside === 'cadastros' && <Registers user={user} back="Voltar à ordem" onBack={back} />}
      {aside === 'estoque' && <Stock user={user} orders={new Map(orders.map((o) => [o.id, o.numero]))} back="Voltar à ordem" onBack={back} />}
    </Page>
  );
}
