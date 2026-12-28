import { useMemo, useState } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import { LayerView, Notice, Pies, ToDo, Verdict } from '../solo/SoilView';
import { br, latest, type SoilRow } from '../solo/store';
import type { Data } from '../types';
import type { User } from '../session';
import { isHere, seasonOf } from '../presence';
import { FleetCosts } from '../painel/FleetCosts';
import { hasPlugin } from '../pluginCatalog';
import { Costs } from './Costs';
import { OrderView } from './OrderView';
import { ReportDialog } from './ReportDialog';
import { OrderForm, type Kept } from './OrderForm';
import { OrderTable, PastTable, type PastActs } from './OrderTable';
import { Schedule } from './Schedule';
import { tellOperators } from '../servico/alerts';
import { Page } from './Page';
import { BlueFolder } from './PlacePick';
import { Registers } from './Registers';
import { Stock } from './Stock';
import { canCare, monday, firsts, inPeriod, isDraft, folderOf, placeFolders, teamOf, type Folder, today, check, hours, money, span, sumCosts, useSetup, type Order } from './store';
import { type Service, type Services } from '../servico/store';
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
      {work && <button className="folder" onClick={onWork} disabled={!work.n}><Icon name="eye" /><b>Serviços</b><span>{work.n ? `${work.n} ${work.n === 1 ? 'serviço' : 'serviços'}` : 'Nenhum'}</span>{work.n > 0 && <small>Último em {work.last}</small>}</button>}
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


/** Número do talhão, ou o lugar escrito na ordem. */
const placeIn = (data: Data) => (o: Order) => o.local ?? data.fields.find((x) => x.id === o.campo)?.number ?? 'Excluído';

/** O Escritório diz por quê, e o administrador decide. */
function AskRemoval({ order: o, place, onDone, onClose }: { order: Order; place: string; onDone: () => Promise<void>; onClose: () => void }) {
  const [why, setWhy] = useState(''), [tried, setTried] = useState(false), { busy, error, act } = useAction(onDone);
  return (
    <Modal title={`Apagar a OS ${o.numero}?`} onClose={busy ? undefined : onClose}>
      <form className="tank-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (why.trim()) act(async () => { check((await cloud!.rpc('ordem_pedir_exclusao', { p_id: o.id, p_motivo: why.trim() })).error); onClose(); }); }}>
        <p>{o.tipo}, {place}, {br(o.data)}. Quem apaga é o administrador: ele recebe o seu pedido e autoriza ou recusa. Até lá, a ordem continua aqui.</p>
        <label>Por que apagar<textarea id="why" rows={2} maxLength={200} value={why} placeholder="Lancei no talhão errado" onChange={(e) => setWhy(e.target.value)} /></label>
        {tried && !why.trim() && <p className="warn" role="alert">Escreva o motivo, para o administrador decidir.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="danger" disabled={busy}>{busy ? 'Enviando' : 'Enviar pedido ao administrador'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Histórico das ordens já fechadas: uma pasta por talhão, com busca por data. Só consulta. */
export function OrdersPage({ data, user, orders, every, reload, costs = false, field: first, services, onSee, onNote, onBack }: { data: Data; user: User; onNote: (text: string) => void; /** Só as da safra aberta, para os custos. */ orders: Order[]; /** De todas as safras. */ every: Order[]; reload: () => Promise<void>; /** Já abre nos custos. */ costs?: boolean; field?: string; services: Services; /** Mostra no mapa o que foi pintado. */ onSee: (s: Service) => Promise<void>; onBack: () => void }) {
  const [field, setField] = useState(first), [from, setFrom] = useState(''), [to, setTo] = useState(''), [kind, setKind] = useState('');
  const adm = user.papel === 'ADM', [tab, setTab] = useState<'list' | 'costs' | 'fleet'>(costs ? 'costs' : 'list'), { busy, error, act } = useAction(reload), [asking, setAsking] = useState<Order | null>(null), [ok, setOk] = useState<Order | null>(null);
  const closed = every.filter((o) => !o.aberta), open = every.filter((o) => o.aberta), workOf = (o: Order) => services.list.find((s) => s.ordem === o.id), f = data.fields.find((x) => x.id === field), known = new Set(data.fields.map((x) => x.id)), places = placeFolders(every);
  const nameOf = placeIn(data), full = (o: Order) => (o.local ? o.local : `talhão ${nameOf(o)}`), asked = adm ? closed.filter((o) => o.exclusao && !o.exclusao.recusou) : [], seasonName = (o: Order) => { const n = data.seasons.find((s) => s.id === seasonOf(data, o))!.name; return /^safr/i.test(n) ? n.toLowerCase() : `safra ${n}`; };
  const answer = (o: Order, yes: boolean) => act(async () => { check((await cloud!.rpc('ordem_decidir_exclusao', { p_id: o.id, p_sim: yes })).error); onNote(yes ? `A OS ${o.numero} foi apagada.` : `Exclusão da OS ${o.numero} recusada. Ela continua no histórico.`); });
  const [seen, setSeen] = useState<Order | null>(null);
  const acts: PastActs = { busy, open: setSeen, see: (s) => act(() => onSee(s)), ...(adm ? { decide: (o, yes) => (yes ? setOk(o) : answer(o, false)) } : canCare(user) ? { ask: setAsking, drop: (o) => act(async () => check((await cloud!.rpc('ordem_pedir_exclusao', { p_id: o.id, p_motivo: '' })).error)) } : {}) };
  const [reporting, setReporting] = useState(false), report = closed.length > 0 && <button className="primary" onClick={() => setReporting(true)}><Icon name="down" />Exportar relatório</button>;
  const windows = <>
    {seen && <OrderView order={seen} work={workOf(seen)} place={full(seen)} crops={data.crops} costs={adm} onSee={(s) => { setSeen(null); acts.see(s); }} onClose={() => setSeen(null)} />}
    {reporting && <ReportDialog data={data} user={user} orders={closed} start={{ place: field && field !== GONE ? field : undefined, from, to, kind }} onClose={() => setReporting(false)} />}
    {asking && <AskRemoval order={asking} place={full(asking)} onDone={async () => { await reload(); onNote('Pedido enviado ao administrador.'); }} onClose={() => setAsking(null)} />}
    {ok && <Confirm title={`Apagar a OS ${ok.numero}?`} text={`${ok.tipo}, ${full(ok)}, ${br(ok.data)}. ${ok.exclusao?.nome} pediu: ${ok.exclusao?.motivo}. Ela sai do histórico, o que descontou volta para o estoque, e não dá para desfazer. O registro fica na auditoria.`} ok="Autorizar e apagar" onYes={() => answer(ok, true)} onClose={() => setOk(null)} />}
  </>;
  const pick = (id?: string) => { setField(id); setFrom(''); setTo(''); setKind(''); };
  if (field) {
    const own = closed.filter((o) => (field === GONE ? !known.has(o.campo) && !o.local : folderOf(o) === field)), kinds = [...new Set(own.map((o) => o.tipo))].sort((a, b) => a.localeCompare(b, 'pt-BR')), list = inPeriod(own, from, to).filter((o) => !kind || o.tipo === kind), total = list.reduce((s, o) => s + hours(o), 0), spent = adm ? sumCosts(list).total : 0, waiting = open.filter((o) => folderOf(o) === field).length;
    return (
      <Page icon="file" title="Histórico de OS" back={first ? 'Voltar' : 'Pastas'} onBack={() => (first ? onBack() : pick())}>
        <div className="solo-title"><div><h2>{f ? `Talhão ${f.number}${f.name ? `, ${f.name}` : ''}` : places.find((x) => x.id === field)?.name ?? (field === GONE ? 'Talhões excluídos' : 'Pasta vazia')}</h2><p className="solo-soft">{[f && formatHa(hectares(f.geometry)), times(list.length), total > 0 && `${span(total)} de serviço`, spent > 0 && money(spent)].filter(Boolean).join(', ')}</p></div>{report}</div>
        {waiting > 0 && <p className="solo-soft">{waiting === 1 ? 'Mais 1 em aberto. Ela entra' : `Mais ${waiting} em aberto. Elas entram`} aqui depois de fechar.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        {own.length > 0 && <div className="os-when"><label>De<input id="os-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label><label>Até<input id="os-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>{kinds.length > 1 && <label>Serviço<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Todos</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>}{(from || to || kind) && <button onClick={() => pick(field)}>Limpar</button>}</div>}
        {!list.length ? <p className="empty">{own.length ? 'Nenhuma ordem neste período.' : 'Nenhuma ordem fechada aqui.'}</p> : <PastTable list={list} workOf={workOf} costs={adm} seasonName={seasonName} acts={acts} />}
        {windows}
      </Page>
    );
  }
  const farms = data.farms.map((farm) => ({ farm, list: data.fields.filter((x) => x.farmId === farm.id).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true })) })).filter((g) => g.list.length), lost = closed.filter((o) => !known.has(o.campo) && !o.local).length, count = (id: string) => closed.filter((o) => o.campo === id).length;
  const folder = (id: string, name: string, n: number) => <button key={id} disabled={!n} onClick={() => pick(id)}><BlueFolder /><b>{name}</b><small>{n ? times(n) : 'Vazia'}</small></button>;
  return (
    <Page icon="file" title={adm ? 'Ordens de serviço' : 'Histórico de OS'} back="Mapa" onBack={onBack}>
      {adm && <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>Ordens</button><button role="tab" aria-selected={tab === 'costs'} onClick={() => setTab('costs')}>Custos por talhão</button>{hasPlugin(user, 'toneis') && <button role="tab" aria-selected={tab === 'fleet'} onClick={() => setTab('fleet')}>Diesel por frota</button>}</div>}
      {adm && tab === 'costs' ? <Costs data={data} orders={orders} onField={pick} /> : adm && tab === 'fleet' ? <FleetCosts /> : <>
        {error && <p className="warn" role="alert">{error}</p>}
        {asked.length > 0 && <section className="os-asked"><h2>{asked.length === 1 ? '1 exclusão para autorizar' : `${asked.length} exclusões para autorizar`}</h2><ul>{asked.map((o) => <li key={o.id}><p><b>OS {o.numero}, {o.tipo}, {full(o)}</b>{br(o.data)}, {teamOf(o).join(', ')}, {span(hours(o))}</p><p>{o.exclusao!.nome} pediu: {o.exclusao!.motivo}</p><div className="row"><button className="danger" disabled={busy} onClick={() => setOk(o)}>Autorizar</button><button disabled={busy} onClick={() => answer(o, false)}>Recusar</button></div></li>)}</ul></section>}
        {adm && open.length > 0 && <section><h2>{open.length === 1 ? '1 ordem em aberto' : `${open.length} ordens em aberto`}</h2><OrderTable list={open} workOf={workOf} nameOf={nameOf} /></section>}
        <div className="solo-title os-past-head"><div><h2>{adm ? 'Histórico por talhão e lugar' : 'Ordens fechadas'}</h2><p className="solo-soft">Por talhão ou lugar.</p></div>{report}</div>
        {farms.map(({ farm, list }) => <section key={farm.id}>{farms.length > 1 && <h3>{farm.name}</h3>}<div className="blue-folders">{list.map((x) => folder(x.id, x.number, count(x.id)))}</div></section>)}
        {places.length > 0 && <section><h3>Outros lugares</h3><div className="blue-folders">{places.map((x) => <button key={x.id} onClick={() => pick(x.id)}><BlueFolder /><b>{x.name}</b><small>{[x.n > 0 && times(x.n), x.open > 0 && `${x.open} em aberto`].filter(Boolean).join(', ')}</small></button>)}</div></section>}
        {lost > 0 && <section><div className="blue-folders">{folder(GONE, 'Talhões excluídos', lost)}</div></section>}
        {!farms.length && !lost && !places.length && <p className="empty">Nenhum talhão desenhado ainda.</p>}
      </>}
      {windows}
    </Page>
  );
}
const GONE = 'excluidos';

/** O Escritório conferiu e ainda falta alguma coisa: volta para o cronograma de quem fez. */
function GiveBack({ order: o, onSend, onClose }: { order: Order; onSend: (why: string) => Promise<void>; onClose: () => void }) {
  const [why, setWhy] = useState(''), { busy, error, act } = useAction(async () => {});
  return (
    <Modal title={`Devolver para ${firsts(teamOf(o))}?`} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={(e) => { e.preventDefault(); act(async () => { await onSend(why.trim()); onClose(); }); }}>
        <p>{o.tipo}, {o.local ?? 'OS'} {o.local ? '' : o.numero}. O serviço volta para o cronograma, e a ordem continua aberta.</p>
        <label>O que falta (opcional)<textarea id="back-why" rows={2} maxLength={200} value={why} placeholder="Falta pregar a última tábua" onChange={(e) => setWhy(e.target.value)} /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Devolvendo' : 'Devolver'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Registro de OS, do Escritório: abrir, enviar, acompanhar na tabela e fechar. Fechou, sai daqui e vai para o Histórico. */
export function RegisterPage({ data, user, every, reload, season, services, spots, onNote, onHistory, onBack }: { data: Data; user: User; every: Order[]; reload: () => Promise<void>; season: string; services: Services; /** Silos e tonéis, para sugerir onde é o serviço. */ spots: string[]; onNote: (text: string) => void; /** No celular, o histórico fica ao lado. */ onHistory?: () => void; onBack: () => void }) {
  const open = every.filter((o) => o.aberta), [form, setForm] = useState<{ edit?: Order; day?: string } | null>(null), [sent, setSent] = useState<{ title: string; text: string; numero?: string } | null>(null), [removing, setRemoving] = useState<Order | null>(null), [fixing, setFixing] = useState<string | null>(null), { busy, error, act } = useAction(reload);
  const [tab, setTab] = useState<'table' | 'week'>('table'), [from, setFrom] = useState(() => monday(today())), workOf = (o: Order) => services.list.find((s) => s.ordem === o.id), drafts = open.filter((o) => isDraft(o) && !workOf(o));
  const nameOf = placeIn(data), old = every.find((o) => !o.aberta && o.numero === fixing?.trim());
  const saved = async (text: string, k?: Kept) => {
    await Promise.all([reload(), services.load()]);
    setSent(k?.sent ? { title: `Ordem enviada para ${k.to} e registrada`, text: `A OS ${k.numero} fica na tabela até você fechar. Depois ela vai para ${k.folder ? `a pasta ${k.folder.name}, no Histórico` : 'o Histórico'}.${k.folder?.fresh ? ' A pasta foi criada agora.' : ''}`, numero: k.numero } : null);
    if (!k?.sent) onNote(k ? `OS ${k.numero} guardada para ${br(k.dia)}. Falta enviar.${k.folder?.fresh ? ` A pasta ${k.folder.name} foi criada no Histórico.` : ''}` : text);
    if (k && !k.sent) { setTab('week'); setFrom(monday(k.dia)); }
    setFixing(null); setForm(null);
  };
  const send = (list: Order[]) => act(async () => {
    const { data: ids, error: e } = await cloud!.rpc('ordens_enviar', { p_ids: list.map((o) => o.id) });
    check(e);
    tellOperators(ids as string[]);
    await services.load();
    const to = firsts([...new Set(list.flatMap(teamOf))]);
    setSent(list.length === 1 ? { title: `Ordem enviada para ${to} e registrada`, text: `A OS ${list[0].numero} fica na tabela até você fechar.`, numero: list[0].numero } : { title: `Cronograma enviado para ${to}`, text: `${list.length} ordens já estão no celular, separadas por dia e por prioridade.` });
  });
  /** Os braçais que os operadores disseram que acabaram. */
  const ready = open.map((o) => ({ o, s: workOf(o) })).filter((x): x is { o: Order; s: Service } => !!x.s?.bracal && x.s.feito >= 100), [back, setBack] = useState<{ o: Order; s: Service } | null>(null);
  if (form) return <Editing data={data} user={user} edit={form.edit} day={form.day} spots={spots} folders={placeFolders(every)} season={season} orders={every} services={services} onCancel={() => setForm(null)} onSaved={saved} />;
  return (
    <Page icon="tool" title="Registro de OS" back="Mapa" onBack={onBack}>
      {sent && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>{sent.title}</b><p>{sent.text}</p></div><button onClick={() => setSent(null)}>Entendi</button></div>}
      <div className="solo-title">{services.on ? <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'table'} onClick={() => setTab('table')}>{onHistory ? 'Para fechar' : 'Ordens para fechar'}{open.length > 0 && ` (${open.length})`}</button><button role="tab" aria-selected={tab === 'week'} onClick={() => setTab('week')}>{onHistory ? 'Semana' : 'Cronograma da semana'}</button>{onHistory && <button role="tab" aria-selected={false} onClick={onHistory}>Histórico</button>}</div> : <h2>{open.length === 1 ? '1 ordem para fechar' : `${open.length} ordens para fechar`}</h2>}<button className="primary" onClick={() => { setSent(null); setForm({}); }}>Nova OS</button></div>
      {error && <p className="warn" role="alert">{error}</p>}
      {ready.length > 0 && <section className="os-asked ready"><h2>{ready.length === 1 ? '1 serviço para conferir' : `${ready.length} serviços para conferir`}</h2><ul>{ready.map(({ o, s }) => <li key={o.id}><p><b>{o.tipo}, {o.local ?? `talhão ${nameOf(o)}`}</b>OS {o.numero}, {teamOf(o).join(', ')}</p><p>{s.pediu ?? 'O operador'} pediu para finalizar{s.inicio_em && ` em ${new Date(s.inicio_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}.</p><div className="row">{services.closeOrder && <button className="primary" disabled={busy} onClick={() => services.closeOrder!(o)}>Conferir e fechar</button>}<button disabled={busy} onClick={() => setBack({ o, s })}>Devolver</button></div></li>)}</ul></section>}
      {services.on && tab === 'week' ? <Schedule orders={every} workOf={workOf} nameOf={nameOf} crops={data.crops} busy={busy} onDay={{ from, set: setFrom }} onAdd={(day) => { setSent(null); setForm({ day }); }} onOpen={(o) => setForm({ edit: o })} onSend={send} /> : <>
        {drafts.length > 0 && <div className="week-send"><p><b>{drafts.length === 1 ? '1 ordem guardada' : `${drafts.length} ordens guardadas`}, falta enviar</b><span>{firsts([...new Set(drafts.flatMap(teamOf))])}</span></p><button className="primary" disabled={busy} onClick={() => send(drafts)}>{busy ? 'Enviando' : 'Enviar tudo'}</button></div>}
        {open.length > 0 ? <OrderTable list={open} workOf={workOf} nameOf={nameOf} fresh={sent?.numero} acts={{ busy, close: services.closeOrder, edit: (o) => setForm({ edit: o }), remove: setRemoving, send: services.on && services.ready ? (o) => (isDraft(o) ? send([o]) : setForm({ edit: o })) : undefined }} /> : <p className="empty">Nenhuma ordem em aberto. Toque em Nova OS{services.on ? ', ou monte a semana no Cronograma' : ''}. As fechadas estão no Histórico de OS.</p>}
        {every.some((o) => !o.aberta) && (fixing === null ? <button className="os-link os-fix" onClick={() => setFixing('')}>Fechou uma OS errada? Corrigir pelo número</button> : <div className="os-when os-fix"><label>Número da OS fechada<input id="os-fix" inputMode="numeric" maxLength={12} autoFocus value={fixing} onChange={(e) => setFixing(e.target.value)} /></label>{old ? <><p>{old.tipo}, {old.local ?? `talhão ${nameOf(old)}`}, {br(old.data)}, {old.funcionario_nome}</p><button disabled={busy} onClick={() => setForm({ edit: old })}>Corrigir</button></> : fixing.trim().length > 5 && <p>Não encontrei uma OS fechada com este número.</p>}<button onClick={() => setFixing(null)}>Cancelar</button></div>)}
      </>}
      {back && <GiveBack order={back.o} onSend={async (why) => { check((await cloud!.rpc('servico_devolver', { p_id: back.s.id, p_motivo: why })).error); await services.load(); onNote('Serviço devolvido. Ele voltou para o cronograma do operador.'); }} onClose={() => setBack(null)} />}
      {removing && <Confirm title={`Excluir a OS ${removing.numero}?`} text="Ela sai da tabela e do celular do operador, e o que tinha descontado volta para o estoque. Não dá para desfazer. A exclusão fica sinalizada na auditoria, com o seu nome." ok="Excluir OS" onYes={() => act(async () => check((await cloud!.rpc('ordem_excluir', { p_id: removing.id })).error))} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

/** Tela de lançar ou corrigir, com os cadastros carregados na hora. */
function Editing({ data, user, season, edit, day, spots, folders, orders, services, onSaved, onCancel }: { data: Data; user: User; season: string; edit?: Order; day?: string; spots: string[]; folders: Folder[]; orders: Order[]; services: Services; onSaved: (text: string, kept?: Kept) => Promise<void>; onCancel: () => void }) {
  const { setup, failed, load } = useSetup(user);
  /** Cadastro aberto por cima: o que já foi digitado na ordem continua lá. */
  const [aside, setAside] = useState<'cadastros' | 'estoque' | null>(null);
  const back = () => { setAside(null); load(); };
  const here = useMemo(() => ({ ...data, fields: data.fields.filter((f) => f.id === edit?.campo || isHere(data, f.id, data.seasonId)) }), [data, edit]);
  return (
    <Page icon="tool" title={edit ? `Corrigir a OS ${edit.numero}` : 'Registro de OS'} back="Voltar" onBack={onCancel}>
      <p className="solo-soft">Fica na {/^safr/i.test(season) ? season : `safra ${season}`}.</p>
      {failed && !setup ? <p className="warn">Não consegui carregar os cadastros. Verifique a internet.</p> : !setup ? <p className="solo-soft">Carregando.</p> : <OrderForm data={here} setup={setup} day={day} spots={spots} folders={folders} edit={edit} painting={services.on} linked={services.list.find((s) => s.ordem !== null && s.ordem === edit?.id)} onSaved={onSaved} onCancel={onCancel} onRegister={() => setAside('cadastros')} onStock={() => setAside('estoque')} />}
      {aside === 'cadastros' && <Registers user={user} back="Voltar à ordem" onBack={back} />}
      {aside === 'estoque' && <Stock user={user} orders={new Map(orders.map((o) => [o.id, o.numero]))} back="Voltar à ordem" onBack={back} />}
    </Page>
  );
}
