import { tabStrip } from './tabStrip';
import { Failed } from './Failed';
import { SupportDuty } from './CodeDuty';
import { Central } from './suporte/Central';
import { ClientBackup } from './BackupDialog';
import { ClientLimits, ServerSpace } from './suporte/Limits';
import { Contacts, Origin, PriceTable, SetorSwitch, Todo, TvKey, Usage } from './suporte/Client';
import { ContractTab, MoneyTab, useContract } from './suporte/Contract';
import { MODELS } from './suporte/Group';
import { stageOf, today as todayIso, useDesk, type Card, type Size, type Task } from './suporte/store';
import { Clock, TaskForm, Tasks, useClock, VisitForm, Visits, type VisitStart } from './suporte/Visits';
import './suporte/suporte.css';
import { Permits, usePermits } from './Permits';
import { TvsOf } from './TvsOf';
import { Relatos, useRelatos } from './Relatos';
import { Brand } from './Brand';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { cloud, every } from './cloud';
import { access, code, type User } from './session';
import { useDraft, Modal, PROFILE_COLUMNS, TicketDialog, useAction, Users, values, type Profile, type Ticket } from './Access';
import { Audit } from './Audit';
import { when } from './auditLog';
import { Billing, type Bill } from './Billing';
import { Copies } from './Copies';
import { ErrorsDialog } from './Errors';
import { Icon } from './Icon';
import { fetchLogo, LogoField } from './logo';
import { Recoveries, useRecoveries } from './Recover';
import { AskAlerts } from './servico/alerts';
import { Threats, useThreats } from './Security';
import { Leads, Trial, useLeads, type Lead } from './Leads';
import { Inbox, requestTitle, type Request, useRequests } from './Inbox';
import { MyAccount, SideMenu } from './Menu';
import { CompanyFields, NewCompany } from './NewCompany';
import { CATEGORY } from './Notices';
import { PhonesDialog, PhoneTip, usePhones } from './Phone';
import { CompanyPlugins, type PluginRow } from './Plugins';
import { KeyDialog, keyDue, KeyTip, useSatelliteKey } from './SatelliteKey';
import { TermsDialog } from './Terms';
import { zoneByState, ZONES } from './zone';

type Company = {
  codigo: string; nome: string; responsavel: string; proprietario: string; telefone: string; email: string; cnpj: string; endereco: string; cidade: string; uf: string;
  observacoes: string; ativa: boolean; excluida: boolean; excluir_em: string | null; criada_em: string; adm_edita: boolean; /** Por data, no cronograma, ou pela Lista de serviços. */ jeito?: 'cronograma' | 'lista'; /** Vazio: pelo estado. */ fuso?: string | null; /** Último dia do teste. Vazio é cliente. */ teste_ate: string | null;
};
type Sent = { id: string; titulo: string; texto: string; para: string; categoria: string; por_nome: string; em: string; avisos_lidos: { usuario: string }[] };

/** Nome para digitar na entrada. Depois de renomear a empresa, o de entrada continua o original. */
const entryName = (c: Company) => (code(c.nome) === c.codigo ? c.nome : c.codigo);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export function SupportScreen({ me, onSignOut, onPassword, onAccount }: { me: User; onSignOut: () => Promise<void>; onPassword: () => void; onAccount: () => void }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [plugins, setPlugins] = useState<PluginRow[]>([]);
  /** Último uso de cada empresa. `null` enquanto não se sabe. */
  const [used, setUsed] = useState<Record<string, string | null> | null>(null);
  const [bills, setBills] = useState<Record<string, Bill>>({});
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState<'home' | 'new' | { codigo: string }>('home');
  const [panel, setPanel] = useState<'menu' | 'account' | 'phones' | 'errors' | 'terms' | 'satellite' | 'prices' | 'exit' | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const { list: requests, load: loadRequests } = useRequests();
  const { list: recoveries, load: loadRecoveries } = useRecoveries();
  const { list: leads, load: loadLeads } = useLeads();
  const threats = useThreats();
  /** Pedido que está virando empresa. */
  const [lead, setLead] = useState<Lead | null>(null);
  const { phones, load: loadPhones } = usePhones();
  const dev = me.funcao === 'DEV', money = dev || !!profiles.find((p) => p.id === me.id)?.ve_valores, permits = usePermits(), waiting = permits.list.filter((p) => p.status === 'aberto');
  const relatos = useRelatos(), unread = relatos.list.filter((r) => !r.visto_em);
  const { state: satKey, load: loadKey } = useSatelliteKey();
  const loadDesk = useRef<(() => Promise<void>) | null>(null);
  const desk = useDesk(money); loadDesk.current = desk.load;
  const clock = useClock(), [visit, setVisit] = useState<VisitStart | null>(null), [note, setNote] = useState(''), [stamp, setStamp] = useState(0);
  const todo = desk.tasks.filter((t) => t.para <= todayIso() && (!t.responsavel || t.responsavel === me.id));

  const loadAll = useCallback(async () => {
    cloud!.from('financeiro').select('empresa,plano,valor,periodo,vence_em,avisar,dias').then(({ data }) => { if (data) setBills(Object.fromEntries((data as Bill[]).map((b) => [b.empresa, b]))); });
    cloud!.rpc('uso_das_empresas').then(({ data }) => { if (data) setUsed(Object.fromEntries((data as { empresa: string; ultimo: string | null }[]).map((u) => [u.empresa, u.ultimo]))); });
    const [c, p, g] = await Promise.all([cloud!.from('empresas').select('*').order('nome'), every<Profile>((from, to) => cloud!.from('perfis').select(PROFILE_COLUMNS).order('nome').order('id').range(from, to)), cloud!.from('plugins').select('empresa,plugin,status,pedido_por')]);
    if (g.data) setPlugins(g.data as PluginRow[]);
    setFailed(!!(c.error || !p || g.error));
    if (c.data && p) { setCompanies(c.data as Company[]); setProfiles(p); }
  }, []);
  const reload = useCallback(async () => { await Promise.all([loadAll(), loadRequests(), loadRecoveries(), loadLeads(), loadDesk.current?.()]); }, []);
  const lost = recoveries.filter((r) => r.status === 'aberto'), fresh = leads.filter((l) => l.status === 'aberto');
  const openCount = (requests?.filter((r) => r.status === 'aberto').length ?? 0) + lost.length + fresh.length, bellCount = openCount + unread.length + (dev ? waiting.length : 0) + threats.list.length + (dev && keyDue(satKey) ? 1 : 0);
  /** O ajudante pediu algo que só o Desenvolvedor decide. */
  const [sent, setSent] = useState('');
  useEffect(() => { const f = (e: Event) => { setSent((e as CustomEvent<string>).detail); permits.load(); }; addEventListener('syncronag:pedido', f); return () => removeEventListener('syncronag:pedido', f); }, []);
  // um pedido novo costuma mudar plugins e perfis
  useEffect(() => { loadAll(); }, [openCount]);
  useEffect(() => { document.title = openCount ? `(${openCount}) Syncronag Maps` : 'Syncronag Maps'; return () => { document.title = 'Syncronag Maps'; }; }, [openCount]);
  const { error, act } = useAction(reload);

  const all = companies ?? [];
  const names = Object.fromEntries(all.map((c) => [c.codigo, c.nome]));
  const current = typeof page === 'object' ? all.find((c) => c.codigo === page.codigo) : undefined;
  const clients = all.filter((c) => c.codigo !== 'syncronag');
  const peopleOf = (codigo: string) => profiles.filter((p) => p.empresa === codigo);
  const asked = (codigo: string) => requests?.filter((r) => r.empresa === codigo && r.status === 'aberto').length ?? 0;
  const draft = useDraft(), go = (p: typeof page, from: Lead | null = null) => draft.ask(() => { setLead(from); setPage(p); document.querySelector('.support')?.scrollTo(0, 0); });

  return (
    <div className="support">
      <header>
        <button className="burger" aria-label="Abrir menu" onClick={() => setPanel('menu')}><Icon name="menu" /></button>
        <Brand size={30} />
        <h1><span>Syncronag Maps, </span>suporte</h1>
        <span className="who">{me.nome}</span>
        <button className={clock.going ? 'top-visit on' : 'top-visit'} aria-label={clock.going ? 'Terminar o atendimento' : 'Registrar atendimento'} onClick={() => setVisit(clock.going ? { empresa: clock.going.empresa, minutos: Math.max(1, Math.round((Date.now() - clock.going.desde) / 6e4)) } : { empresa: current && current.codigo !== 'syncronag' ? current.codigo : undefined })}><Icon name={clock.going ? 'stop' : 'phone'} /><span>{clock.going ? <>Terminar <Clock since={clock.going.desde} /></> : 'Registrar atendimento'}</span></button>
        <button className="top-key" aria-label="Trocar senha" onClick={onPassword}><Icon name="key" /><span>Trocar senha</span></button>
        <button className="bell" aria-label={bellCount ? `Notificações, ${bellCount} ${bellCount === 1 ? 'pendente' : 'pendentes'}` : 'Notificações'} onClick={() => go('home')}><Icon name="bell" />{bellCount > 0 && <i>{bellCount}</i>}</button>
      </header>
      <main>
        {failed && <Failed onRetry={reload} />}
        {error && <p className="warn" role="alert">{error}</p>}
        {sent && <p className="done" role="status">Pedido enviado ao Desenvolvedor: {sent}. Acontece quando ele autorizar. <button onClick={() => setSent('')}>Entendi</button></p>}
        {note && <p className="done" role="status">{note} <button onClick={() => setNote('')}>Entendi</button></p>}
        {page === 'home' && <SupportDuty user={me} />}
        {page === 'home' && <PhoneTip phones={phones} onOpen={() => setPanel('phones')} />}
        {page === 'home' && <AskAlerts security />}
        {page === 'home' && <Threats list={threats.list} names={names} onOpen={(codigo) => go({ codigo })} onDismiss={threats.dismiss} />}
        {page === 'home' && dev && <KeyTip state={satKey} onOpen={() => setPanel('satellite')} />}

        {draft.wrap(page === 'new' ? <>
          <div className="bar"><button className="back" onClick={() => go('home')}><Icon name="back" />Início</button><h2>Novo cliente</h2></div>
          <NewCompany sizes={desk.sizes} dev={dev} key={lead?.id} lead={lead} onCancel={() => go('home')} onDone={(codigo, t) => { draft.clear(); setTicket(t); reload().then(() => go({ codigo })); }} />
        </> : current ? (
          <Folder key={current.codigo} ask={draft.ask} dev={dev} card={desk.cards[current.codigo]} sizes={desk.sizes} tasks={desk.tasks.filter((t) => t.empresa === current.codigo)} team={peopleOf('syncronag')} stamp={stamp} onVisit={setVisit} money={money} me={me} company={current} requests={(requests ?? []).filter((r) => r.empresa === current.codigo && r.status === 'aberto')} plugins={plugins.filter((g) => g.empresa === current.codigo)} profiles={peopleOf(current.codigo)} reload={reload} used={used?.[current.codigo] ?? null} bill={bills[current.codigo]} onBack={() => go('home')} />
        ) : companies && <>
          {requests && <Inbox phones={Object.fromEntries(all.map((c) => [c.codigo, c.telefone ?? '']))} extra={{ open: lost.length + fresh.length + unread.length + waiting.length, done: permits.list.length - waiting.length + recoveries.length - lost.length + leads.length - fresh.length + relatos.list.length - unread.length, show: (history) => <><Permits dev={dev} list={history ? permits.list.filter((p) => p.status !== 'aberto') : waiting} reload={async () => { await Promise.all([permits.load(), reload()]); }} /><Relatos onVisit={(x) => setVisit({ empresa: x.empresa, relato: x.id, assunto: `Relatório de serviço: ${x.titulo}`.slice(0, 200) })} me={me} names={names} list={history ? relatos.list.filter((r) => r.visto_em) : unread} reload={relatos.load} /><Leads list={history ? leads.filter((l) => l.status !== 'aberto') : fresh} reload={reload} onCreate={(l) => go('new', l)} /><Recoveries list={history ? recoveries.filter((r) => r.status !== 'aberto') : lost} companies={all.filter((c) => !c.excluida)} profiles={profiles} entryName={(codigo) => { const c = all.find((x) => x.codigo === codigo); return c ? entryName(c) : codigo; }} reload={reload} onOpen={(codigo) => go({ codigo })} /></> }} list={requests} names={names} reload={reload} onOpen={(codigo) => go({ codigo })} />}
          {todo.length > 0 && <section aria-label="Tarefas"><div className="bar"><h2>Tarefas</h2></div><Tasks list={todo} names={names} team={peopleOf('syncronag')} me={me.id} onOpen={(codigo) => go({ codigo })} reload={desk.load} /></section>}
          <Central firms={clients} cards={desk.cards} sizes={desk.sizes} tasks={desk.tasks} profiles={profiles} used={used} asked={asked} me={me.id} dev={dev} onOpen={(codigo) => go({ codigo })} onNew={() => go('new')} />
          <ServerSpace dev={dev} />
        </>)}
        {draft.asking}
      </main>
      {panel === 'menu' && <SideMenu user={me} onClose={() => setPanel(null)} items={[
        { icon: 'bell', label: 'Início e notificações', run: () => go('home'), count: bellCount },
        { icon: 'file', label: 'Novo cliente', run: () => go('new') },
        { icon: 'users', label: 'Equipe de suporte', run: () => go({ codigo: 'syncronag' }) },
        { icon: 'lock', label: 'Conferir documento', run: () => draft.ask(() => { location.href = './?selo='; }) },
        'line',
        { icon: 'user', label: 'Minha conta', run: () => setPanel('account') },
        { icon: 'key', label: 'Trocar senha', run: onPassword },
        { icon: 'phone', label: 'Código no celular', run: () => setPanel('phones') },
        ...(dev ? [{ icon: 'money', label: 'Tabela de preços', run: () => setPanel('prices') }, { icon: 'map', label: 'Chave do satélite', run: () => setPanel('satellite') }, { icon: 'tool', label: 'Erros do sistema', run: () => setPanel('errors') }] as const : []),
        { icon: 'audit', label: 'Termos e privacidade', run: () => setPanel('terms') },
        { icon: 'exit', label: 'Sair', run: () => setPanel('exit') },
      ]} />}
      {visit && <VisitForm start={visit} clock={clock} cards={desk.cards} firms={clients.filter((c) => !c.excluida)} onDone={async (t) => { setNote(t); setStamp((n) => n + 1); await Promise.all([desk.load(), relatos.load()]); }} onClose={() => setVisit(null)} />}
      {panel === 'prices' && desk.sizes.length > 0 && <Modal wide title="Tabela de preços" onClose={() => setPanel(null)}><PriceTable sizes={desk.sizes} reload={desk.load} /></Modal>}
      {panel === 'account' && <MyAccount user={me} onPassword={() => { setPanel(null); onPassword(); }} onSaved={() => { onAccount(); reload(); }} onClose={() => setPanel(null)} />}
      {panel === 'phones' && phones && <PhonesDialog me={me} phones={phones} onChange={loadPhones} onClose={() => setPanel(null)} />}
      {panel === 'satellite' && <KeyDialog state={satKey} onSaved={loadKey} onClose={() => setPanel(null)} />}
      {panel === 'errors' && <ErrorsDialog names={names} onClose={() => setPanel(null)} />}
      {panel === 'terms' && <TermsDialog onClose={() => setPanel(null)} />}
      {panel === 'exit' && <Modal title="Sair da conta?" onClose={() => setPanel(null)}><div className="row"><button className="primary" onClick={() => { setPanel(null); act(onSignOut); }}>Sair</button><button onClick={() => setPanel(null)}>Cancelar</button></div></Modal>}
      {ticket && <TicketDialog ticket={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}

/** A fazenda do contrato: só o suporte muda o nome, e só ele escolhe qual é. */
function MainFarm({ company }: { company: string }) {
  const [list, setList] = useState<{ id: string; nome: string; principal: boolean }[] | null>(null), [id, setId] = useState(''), [name, setName] = useState(''), [note, setNote] = useState('');
  const load = useCallback(async () => { const { data } = await cloud!.rpc('fazendas_da_empresa', { p_empresa: company }), l = (data ?? []) as { id: string; nome: string; principal: boolean }[], main = l.find((x) => x.principal) ?? l[0]; setList(l); setId(main?.id ?? ''); setName(main?.nome ?? ''); }, [company]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { load(); }, [load]);
  if (!list?.length) return null;
  const now = list.find((x) => x.principal), same = now?.id === id && now.nome === name.trim();
  return <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => { const { error: x } = await cloud!.rpc('principal_mudar', { p_empresa: company, p_fazenda: id, p_nome: name }); if (x) throw new Error(x.message.includes('FAZENDA_NOME') ? 'Nome vazio, ou igual ao de outra fazenda.' : 'Não consegui salvar. Verifique a internet e tente de novo.'); setNote('Salvo.'); }); }}>
    {list.length > 1 && <label>Fazenda principal<select value={id} onChange={(e) => { setId(e.target.value); setName(list.find((x) => x.id === e.target.value)!.nome); setNote(''); }}>{list.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>}
    <label>{list.length > 1 ? 'Nome dela' : 'Nome da fazenda principal'}<input value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setNote(''); }} /></label>
    <p className="full">É a fazenda do contrato. O cliente não muda o nome nem exclui. O login usa a empresa, e não a fazenda.</p>
    {error && <p className="warn full" role="alert">{error}</p>}
    <div className="row"><button className="primary" disabled={busy || same || !name.trim()}>Salvar fazenda principal</button>{note && <span>{note}</span>}</div>
  </form>;
}

const TABS = { cadastro: 'Cadastro', contatos: 'Contatos', sistema: 'Sistema', contrato: 'Contrato', dinheiro: 'Dinheiro', historico: 'Histórico' };
const OWN = { contatos: 'Usuários', historico: 'Auditoria' };
const PAST = { visits: 'Atendimentos', tasks: 'Tarefas', notices: 'Avisos enviados', audit: 'Auditoria' };

function Folder({ ask, dev, card, sizes, tasks, team, stamp, onVisit, money, me, company: c, profiles, plugins, requests, used, bill, reload, onBack }: { /** Pergunta antes, se houver coisa digitada. */ ask: (go: () => void) => void; dev: boolean; card?: Card; sizes: Size[]; tasks: Task[]; team: Profile[]; stamp: number; onVisit: (v: VisitStart) => void; /** Valores e pagamentos: o Desenvolvedor, e quem ele liberar. */ money: boolean; me: User; used: string | null; bill?: Bill; company: Company; profiles: Profile[]; plugins: PluginRow[]; requests: Request[]; reload: () => Promise<void>; onBack: () => void }) {
  const own = c.codigo === 'syncronag';
  const [tab, setTab] = useState<keyof typeof TABS>(own ? 'contatos' : 'cadastro'), [past, setPast] = useState<keyof typeof PAST>('visits'), kit = useContract(c.codigo, money && !own), [blocking, setBlocking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [typed, setTyped] = useState('');
  const [saved, setSaved] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => { if (!own) fetchLogo(c.codigo).then(setLogo, () => {}); }, [c.codigo]);
  const { busy, error, act } = useAction(reload);
  const badge: Partial<Record<keyof typeof TABS, boolean>> = { sistema: requests.some((r) => r.tipo === 'plugin'), contatos: requests.some((r) => r.tipo === 'excluir_perfil'), historico: requests.some((r) => r.tipo === 'selo') };

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => { await access({ acao: 'editar_empresa', empresa: c.codigo, ...v }); setSaved(true); }, 'Cadastro salvo.');
  }

  return <>
    <div className="bar">
      <button className="back" onClick={onBack}><Icon name="back" />Início</button>
      <h2>{own ? 'Equipe de suporte' : c.nome}{c.excluida ? <em>Excluída</em> : !c.ativa ? <em>Bloqueada</em> : !own && card && <em className={`cl-stage s-${card.contrato ? card.etapa || 'ok' : 'none'}`}>{c.teste_ate ? 'Em teste' : stageOf(card)}</em>}{!own && card?.cuida && <small className="cl-care">Cuida: {team.find((p) => p.id === card.cuida)?.nome ?? ''}</small>}</h2>
      {!own && (c.excluida
        ? <button className="primary" disabled={busy} onClick={() => act(() => access({ acao: 'restaurar_empresa', empresa: c.codigo }))}>Restaurar empresa</button>
        : <>
          <button disabled={busy} onClick={() => { if (c.ativa) { setTyped(''); setBlocking(true); } else act(() => access({ acao: 'ativar_empresa', empresa: c.codigo, ativa: true })); }}>{c.ativa ? 'Bloquear' : 'Desbloquear'}</button>
          <button className="danger" disabled={busy} onClick={() => { setTyped(''); setRemoving(true); }}>Excluir</button>
        </>)}
    </div>
    {error && <p className="warn" role="alert">{error}</p>}
    {c.excluida && c.excluir_em && <p className="warn">Todos os dados desta empresa saem do sistema em {dayOf(c.excluir_em)}. Até lá você pode restaurar.</p>}
    {requests.map((r) => <p key={r.id} className="asked"><Icon name="bell" />{requestTitle(r)}. Responda no início.</p>)}
    <div className="tabs" role="tablist" ref={tabStrip}>
      {(Object.keys(own ? OWN : TABS) as (keyof typeof TABS)[]).filter((t) => t !== 'dinheiro' || money).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => ask(() => setTab(t))}>{own ? OWN[t as 'contatos'] : TABS[t]}{badge[t] && <i />}</button>)}
    </div>

    {!own && card && !c.excluida && tab === 'cadastro' && <Todo firm={c} card={card} people={profiles.length} onTab={(t) => ask(() => setTab(t))} />}
    {tab === 'cadastro' && <>
      <form onSubmit={save} onChange={() => setSaved(false)} className="sheet">
        <CompanyFields company={c} />
        <label>Responsável na Diretoria ou Coordenadoria<input name="responsavel" defaultValue={c.responsavel} maxLength={80} /></label>
        <label className="full">Observações internas (o cliente não vê)<textarea name="observacoes" rows={3} maxLength={2000} defaultValue={c.observacoes} /></label>
        <p className="full">Cadastrado em {when(c.criada_em)}. {used ? `Último uso em ${when(used)}.` : 'Ninguém usou ainda.'} Na tela de entrada, a empresa é digitada como <b>{entryName(c)}</b>, mesmo que você mude o nome aqui.</p>
        <div className="row"><button className="primary" disabled={busy}>Salvar informações</button>{saved && !busy && <span>Salvo</span>}</div>
      </form>
      {card && <Origin key={`${card.veio_por}|${card.cuida}`} company={c.codigo} card={card} team={team} reload={reload} />}
      <LogoField company={c.codigo} image={logo} onChange={setLogo} />
    </>}
    {tab === 'contatos' && <>{!own && <Contacts company={c.codigo} firm={c} />}{!own && <h3>Usuários do sistema</h3>}<Users me={me} legacy={c.adm_edita} company={{ codigo: c.codigo, nome: entryName(c) }} profiles={profiles} reload={reload} /></>}
    {tab === 'sistema' && <>
      {!c.excluida && <Trial dev={dev} company={c} reload={reload} />}
      {card && !c.excluida && <SetorSwitch company={c.codigo} card={card} reload={reload} />}
      {!c.excluida && <><WorkWay company={c} reload={reload} /><FarmClock company={c} reload={reload} /></>}
      {card && !c.excluida && <ClientLimits company={c.codigo} name={c.nome} card={card} sizes={sizes} dev={dev} used={used ? when(used) : 'ninguém usou ainda'} />}
      {card && <Usage company={c.codigo} card={card} sizes={sizes} reload={reload} />}
      {!c.excluida && <TvKey company={c.codigo} on={plugins.some((p) => p.plugin === 'tv' && p.status === 'ativo')} reload={reload}><TvsOf company={c.codigo} /></TvKey>}
      {!c.excluida && <MainFarm company={c.codigo} />}
      <details className="cl-more" open={badge.sistema}><summary>Chaves por dentro</summary><p className="cl-note">O setor já liga as certas. Mexa aqui só para um caso especial. O cliente não vê esta lista.</p><CompanyPlugins company={c.codigo} rows={plugins} reload={reload} /></details>
      <details className="cl-more"><summary>Cópias dos mapas</summary><Copies company={c} /></details>
      {dev && <ClientBackup company={c.codigo} name={c.nome} gone={c.excluida} />}
    </>}
    {tab === 'contrato' && card && <ContractTab company={c.codigo} name={c.nome} card={card} sizes={sizes} money={money} dev={dev} kit={kit} reload={reload} />}
    {tab === 'dinheiro' && money && card && <><MoneyTab company={c.codigo} card={card} kit={kit} reload={reload} />{!card.contrato && bill?.vence_em && <details className="cl-more" open><summary>Cobrança antiga, por mês</summary><Billing key={c.codigo} company={c.codigo} bill={bill} reload={reload} /></details>}</>}
    {tab === 'historico' && <>
      {!own && <div className="chips cl-past" role="group" aria-label="O que ver">{(Object.keys(PAST) as (keyof typeof PAST)[]).map((k) => <button key={k} aria-pressed={past === k} onClick={() => ask(() => setPast(k))}>{PAST[k]}</button>)}</div>}
      {!own && past === 'visits' && card && <Visits company={c.codigo} name={c.nome} card={card} since={card.inicio && card.inicio < c.criada_em ? card.inicio : c.criada_em} stamp={stamp} onEdit={(old) => onVisit({ old })} />}
      {!own && past === 'tasks' && <>{tasks.length > 0 ? <Tasks list={tasks} team={team} me={me.id} reload={reload} /> : <p className="empty">Nenhuma tarefa aberta.</p>}{!c.excluida && <TaskForm company={c.codigo} team={team} onDone={reload} />}</>}
      {!own && past === 'notices' && <SentNotices company={c} people={profiles.filter((p) => p.ativo)} />}
      {(own || past === 'audit') && <Audit me={me} company={c} />}
    </>}

    {blocking && <Modal title={`Bloquear ${c.nome}?`} onClose={() => setBlocking(false)}><form onSubmit={(e) => { e.preventDefault(); act(() => access({ acao: 'ativar_empresa', empresa: c.codigo, ativa: false })); setBlocking(false); }}><p>Ninguém da empresa entra enquanto estiver bloqueada. Nada é apagado, e a pintura que já está nos celulares continua chegando.{!dev && ' Só acontece depois que o Desenvolvedor autorizar.'}</p><label>Digite o nome da empresa para confirmar<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus /></label><div className="row"><button className="danger" disabled={busy || code(typed) !== code(c.nome)}>Bloquear empresa</button><button type="button" onClick={() => setBlocking(false)}>Cancelar</button></div></form></Modal>}
    {removing && (
      <Modal title={`Excluir ${c.nome}?`} onClose={() => setRemoving(false)}>
        <form onSubmit={(e) => { e.preventDefault(); act(() => access({ acao: 'excluir_empresa', empresa: c.codigo })); setRemoving(false); }}>
          <p>Todos os usuários perdem o acesso agora. Mapas, usuários e auditoria saem do sistema em 30 dias. Até lá você pode restaurar.</p>
          <TvsOf company={c.codigo} />
          <label>Digite o nome da empresa para confirmar<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus /></label>
          <div className="row"><button className="danger" disabled={busy || code(typed) !== code(c.nome)}>Excluir empresa</button><button type="button" onClick={() => setRemoving(false)}>Cancelar</button></div>
        </form>
      </Modal>
    )}
  </>;
}

function SentNotices({ company, people }: { company: Company; people: Profile[] }) {
  const [list, setList] = useState<Sent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const blank = { titulo: '', texto: '', para: 'TODOS', categoria: 'geral' };
  const [draft, setDraft] = useState(blank);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('avisos').select('id,titulo,texto,para,categoria,por_nome,em,avisos_lidos(usuario)').eq('empresa', company.codigo).order('em', { ascending: false }).limit(100);
    setFailed(!!error);
    if (data) setList(data as Sent[]);
  }, [company.codigo]);
  useEffect(() => { load(); }, [load]);
  const { busy, error, act } = useAction(load);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setDraft({ ...draft, [k]: e.target.value });
  const audience = (n: Sent) => people.filter((p) => n.para === 'TODOS' || p.papel === 'ADM').length;
  return <>
    {!company.excluida && (
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => { await access({ acao: 'enviar_aviso', empresa: company.codigo, ...draft }); setDraft(blank); }, 'Aviso enviado.'); }}>
        <div className="full chips" role="group" aria-label="Modelos prontos">{MODELS.map(({ label, ...m }) => <button key={label} type="button" onClick={() => setDraft(m)}>{label}</button>)}</div>
        <label>Assunto<select value={draft.categoria} onChange={set('categoria')}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Para<select value={draft.para} onChange={set('para')}><option value="TODOS">Todas as pessoas</option><option value="ADM">Só Diretoria e Coordenadoria</option></select></label>
        <label className="full">Título<input value={draft.titulo} onChange={set('titulo')} maxLength={100} required /></label>
        <label className="full">Mensagem<textarea value={draft.texto} onChange={set('texto')} rows={3} maxLength={2000} required /></label>
        <div className="row"><button className="primary" disabled={busy}>Enviar notificação</button></div>
      </form>
    )}
    {error && <p className="warn" role="alert">{error}</p>}{!error && failed && <Failed onRetry={load} />}
    {list && (list.length ? <ul className="log">{list.map((n) => <li key={n.id}><time dateTime={n.em}>{when(n.em)}</time><div><b>{n.titulo}</b><p>{n.texto}</p><span>{CATEGORY[n.categoria]}. {n.para === 'ADM' ? 'Só Diretoria e Coordenadoria' : 'Todas as pessoas'}, lida por {n.avisos_lidos.length} de {Math.max(audience(n), n.avisos_lidos.length)}</span></div></li>)}</ul> : <p className="empty">Nenhuma notificação enviada.</p>)}
  </>;
}

/** A hora da fazenda. Sai do estado, e o suporte troca quando a fazenda fica na divisa. */
function FarmClock({ company: c, reload }: { company: Company; reload: () => Promise<void> }) {
  const own = zoneByState(c.uf), { busy, error, act } = useAction(reload), used = ZONES.find((z) => z.id === (c.fuso || own))!;
  return (
    <section className="work-way"><h3>Horário da fazenda</h3>
      <label>Que horas são lá<select value={c.fuso ?? ''} disabled={busy} onChange={(e) => { const v = e.target.value; act(async () => { const { error: x } = await cloud!.rpc('definir_fuso', { p_empresa: c.codigo, p_fuso: v }); if (x) throw new Error('Não consegui trocar. Tente de novo.'); }, 'Horário da fazenda trocado.'); }}>
        <option value="">Pelo estado{c.uf ? `, ${c.uf}` : ''}: {ZONES.find((z) => z.id === own)!.name.replace(/^H/, 'h')}</option>{ZONES.map((z) => <option key={z.id} value={z.id}>{z.name}: {z.where}</option>)}</select></label>
      <p className="hint">Vale para atraso, horário de trabalho e virada do dia.{used.id !== 'America/Sao_Paulo' && ` Em relação a Brasília: ${used.name}.`}{!c.uf && !c.fuso && ' A ficha está sem o estado: por enquanto vale o horário de Brasília.'}</p>
      {error && <p className="warn" role="alert">{error}</p>}
    </section>
  );
}

/** Como o cliente trabalha. Na Lista o operador tem autonomia, e o dono precisa saber. */
function WorkWay({ company: c, reload }: { company: Company; reload: () => Promise<void> }) {
  const now = c.jeito ?? 'cronograma', [pick, setPick] = useState(now), [aware, setAware] = useState(false), { busy, error, act } = useAction(reload);
  return (
    <section className="work-way"><h3>Jeito de trabalhar</h3>
      <div className="switch" role="radiogroup" aria-label="Jeito de trabalhar">{([['cronograma', 'Cronograma'], ['lista', 'Lista de serviços']] as const).map(([id, name]) => <button key={id} role="radio" aria-checked={pick === id} onClick={() => { setPick(id); setAware(false); }}>{name}</button>)}</div>
      <p className="hint">{pick === 'lista' ? 'O Escritório ou a chefia escreve o que precisa ser feito. O operador encerra, e abre a própria OS quando surge outra coisa. Conta por dia, sem hora.' : 'O Escritório programa cada serviço por dia, com data, máquina e horas.'}</p>
      {pick !== now && pick === 'lista' && <label className="check"><input type="checkbox" checked={aware} onChange={(e) => setAware(e.target.checked)} />O dono da empresa está ciente: o operador abre e encerra ordens sem pedir</label>}
      {error && <p className="warn" role="alert">{error}</p>}
      {pick !== now && <div className="row"><button className="primary" disabled={busy || (pick === 'lista' && !aware)} onClick={() => act(async () => { const { error: e } = await cloud!.rpc('definir_jeito', { p_empresa: c.codigo, p_jeito: pick }); if (e) throw new Error('Não consegui trocar. Tente de novo.'); }, 'Jeito de trabalhar trocado.')}>Trocar para {pick === 'lista' ? 'Lista de serviços' : 'Cronograma'}</button><span className="solo-soft">Nada do que já foi feito se perde.</span></div>}
    </section>
  );
}
