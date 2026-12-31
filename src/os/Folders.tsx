import { useUnsaved } from '../unsaved';
import { tabStrip } from '../tabStrip';
import { Failed } from '../Failed';
import { useMemo, useState, useRef } from 'react';
import { Confirm, LeaveAsk, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import { LayerView, Notice, Pies, ToDo, Verdict } from '../solo/SoilView';
import { br, latest, type SoilRow } from '../solo/store';
import type { Data } from '../types';
import { seesCosts, type User } from '../session';
import { isHere } from '../presence';
import { FleetCosts } from '../painel/FleetCosts';
import { hasPlugin } from '../pluginCatalog';
import { Costs } from './Costs';
import { OrderView } from './OrderView';
import { ReportDialog } from './ReportDialog';
import { OrderForm, type Kept, type Seed } from './OrderForm';
import { OrderTable, useCompact, type Acts, type PastActs } from './OrderTable';
import { Calendar, type CalendarAt } from './Calendar';
import { JobCards, JobSheet } from './JobCards';
import { Accounts, ImportAccounts } from '../contas/Accounts';
import { useAccounts } from '../contas/store';
import { NoteCard } from '../anota/NotesPage';
import type { Notes } from '../anota/store';
import { isMobile } from '../native';
import { Schedule } from './Schedule';
import { tellOperators } from '../servico/alerts';
import { HandOver } from './HandOver';
import { MeetingView } from '../lista/Meeting';
import { RoutineForm, RoutineList } from '../lista/RoutineForm';
import { isLista, type Routine, type Routines } from '../lista/store';
import { PassDay } from './PassDay';
import { situationOf } from '../servico/situation';
import { Page } from './Page';
import { BlueFolder } from './PlacePick';
import { Registers } from './Registers';
import { Stock } from './Stock';
import { canCare, money, jobName, monday, firsts, isDraft, folderOf, placeFolders, teamOf, type Folder, today, check, hours, span, useSetup, type Order } from './store';
import { useOldWorks, type Service, type Services } from '../servico/store';
import { plain } from '../find';
import { FolderSheet, type Row } from '../pasta/FolderSheet';
import { plantingAt } from '../planting';
import './os.css';
import { farmDate } from '../zone';

const times = (n: number) => `${n} ${n === 1 ? 'ordem' : 'ordens'}`;

/** As pastas do talhão, como no computador: cada assunto no seu lugar, sem despejar tudo na ficha. */
export function FieldFolders({ soil, orders, work, notes, onSoil, onOrders, onWork, onNotes }: { /** Anotações do visitante. `write`: é ele mesmo. */ notes?: { n: number; write: boolean }; onNotes: () => void; /** Vazio esconde a pasta. */ soil?: SoilRow[]; orders?: Order[]; /** Quantos serviços do campo e quando foi o último. */ work?: { n: number; last: string }; onWork: () => void; onSoil: () => void; onOrders: () => void }) {
  const dates = soil ? [...new Set(soil.map((r) => r.data))].sort() : [];
  if (!soil && !orders && !work && !notes) return null;
  return (
    <section className="field-folders">
      {soil && <button className="folder" onClick={onSoil} disabled={!dates.length}><Icon name="soil" /><b>Análise de solo</b><span>{dates.length ? `${dates.length} ${dates.length === 1 ? 'análise' : 'análises'}` : 'Nenhuma'}</span>{dates.length > 0 && <small>Última em {br(dates.at(-1)!)}</small>}</button>}
      {orders && <button className="folder" onClick={onOrders}><Icon name="tool" /><b>Ordens de serviço</b><span>{orders.length ? times(orders.length) : 'Nenhuma'}</span>{orders.length > 0 && <small>Última em {br(orders[0].data)}</small>}</button>}
      {work && <button className="folder" onClick={onWork} disabled={!work.n}><Icon name="eye" /><b>Serviços</b><span>{work.n ? `${work.n} ${work.n === 1 ? 'serviço' : 'serviços'}` : 'Nenhum'}</span>{work.n > 0 && <small>Último em {work.last}</small>}</button>}
      {notes && <button className="folder" onClick={onNotes} disabled={!notes.n && !notes.write}><Icon name="note" /><b>Anotações</b><span>{notes.n ? `${notes.n} ${notes.n === 1 ? 'anotação' : 'anotações'}` : notes.write ? 'Escrever' : 'Nenhuma'}</span></button>}
    </section>
  );
}

/** Pasta de análises para quem só consulta. A chefia tem a página completa. */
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

/** O Escritório diz por quê, e a chefia decide. */
function AskRemoval({ order: o, place, onDone, onClose }: { order: Order; place: string; onDone: () => Promise<void>; onClose: () => void }) {
  const [why, setWhy] = useState(''), [tried, setTried] = useState(false), { busy, error, act } = useAction(onDone);
  return (
    <Modal title={`Apagar a OS ${o.numero}?`} onClose={busy ? undefined : onClose}>
      <form className="tank-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (why.trim()) act(async () => { check((await cloud!.rpc('ordem_pedir_exclusao', { p_id: o.id, p_motivo: why.trim() })).error); onClose(); }); }}>
        <p>{o.tipo}, {place}, {br(o.data)}. Quem apaga é a Diretoria ou Coordenadoria: recebe o seu pedido e autoriza ou recusa. Até lá, a ordem continua aqui.</p>
        <label>Por que apagar<textarea id="why" rows={2} maxLength={200} value={why} placeholder="Lancei no talhão errado" onChange={(e) => setWhy(e.target.value)} /></label>
        {tried && !why.trim() && <p className="warn" role="alert">Escreva o motivo, para a Diretoria ou Coordenadoria decidir.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="danger" disabled={busy}>{busy ? 'Enviando' : 'Enviar pedido'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Histórico das ordens já fechadas: uma pasta por talhão, com busca por data. Só consulta. */
export function OrdersPage({ data, user, orders, every, reload, costs = false, field: first, services, soil = NO_SOIL, notes, mine: his, onSoil, onSee, onNote, onBack }: { /** O operador vendo só as dele: sem pasta vazia, e sem o serviço dos outros. */ mine?: boolean; data: Data; user: User; /** As que os visitantes escreveram. */ notes?: Notes; /** Análises, para a pasta do talhão. */ soil?: SoilRow[]; onSoil?: (campo: string) => void; onNote: (text: string) => void; /** Só as da safra aberta, para os custos. */ orders: Order[]; /** De todas as safras. */ every: Order[]; reload: () => Promise<void>; /** Já abre nos custos. */ costs?: boolean; field?: string; services: Services; /** Mostra no mapa o que foi pintado. */ onSee?: (s: Service) => Promise<void>; onBack: () => void }) {
  const [field, setField] = useState(first), [find, setFind] = useState('');
  const adm = user.papel === 'ADM', /** Custo e salário também são do Escritório. Autorizar exclusão, não. */ sums = seesCosts(user), [tab, setTab] = useState<'list' | 'costs' | 'fleet'>(costs ? 'costs' : 'list'), { busy, error, act } = useAction(reload), [asking, setAsking] = useState<Order | null>(null), [ok, setOk] = useState<Order | null>(null);
  const f = data.fields.find((x) => x.id === field), places = placeFolders(every), deep = useOldWorks(services.list, f?.id, field && !f ? every.filter((o) => (field === GONE ? !o.local && !data.fields.some((x) => x.id === o.campo) : folderOf(o) === field)).map((o) => o.id) : []);
  const closed = every.filter((o) => !o.aberta), workOf = (o: Order) => deep.find((s) => s.ordem === o.id), known = new Set(data.fields.map((x) => x.id));
  const nameOf = placeIn(data), full = (o: Order) => (o.local ? o.local : `talhão ${nameOf(o)}`), asked = adm ? closed.filter((o) => o.exclusao && !o.exclusao.recusou) : [];
  const answer = (o: Order, yes: boolean) => act(async () => { check((await cloud!.rpc('ordem_decidir_exclusao', { p_id: o.id, p_sim: yes })).error); onNote(yes ? `A OS ${o.numero} foi apagada.` : `Exclusão da OS ${o.numero} recusada. Ela continua no histórico.`); });
  const [seen, setSeen] = useState<Order | null>(null);
  const acts: PastActs = { busy, open: setSeen, see: onSee && ((s) => act(() => onSee(s))), report: services.report, print: services.print, troublesOf: services.troublesOf, ...(adm ? { decide: (o, yes) => (yes ? setOk(o) : answer(o, false)) } : canCare(user) ? { ask: setAsking, drop: (o) => act(async () => check((await cloud!.rpc('ordem_pedir_exclusao', { p_id: o.id, p_motivo: '' })).error), `Pedido retirado. A OS ${o.numero} continua no histórico.`) } : {}) };
  const [reporting, setReporting] = useState(false), report = closed.length > 0 && <button className="primary" onClick={() => setReporting(true)}><Icon name="down" />Exportar relatório</button>;
  const windows = <>
    {seen && <OrderView troubles={services.troublesOf?.(seen)} order={seen} work={workOf(seen)} place={full(seen)} crops={data.crops} costs={sums} onSee={acts.see && ((s) => { setSeen(null); acts.see!(s); })} onPrint={services.print && (() => { const o = seen; setSeen(null); services.print!(o, workOf(o)); })} onClose={() => setSeen(null)} />}
    {reporting && <ReportDialog data={data} user={user} orders={closed} start={{ place: field && field !== GONE ? field : undefined }} onClose={() => setReporting(false)} />}
    {asking && <AskRemoval order={asking} place={full(asking)} onDone={async () => { await reload(); onNote('Pedido enviado. A Diretoria ou Coordenadoria decide.'); }} onClose={() => setAsking(null)} />}
    {ok && <Confirm title={`Apagar a OS ${ok.numero}?`} text={`${ok.tipo}, ${full(ok)}, ${br(ok.data)}. ${ok.exclusao?.nome} pediu: ${ok.exclusao?.motivo}. Ela sai do histórico, o que descontou volta para o estoque, e não dá para desfazer. O registro fica na auditoria.`} ok="Autorizar e apagar" onYes={() => answer(ok, true)} onClose={() => setOk(null)} />}
  </>;
  const pick = (id?: string) => setField(id);
  /** Escritório e chefia lançam e veem as contas. */
  const books = sums, accounts = useAccounts(books), [importing, setImporting] = useState(false);
  const barn = field?.startsWith(BARN) ? data.farms.find((x) => x.id === field.slice(BARN.length)) : undefined;
  if (field) {
    const mine = (o: Order) => (field === GONE ? !known.has(o.campo) && !o.local : folderOf(o) === field), own = every.filter(mine), works = deep.filter((s) => own.some((o) => o.id === s.ordem) || (!his && !s.local && (field === GONE ? !known.has(s.campo) : s.campo === field)));
    const bills = accounts.list.filter((a) => (barn ? a.fazenda === barn.id : !!f && a.campo === f.id)), wrote = f && notes ? notes.list.filter((n) => n.campo === f.id) : [], title = barn ? (data.farms.length > 1 ? `Fazenda ${barn.name}` : 'Fazenda') : '', place = { campo: f?.id ?? null, fazenda: barn?.id ?? null };
    const firms = [...new Set(accounts.list.map((a) => a.quem).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const more: Row[] = [...(books ? bills.map((a): Row => ({ key: a.id, date: a.data, sort: 'conta', what: a.descricao, who: a.quem, os: '', gear: '', hours: 0, fuel: 0, detail: [a.nota && `Nota ${a.nota}`, !sums && money(a.valor)].filter(Boolean).join(', '), cost: sums ? a.valor : null })) : []),
      ...wrote.map((n): Row => ({ key: n.id, date: farmDate(n.criado_em), sort: 'nota', what: 'Anotação', who: n.por_nome, os: '', gear: '', hours: 0, fuel: 0, detail: n.texto || (n.files.length ? 'Fotos ou PDF' : ''), cost: null, extra: <NoteCard note={n} canKeep={user.papel === 'EDITOR'} onDone={notes!.load} /> }))];
    const crop = f && data.crops.find((c) => c.id === plantingAt(data, f.id, data.seasonId).cropId)?.name;
    return (
      <Page icon="file" title="Pasta" back={first ? 'Voltar' : 'Pastas'} onBack={() => (first ? onBack() : pick())}>
        {error && <p className="warn" role="alert">{error}</p>}
        <FolderSheet key={field} first={barn && books ? 'contas' : undefined} more={more} area={f ? hectares(f.geometry) : undefined} extraTabs={[...(books && (f || barn) ? [{ id: 'contas', name: 'Contas', n: bills.length, body: (small: boolean) => <Accounts list={bills} place={place} firms={firms} small={small} onSaved={accounts.load} onNote={onNote} /> }] : []), ...(f && notes ? [{ id: 'anotacoes', name: 'Anotações', n: wrote.length, body: wrote.length ? <div className="fs-notes note-list">{wrote.map((n) => <NoteCard key={n.id} note={n} canKeep={user.papel === 'EDITOR'} onDone={notes.load} />)}</div> : <p className="empty">Nenhuma anotação. Quem escreve é o visitante, no botão do meio do celular dele.</p> }] : [])]}
          name={barn ? title : f ? `Talhão ${f.number}${f.name ? `, ${f.name}` : ''}` : places.find((x) => x.id === field)?.name ?? (field === GONE ? 'Talhões excluídos' : 'Pasta vazia')} about={[crop, f && formatHa(hectares(f.geometry))].filter(Boolean).join(', ')}
          orders={own} works={works} soil={f ? soil.filter((r) => r.campo === f.id) : NO_SOIL} crops={data.crops} user={user} costs={sums} acts={acts} placeOf={(o) => (o.local ? o.local : `Talhão ${nameOf(o)}`)} actions={<>{own.some((o) => !o.aberta) && <button onClick={() => setReporting(true)}>Exportar relatório</button>}{books && (f || barn) && !isMobile && <button onClick={() => setImporting(true)}><Icon name="down" />Importar do Excel</button>}</>} onSoil={f && onSoil ? () => onSoil(f.id) : undefined} />
        {windows}
        {importing && <ImportAccounts place={place} name={barn ? title.toLowerCase() : `talhão ${f?.number}`} known={bills} onSaved={accounts.load} onNote={onNote} onClose={() => setImporting(false)} />}
      </Page>
    );
  }
  const kept = data.fields.filter((x) => (x.arquivado || data.farms.find((g) => g.id === x.farmId)?.arquivada) && (!his || every.some((o) => o.campo === x.id))).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true })), farms = data.farms.map((farm) => ({ farm, list: data.fields.filter((x) => x.farmId === farm.id && !kept.includes(x)).sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true })) })).filter((g) => g.list.length), lost = every.filter((o) => !known.has(o.campo) && !o.local);
  const label = (n: number, waiting: number) => (n ? `${times(n)}${waiting ? `, ${waiting} em aberto` : ''}` : 'Vazia'), tally = (l: Order[]) => label(l.length, l.filter((o) => o.aberta).length);
  const folder = (id: string, name: string, l: Order[], more = false) => <button key={id} disabled={!l.length && !more} onClick={() => pick(id)}><BlueFolder /><b>{name}</b><small>{l.length ? tally(l) : more ? 'Abrir' : 'Vazia'}</small></button>;
  const words = plain(find).split(/\s+/).filter(Boolean), has = (t: string) => { const p = plain(t); return words.every((w) => p.includes(w)); }, found = words.length ? every.filter((o) => has([o.numero, o.tipo, full(o), teamOf(o).join(' '), o.maquina_nome, br(o.data), o.observacao].join(' '))) : [];
  const fits = (name: string) => !words.length || has(`talhão ${name}`), extra = (id: string) => !his && services.list.some((s) => s.campo === id && s.inicio_em) || soil.some((r) => r.campo === id);
  if (tab !== 'list') return (
    <Page icon="money" title="Custos" back="Mapa" onBack={onBack}>
      {hasPlugin(user, 'toneis') && <div className="tabs" role="tablist" ref={tabStrip}><button role="tab" aria-selected={tab === 'costs'} onClick={() => setTab('costs')}>Por talhão</button><button role="tab" aria-selected={tab === 'fleet'} onClick={() => setTab('fleet')}>Diesel por frota</button></div>}
      {tab === 'costs' ? <Costs data={data} orders={orders} onField={(id) => { setTab('list'); pick(id); }} /> : <FleetCosts />}
    </Page>
  );
  return (
    <Page icon="file" title={his ? 'Meu histórico' : isLista(user) ? 'Histórico de trabalho' : adm ? 'Ordens de serviço' : 'Histórico de OS'} back={his ? 'Voltar' : 'Mapa'} onBack={onBack}>
      {error && <p className="warn" role="alert">{error}</p>}
      {asked.length > 0 && <section className="os-asked"><h2>{asked.length === 1 ? '1 exclusão para autorizar' : `${asked.length} exclusões para autorizar`}</h2><ul>{asked.map((o) => <li key={o.id}><p><b>OS {o.numero}, {o.tipo}, {full(o)}</b>{br(o.data)}, {teamOf(o).join(', ')}, {span(hours(o))}</p><p>{o.exclusao!.nome} pediu: {o.exclusao!.motivo}</p><div className="row"><button className="danger" disabled={busy} onClick={() => setOk(o)}>Autorizar</button><button disabled={busy} onClick={() => answer(o, false)}>Recusar</button></div></li>)}</ul></section>}
      <div className="os-search"><input id="os-search" type="search" value={find} maxLength={60} aria-label="Buscar" placeholder="Talhão, número da OS, pessoa, serviço ou data" onChange={(e) => setFind(e.target.value)} />{report}</div>
      {found.length > 0 && <section className="os-found"><h3>{times(found.length)}</h3><ul>{found.slice(0, 40).map((o) => <li key={o.id}><button onClick={() => (o.aberta ? pick(known.has(o.campo) || o.local ? folderOf(o) : GONE) : setSeen(o))}><b>{o.tipo}, {full(o)}</b><span>OS {o.numero}, {br(o.data)}, {teamOf(o).join(', ')}{o.aberta && ', em aberto'}</span></button></li>)}</ul>{found.length > 40 && <p className="solo-soft">Mostrando 40. Escreva mais alguma coisa para achar.</p>}</section>}
      {farms.map(({ farm, list }) => { const l = list.filter((x) => fits(x.number) && (!his || every.some((o) => o.campo === x.id && !o.local))); return l.length > 0 && <section key={farm.id}>{farms.length > 1 && <h3>{farm.name}</h3>}<div className="blue-folders">{l.map((x) => folder(x.id, x.number, every.filter((o) => o.campo === x.id && !o.local), extra(x.id) || books))}</div></section>; })}
      {books && data.farms.filter((x) => x.tipo !== 'curral' && !x.arquivada && (!words.length || has(`fazenda ${x.name}`))).length > 0 && <section><h3>Contas da fazenda inteira</h3><div className="blue-folders">{data.farms.filter((x) => x.tipo !== 'curral' && !x.arquivada && (!words.length || has(`fazenda ${x.name}`))).map((x) => { const n = accounts.list.filter((a) => a.fazenda === x.id).length; return <button key={x.id} onClick={() => pick(BARN + x.id)}><BlueFolder /><b>{data.farms.filter((y) => y.tipo !== 'curral').length > 1 ? x.name : 'Fazenda'}</b><small>{n ? `${n} ${n === 1 ? 'conta' : 'contas'}` : 'Abrir'}</small></button>; })}</div></section>}
      {places.filter((x) => !words.length || has(x.name)).length > 0 && <section><h3>Outros lugares</h3><div className="blue-folders">{places.filter((x) => !words.length || has(x.name)).map((x) => <button key={x.id} onClick={() => pick(x.id)}><BlueFolder /><b>{x.name}</b><small>{label(x.n + x.open, x.open)}</small></button>)}</div></section>}
      {kept.filter((x) => fits(x.number)).length > 0 && <section><h3>Arquivados</h3><div className="blue-folders">{kept.filter((x) => fits(x.number)).map((x) => folder(x.id, x.number, every.filter((o) => o.campo === x.id && !o.local), extra(x.id)))}</div></section>}
      {lost.length > 0 && !words.length && <section><div className="blue-folders">{folder(GONE, 'Talhões excluídos', lost)}</div></section>}
      {words.length > 0 && !found.length && !farms.some((g) => g.list.some((x) => fits(x.number))) && <p className="empty">Nada encontrado com “{find}”.</p>}
      {his ? !every.length && <p className="empty">Nenhuma ordem finalizada ainda. Quando o Escritório finalizar um serviço seu, ele aparece aqui, com o relatório.</p> : !farms.length && !lost.length && !places.length && <p className="empty">Nenhum talhão desenhado ainda.</p>}
      {windows}
    </Page>
  );
}
const BARN = 'fazenda:', GONE = 'excluidos', NO_SOIL: SoilRow[] = [];

/** O Escritório conferiu e ainda falta alguma coisa: volta para o cronograma de quem fez. */
function GiveBack({ order: o, onSend, onClose }: { order: Order; onSend: (why: string) => Promise<void>; onClose: () => void }) {
  const [why, setWhy] = useState(''), { busy, error, act } = useAction(async () => {});
  return (
    <Modal title={`Devolver para ${firsts(teamOf(o))}?`} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={(e) => { e.preventDefault(); act(async () => { await onSend(why.trim()); onClose(); }); }}>
        <p>{jobName(o)}, {o.local ?? 'OS'} {o.local ? '' : o.numero}. O serviço volta para a lista dele, com o que já foi feito, e a ordem continua aberta.</p>
        <label>O que falta (opcional)<textarea id="back-why" rows={2} maxLength={200} value={why} placeholder="Falta pregar a última tábua" onChange={(e) => setWhy(e.target.value)} /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Devolvendo' : 'Devolver'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Registro de OS, do Escritório: abrir, enviar, acompanhar na tabela e fechar. Fechou, sai daqui e vai para o Histórico. */
export function RegisterPage({ seed, onSeeded, data, user, every, reload, season, services, routines, spots, onNote, onHistory, onBack }: { /** Mudança de serviço que vira OS. */ seed?: Seed; onSeeded?: (ordem?: string) => void; /** Só na Lista de serviços. */ routines: Routines; data: Data; user: User; every: Order[]; reload: () => Promise<void>; season: string; services: Services; /** Silos e tonéis, para sugerir onde é o serviço. */ spots: string[]; onNote: (text: string) => void; /** No celular, o histórico fica ao lado. */ onHistory?: () => void; onBack: () => void }) {
  const open = every.filter((o) => o.aberta), [form, setForm] = useState<{ edit?: Order; day?: string } | null>(seed ? {} : null), [sent, setSent] = useState<{ title: string; text: string; numero?: string } | null>(null), [removing, setRemoving] = useState<Order | null>(null), [fixing, setFixing] = useState<string | null>(null), { busy, error, act } = useAction(reload);
  const lista = isLista(user), [routine, setRoutine] = useState<Routine | 'new' | null>(null), small = useCompact(), [card, setCard] = useState<string | null>(null), opened = open.find((o) => o.id === card), /** O calendário do mês é do computador; no celular fica a semana. */ month = !lista && !small && !onHistory, [tab, setTab] = useState<'cal' | 'table' | 'week' | 'meet'>(month ? 'cal' : 'table'), [cal, setCal] = useState<CalendarAt>({ month: today().slice(0, 7), day: null, order: null }), view = tab === 'cal' && !month ? 'table' : tab === 'week' && month ? 'cal' : tab, [from, setFrom] = useState(() => monday(today())), workOf = (o: Order) => services.list.find((s) => s.ordem === o.id), drafts = open.filter((o) => isDraft(o) && !workOf(o));
  const nameOf = placeIn(data), old = every.find((o) => !o.aberta && o.numero === fixing?.trim());
  const saved = async (text: string, k?: Kept) => {
    await Promise.all([reload(), services.load()]);
    setSent(k?.sent ? { title: `Ordem enviada para ${k.to} e registrada`, text: `A OS ${k.numero} fica na tabela até você finalizar. Depois ela vai para ${k.folder ? `a pasta ${k.folder.name}, no Histórico` : 'o Histórico'}.${k.folder?.fresh ? ' A pasta foi criada agora.' : ''}`, numero: k.numero } : null);
    if (!k?.sent) onNote(k ? `OS ${k.numero} guardada para ${br(k.dia)}. Falta enviar.${k.folder?.fresh ? ` A pasta ${k.folder.name} foi criada no Histórico.` : ''}` : text);
    if (k && month) { setTab('cal'); setCal((c) => ({ month: k.dia.slice(0, 7), day: c.day && k.dia, order: null })); } else if (k && !k.sent) { setTab('week'); setFrom(monday(k.dia)); }
    if (seed && k) onSeeded?.(k.id);
    setFixing(null); setForm(null);
  };
  const send = (list: Order[]) => act(async () => {
    const { data: ids, error: e } = await cloud!.rpc('ordens_enviar', { p_ids: list.map((o) => o.id) });
    check(e);
    tellOperators(ids as string[]);
    await services.load();
    const to = firsts([...new Set(list.flatMap(teamOf))]);
    setSent(list.length === 1 ? { title: `Ordem enviada para ${to} e registrada`, text: `A OS ${list[0].numero} fica na tabela até você finalizar.`, numero: list[0].numero } : { title: `Cronograma enviado para ${to}`, text: `${list.length} ordens já estão no celular, separadas por dia e por prioridade.` });
  });
  /** Os que os operadores disseram que acabaram. */
  const ready = open.map((o) => ({ o, s: workOf(o) })).filter((x): x is { o: Order; s: Service } => !!!!x.s && situationOf(x.s, x.o) === 'conferir'), [passing, setPassing] = useState<Order | null>(null), [back, setBack] = useState<{ o: Order; s: Service } | null>(null), [handing, setHanding] = useState<Order | null>(null), [sending, setSending] = useState<Order[] | null>(null);
  const acts: Acts = { busy, close: services.closeOrder, pass: setPassing, edit: (o) => setForm({ edit: o }), remove: setRemoving, hand: services.on ? setHanding : undefined, send: services.on && services.ready ? (o) => (isDraft(o) ? setSending([o]) : setForm({ edit: o })) : undefined };
  if (form) return <Editing seed={form.edit ? undefined : seed} lista={form.edit ? !!form.edit.por_dia : lista} data={data} user={user} edit={form.edit} day={form.day} spots={spots} folders={placeFolders(every)} season={season} orders={every} services={services} onCancel={() => { setForm(null); if (seed) onSeeded?.(); }} onSaved={saved} />;
  return (
    <Page icon="tool" title={lista ? 'Serviços' : 'Registro de OS'} back="Mapa" onBack={onBack}>
      {sent && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>{sent.title}</b><p>{sent.text}</p></div><button onClick={() => setSent(null)}>Entendi</button></div>}
      <div className="solo-title">{services.on || month ? <div className="tabs" role="tablist" ref={tabStrip}>{month && <button role="tab" aria-selected={view === 'cal'} onClick={() => setTab('cal')}>Calendário</button>}<button role="tab" aria-selected={view === 'table'} onClick={() => setTab('table')}>{lista ? 'Lista' : onHistory ? 'Em aberto' : 'Ordens em aberto'}{open.length > 0 && ` (${open.length})`}</button>{lista ? <button role="tab" aria-selected={view === 'meet'} onClick={() => setTab('meet')}>{onHistory ? 'Reunião' : 'Reunião de sexta'}</button> : !month && <button role="tab" aria-selected={view === 'week'} onClick={() => setTab('week')}>{onHistory ? 'Semana' : 'Cronograma da semana'}</button>}{onHistory && <button role="tab" aria-selected={false} onClick={onHistory}>Histórico</button>}</div> : <h2>{open.length === 1 ? '1 ordem em aberto' : `${open.length} ordens em aberto`}</h2>}<button className="primary" onClick={() => { setSent(null); setForm({}); }}>{lista ? 'Novo serviço' : 'Nova OS'}</button></div>
      {error && <p className="warn" role="alert">{error}</p>}
      {ready.length > 0 && !small && view !== 'cal' && <section className="os-asked ready"><h2>{ready.length === 1 ? '1 serviço para conferir' : `${ready.length} serviços para conferir`}</h2><ul>{ready.map(({ o, s }) => <li key={o.id}><p><b>{jobName(o)}, {o.local ?? `talhão ${nameOf(o)}`}</b>OS {o.numero}, {teamOf(o).join(', ')}</p><p>{s.terminou_por ?? s.pediu ?? 'O operador'} terminou{s.terminou_em && ` em ${new Date(s.terminou_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`}.</p><div className="row">{services.closeOrder && <button className="primary" disabled={busy} onClick={() => services.closeOrder!(o)}>Finalizar</button>}{!o.por_dia && <button disabled={busy} onClick={() => setPassing(o)}>Passar para outra data</button>}<button disabled={busy} onClick={() => setBack({ o, s })}>Devolver ao operador</button></div></li>)}</ul></section>}
      {view === 'cal' ? <Calendar orders={every} workOf={workOf} nameOf={nameOf} crops={data.crops} farm={user.empresaNome} at={cal} onAt={setCal} acts={acts} costs={seesCosts(user)} troublesOf={services.troublesOf} onPrint={services.print} onBackTo={(o, s) => setBack({ o, s })} onAdd={(d) => { setSent(null); setForm({ day: d }); }}
        note={(ready.length > 0 || drafts.length > 0) && <div className="cal-note">{ready.length > 0 && <><b>{ready.length === 1 ? '1 serviço para conferir' : `${ready.length} serviços para conferir`}</b><button onClick={() => setTab('table')}>Conferir</button></>}{drafts.length > 0 && <><b>{drafts.length === 1 ? '1 ordem guardada, falta enviar' : `${drafts.length} ordens guardadas, falta enviar`}</b><button className="primary" disabled={busy} onClick={() => setSending(drafts)}>{busy ? 'Enviando' : 'Enviar ao celular'}</button></>}</div>} /> : lista && view === 'meet' ? <MeetingView orders={every} workOf={workOf} nameOf={nameOf} routines={routines} from={from > today() ? monday(today()) : from} onWeek={setFrom} /> : services.on && view === 'week' && !lista ? <Schedule orders={every} workOf={workOf} nameOf={nameOf} crops={data.crops} busy={busy} onDay={{ from, set: setFrom }} onAdd={(day) => { setSent(null); setForm({ day }); }} onOpen={(o) => setCard(o.id)} onPass={setPassing} onSend={setSending} /> : <>
        {drafts.length > 0 && <div className="week-send"><p><b>{drafts.length === 1 ? '1 ordem guardada' : `${drafts.length} ordens guardadas`}, falta enviar</b><span>{firsts([...new Set(drafts.flatMap(teamOf))])}</span></p><button className="primary" disabled={busy} onClick={() => setSending(drafts)}>{busy ? 'Enviando' : 'Enviar tudo'}</button></div>}
        {open.length > 0 ? small ? <JobCards list={open} daily={lista} fresh={sent?.numero} workOf={workOf} nameOf={nameOf} crops={data.crops} onOpen={(o) => setCard(o.id)} /> : <OrderTable daily={lista} list={open} workOf={workOf} nameOf={nameOf} fresh={sent?.numero} acts={acts} /> : <p className="empty">Nenhuma ordem em aberto. Toque em {lista ? 'Novo serviço e escreva o que precisa ser feito' : `Nova OS${services.on ? ', ou monte a semana no Cronograma' : ''}`}. As finalizadas estão no Histórico de OS.</p>}
        {lista && <RoutineList routines={routines} day={today()} onEdit={setRoutine} onNew={() => setRoutine('new')} />}
        {every.some((o) => !o.aberta) && (fixing === null ? <button className="os-link os-fix" onClick={() => setFixing('')}>Finalizou uma OS errada? Corrigir pelo número</button> : <div className="os-when os-fix"><label>Número da OS finalizada<input id="os-fix" inputMode="numeric" maxLength={12} autoFocus value={fixing} onChange={(e) => setFixing(e.target.value)} /></label>{old ? <><p>{old.tipo}, {old.local ?? `talhão ${nameOf(old)}`}, {br(old.data)}, {old.funcionario_nome}</p><button disabled={busy} onClick={() => setForm({ edit: old })}>Corrigir</button></> : fixing.trim().length > 5 && <p>Não encontrei uma OS finalizada com este número.</p>}<button onClick={() => setFixing(null)}>Cancelar</button></div>)}
      </>}
      {opened && <JobSheet key={opened.id} order={opened} workOf={workOf} nameOf={nameOf} crops={data.crops} acts={acts} troubles={services.troublesOf?.(opened) ?? []} onPrint={services.print} onBackTo={(o, s) => setBack({ o, s })} onClose={() => setCard(null)} />}
      {routine && <RoutineForm edit={routine === 'new' ? undefined : routine} onSaved={async (text) => { setRoutine(null); await routines.reload(); onNote(text); }} onClose={() => setRoutine(null)} />}
      {passing && <PassDay order={passing} work={workOf(passing)} place={passing.local ?? `talhão ${nameOf(passing)}`} onDone={async (text) => { setPassing(null); await Promise.all([reload(), services.load()]); onNote(text); }} onClose={() => setPassing(null)} />}
      {back && <GiveBack order={back.o} onSend={async (why) => { check((await cloud!.rpc('servico_devolver', { p_id: back.s.id, p_motivo: why })).error); await services.load(); onNote('Serviço devolvido. Ele voltou para o cronograma do operador.'); }} onClose={() => setBack(null)} />}
      {handing && <HandOver order={handing} work={workOf(handing)} place={handing.local ?? `talhão ${nameOf(handing)}`} onDone={async (text) => { setHanding(null); await Promise.all([reload(), services.load()]); onNote(text); }} onClose={() => setHanding(null)} />}
      {sending && <Confirm calm title={sending.length === 1 ? `Enviar a OS ${sending[0].numero}?` : `Enviar ${sending.length} ordens?`} text={`${sending.length === 1 ? 'Ela aparece' : 'Elas aparecem'} agora no celular de ${firsts([...new Set(sending.flatMap(teamOf))])}.`} ok={sending.length === 1 ? 'Enviar' : 'Enviar todas'} onYes={() => send(sending)} onClose={() => setSending(null)} />}
      {removing && <Confirm title={`Excluir a OS ${removing.numero}?`} text="Ela sai da tabela e do celular do operador, e o que tinha descontado volta para o estoque. Não dá para desfazer. A exclusão fica sinalizada na auditoria, com o seu nome." ok="Excluir OS" onYes={() => act(async () => check((await cloud!.rpc('ordem_excluir', { p_id: removing.id })).error), `OS ${removing.numero} excluída.`)} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

/** Tela de lançar ou corrigir, com os cadastros carregados na hora. */
function Editing({ seed, lista, data, user, season, edit, day, spots, folders, orders, services, onSaved, onCancel }: { seed?: Seed; /** Por dia, sem hora. */ lista: boolean; data: Data; user: User; season: string; edit?: Order; day?: string; spots: string[]; folders: Folder[]; orders: Order[]; services: Services; onSaved: (text: string, kept?: Kept) => Promise<void>; onCancel: () => void }) {
  const { setup, failed, load } = useSetup(user);
  /** Cadastro aberto por cima: o que já foi digitado na ordem continua lá. */
  const [aside, setAside] = useState<'cadastros' | 'estoque' | null>(null);
  const back = () => { setAside(null); load(); };
  /** Só pergunta quando há coisa preenchida. */
  const dirty = useRef(false), [leaving, setLeaving] = useState(false), leave = () => (dirty.current ? setLeaving(true) : onCancel());
  useUnsaved(() => dirty.current);
  const here = useMemo(() => ({ ...data, fields: data.fields.filter((f) => f.id === edit?.campo || (!f.arquivado && isHere(data, f.id, data.seasonId))) }), [data, edit]);
  return (
    <Page icon="tool" title={edit ? `Corrigir a OS ${edit.numero}` : lista ? 'Novo serviço' : 'Registro de OS'} back="Voltar" onBack={leave}>
      <p className="solo-soft">Fica na {/^safr/i.test(season) ? season : `safra ${season}`}.</p>
      {failed && !setup ? <Failed text="Não consegui carregar os cadastros. Verifique a internet." onRetry={load} /> : !setup ? <p className="solo-soft">Carregando.</p> : <div onInput={() => { dirty.current = true; }} onChange={() => { dirty.current = true; }} onClick={(e) => { if ((e.target as Element).closest('form [aria-pressed]')) dirty.current = true; }}><OrderForm seed={seed} lista={lista} data={here} setup={setup} day={day} spots={spots} folders={folders} edit={edit} painting={services.on} linked={services.list.find((s) => s.ordem !== null && s.ordem === edit?.id)} onSaved={onSaved} onCancel={leave} onRegister={() => setAside('cadastros')} onStock={() => setAside('estoque')} /></div>}
      {leaving && <LeaveAsk text="O que você preencheu nesta ordem ainda não foi guardado." onStay={() => setLeaving(false)} onLeave={onCancel} />}
      {aside === 'cadastros' && <Registers user={user} back="Voltar à ordem" onBack={back} />}
      {aside === 'estoque' && <Stock user={user} orders={new Map(orders.map((o) => [o.id, o.numero]))} back="Voltar à ordem" onBack={back} />}
    </Page>
  );
}
