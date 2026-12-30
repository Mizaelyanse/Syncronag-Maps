import { CodeDuty } from './CodeDuty';
import { Permits, usePermits } from './Permits';
import { TvsOf } from './TvsOf';
import { Relatos, useRelatos } from './Relatos';
import { Brand } from './Brand';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { cloud, every } from './cloud';
import { access, code, type User } from './session';
import { Modal, PROFILE_COLUMNS, TicketDialog, useAction, Users, values, type Profile, type Ticket } from './Access';
import { Audit } from './Audit';
import { when } from './auditLog';
import { Billing, billText, daysLate, type Bill } from './Billing';
import { Copies } from './Copies';
import { ErrorsDialog } from './Errors';
import { Icon } from './Icon';
import { fetchLogo, LogoField } from './logo';
import { Recoveries, useRecoveries } from './Recover';
import { AskAlerts } from './servico/alerts';
import { Threats, useThreats } from './Security';
import { Leads, Trial, trialText, useLeads, type Lead } from './Leads';
import { Inbox, requestTitle, type Request, useRequests } from './Inbox';
import { MyAccount, SideMenu } from './Menu';
import { CompanyFields, NewCompany } from './NewCompany';
import { CATEGORY } from './Notices';
import { PhonesDialog, PhoneTip, usePhones } from './Phone';
import { CompanyPlugins, type PluginRow } from './Plugins';
import { KeyDialog, keyDue, KeyTip, useSatelliteKey } from './SatelliteKey';
import { TermsDialog } from './Terms';

type Company = {
  codigo: string; nome: string; responsavel: string; proprietario: string; telefone: string; email: string; cnpj: string; endereco: string; cidade: string; uf: string;
  observacoes: string; ativa: boolean; excluida: boolean; excluir_em: string | null; criada_em: string; adm_edita: boolean; /** Por data, no cronograma, ou pela Lista de serviços. */ jeito?: 'cronograma' | 'lista'; /** Último dia do teste. Vazio é cliente. */ teste_ate: string | null;
};
type Sent = { id: string; titulo: string; texto: string; para: string; categoria: string; por_nome: string; em: string; avisos_lidos: { usuario: string }[] };

/** Nome para digitar na entrada. Depois de renomear a empresa, o de entrada continua o original. */
const entryName = (c: Company) => (code(c.nome) === c.codigo ? c.nome : c.codigo);
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
/** Para a busca ignorar acento, ponto, barra e traço. */
const flat = (v: string) => code(v).replace(/-/g, '');

const FILTERS = { all: 'Todas', on: 'Ativas', trial: 'Em teste', idle: 'Paradas', late: 'Em atraso', off: 'Bloqueadas', gone: 'Excluídas' };
/** Dias sem ninguém da empresa usar o sistema para ela contar como parada. */
const IDLE = 30;

export function SupportScreen({ me, onSignOut, onPassword, onAccount }: { me: User; onSignOut: () => Promise<void>; onPassword: () => void; onAccount: () => void }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [plugins, setPlugins] = useState<PluginRow[]>([]);
  /** Último uso de cada empresa. `null` enquanto não se sabe. */
  const [used, setUsed] = useState<Record<string, string | null> | null>(null);
  const [bills, setBills] = useState<Record<string, Bill>>({});
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState<'home' | 'new' | { codigo: string }>('home');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [panel, setPanel] = useState<'menu' | 'account' | 'phones' | 'errors' | 'terms' | 'satellite' | 'exit' | null>(null);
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

  const loadAll = useCallback(async () => {
    cloud!.from('financeiro').select('empresa,plano,valor,periodo,vence_em,avisar,dias').then(({ data }) => { if (data) setBills(Object.fromEntries((data as Bill[]).map((b) => [b.empresa, b]))); });
    cloud!.rpc('uso_das_empresas').then(({ data }) => { if (data) setUsed(Object.fromEntries((data as { empresa: string; ultimo: string | null }[]).map((u) => [u.empresa, u.ultimo]))); });
    const [c, p, g] = await Promise.all([cloud!.from('empresas').select('*').order('nome'), every<Profile>((from, to) => cloud!.from('perfis').select(PROFILE_COLUMNS).order('nome').order('id').range(from, to)), cloud!.from('plugins').select('empresa,plugin,status,pedido_por')]);
    if (g.data) setPlugins(g.data as PluginRow[]);
    setFailed(!!(c.error || !p || g.error));
    if (c.data && p) { setCompanies(c.data as Company[]); setProfiles(p); }
  }, []);
  const reload = useCallback(async () => { await Promise.all([loadAll(), loadRequests(), loadRecoveries(), loadLeads()]); }, []);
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
  const idle = (c: Company) => !!used && c.ativa && Date.now() - Date.parse(used[c.codigo] ?? c.criada_em) > IDLE * 864e5;
  const inFilter = (c: Company, f: keyof typeof FILTERS) => (f === 'gone' ? c.excluida : !c.excluida && (f === 'all' || (f === 'trial' ? c.ativa && !!c.teste_ate : f === 'idle' ? idle(c) : f === 'late' ? (daysLate(bills[c.codigo]) ?? 0) > 0 : (f === 'on') === c.ativa)));
  const countOf = (f: keyof typeof FILTERS) => clients.filter((c) => inFilter(c, f)).length;
  const peopleOf = (codigo: string) => profiles.filter((p) => p.empresa === codigo);
  const asked = (codigo: string) => requests?.filter((r) => r.empresa === codigo && r.status === 'aberto').length ?? 0;
  const terms = query.trim().split(/\s+/).map(flat).filter(Boolean);
  const shown = clients.filter((c) => inFilter(c, filter)).filter((c) => {
    const text = flat([c.nome, c.cnpj, c.proprietario, c.responsavel, c.telefone, c.email, c.cidade, c.uf, ...peopleOf(c.codigo).flatMap((p) => [p.nome, p.login])].join(' '));
    return terms.every((t) => text.includes(t));
  });
  const go = (p: typeof page, from: Lead | null = null) => { setLead(from); setPage(p); document.querySelector('.support')?.scrollTo(0, 0); };

  return (
    <div className="support">
      <header>
        <button className="burger" aria-label="Abrir menu" onClick={() => setPanel('menu')}><Icon name="menu" /></button>
        <Brand size={30} />
        <h1><span>Syncronag Maps, </span>suporte</h1>
        <span className="who">{me.nome}</span>
        <button className="top-key" aria-label="Trocar senha" onClick={onPassword}><Icon name="key" /><span>Trocar senha</span></button>
        <button className="bell" aria-label={bellCount ? `Notificações, ${bellCount} pendentes` : 'Notificações'} onClick={() => go('home')}><Icon name="bell" />{bellCount > 0 && <i>{bellCount}</i>}</button>
      </header>
      <main>
        {failed && <p className="warn">Não consegui carregar. Verifique a internet. <button onClick={reload}>Tentar de novo</button></p>}
        {error && <p className="warn" role="alert">{error}</p>}
        {sent && <p className="done" role="status">Pedido enviado ao Desenvolvedor: {sent}. Acontece quando ele autorizar. <button onClick={() => setSent('')}>Entendi</button></p>}
        <CodeDuty user={me} />
        {page === 'home' && <PhoneTip phones={phones} onOpen={() => setPanel('phones')} />}
        {page === 'home' && <AskAlerts security />}
        {page === 'home' && <Threats list={threats.list} names={names} onOpen={(codigo) => go({ codigo })} onDismiss={threats.dismiss} />}
        {page === 'home' && dev && <KeyTip state={satKey} onOpen={() => setPanel('satellite')} />}

        {page === 'new' ? <>
          <div className="bar"><button className="back" onClick={() => go('home')}><Icon name="back" />Início</button><h2>Nova empresa</h2></div>
          <NewCompany key={lead?.id} lead={lead} onCancel={() => go('home')} onDone={(codigo, t) => { setTicket(t); reload().then(() => go({ codigo })); }} />
        </> : current ? (
          <Folder key={current.codigo} money={money} me={me} company={current} requests={(requests ?? []).filter((r) => r.empresa === current.codigo && r.status === 'aberto')} plugins={plugins.filter((g) => g.empresa === current.codigo)} profiles={peopleOf(current.codigo)} reload={reload} used={used?.[current.codigo] ?? null} bill={bills[current.codigo]} onBack={() => go('home')} />
        ) : companies && <>
          <ul className="tiles" aria-label="Situação dos clientes">
            {([['on', countOf('on'), 'empresas ativas'], [null, openCount, openCount === 1 ? 'pedido aberto' : 'pedidos abertos'], ['off', countOf('off'), 'bloqueadas'], ['idle', used ? countOf('idle') : '…', `sem uso há ${IDLE} dias`]] as const).map(([f, n, label]) => (
              <li key={label}><button onClick={() => { if (f) { setFilter(f); setQuery(''); } document.querySelector(f ? '.lookup' : '.inbox:not(.threats)')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><b>{n}</b><span>{label}</span></button></li>
            ))}
          </ul>
          {requests && <Inbox phones={Object.fromEntries(all.map((c) => [c.codigo, c.telefone ?? '']))} extra={{ open: lost.length + fresh.length + unread.length + waiting.length, done: permits.list.length - waiting.length + recoveries.length - lost.length + leads.length - fresh.length + relatos.list.length - unread.length, show: (history) => <><Permits dev={dev} list={history ? permits.list.filter((p) => p.status !== 'aberto') : waiting} reload={async () => { await Promise.all([permits.load(), reload()]); }} /><Relatos me={me} names={names} list={history ? relatos.list.filter((r) => r.visto_em) : unread} reload={relatos.load} /><Leads list={history ? leads.filter((l) => l.status !== 'aberto') : fresh} reload={reload} onCreate={(l) => go('new', l)} /><Recoveries list={history ? recoveries.filter((r) => r.status !== 'aberto') : lost} companies={all.filter((c) => !c.excluida)} profiles={profiles} entryName={(codigo) => { const c = all.find((x) => x.codigo === codigo); return c ? entryName(c) : codigo; }} reload={reload} onOpen={(codigo) => go({ codigo })} /></> }} list={requests} names={names} reload={reload} onOpen={(codigo) => go({ codigo })} />}
          <section aria-label="Empresas">
            <div className="bar"><h2>Empresas</h2><button className="primary" onClick={() => go('new')}>Nova empresa</button></div>
            <div className="lookup">
              <label><Icon name="search" /><input type="search" aria-label="Buscar empresa" placeholder="Nome, CNPJ, proprietário, telefone, cidade ou pessoa" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
              <div className="chips" role="group" aria-label="Situação">
                {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{FILTERS[f]} <span>{clients.filter((c) => inFilter(c, f)).length}</span></button>)}
              </div>
            </div>
            {shown.length ? (
              <ul className="folders">
                {shown.map((c) => {
                  const n = peopleOf(c.codigo).length, open = asked(c.codigo);
                  return (
                    <li key={c.codigo}><button className={!c.ativa || c.excluida ? 'folder off' : 'folder'} onClick={() => go({ codigo: c.codigo })}>
                      {open > 0 && <i>{open === 1 ? '1 pedido' : `${open} pedidos`}</i>}
                      <b>{c.nome}</b>
                      <span>{c.proprietario || c.responsavel || 'Sem responsável'}</span>
                      <span>{[c.cidade && `${c.cidade}${c.uf ? `, ${c.uf}` : ''}`, `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`].filter(Boolean).join(' · ')}</span>
                      {!c.excluida && (daysLate(bills[c.codigo]) ?? 0) > 0 && <span>{billText(bills[c.codigo])}</span>}
                      {c.excluida ? <span>Excluída{c.excluir_em && `, sai em ${dayOf(c.excluir_em)}`}</span> : !c.ativa && <span>Bloqueada</span>}
                      {!c.excluida && c.teste_ate && <span>{trialText(c)}</span>}
                    </button></li>
                  );
                })}
              </ul>
            ) : <p className="empty">{query ? 'Nenhuma empresa com esses dados.' : filter === 'all' ? 'Nenhuma empresa ainda. Comece em Nova empresa.' : 'Nenhuma empresa nesta situação.'}</p>}
          </section>
        </>}
      </main>
      {panel === 'menu' && <SideMenu user={me} onClose={() => setPanel(null)} items={[
        { icon: 'bell', label: 'Início e notificações', run: () => go('home'), count: bellCount },
        { icon: 'file', label: 'Nova empresa', run: () => go('new') },
        { icon: 'users', label: 'Equipe de suporte', run: () => go({ codigo: 'syncronag' }) },
        { icon: 'lock', label: 'Conferir documento', run: () => { location.href = './?selo='; } },
        'line',
        { icon: 'user', label: 'Minha conta', run: () => setPanel('account') },
        { icon: 'key', label: 'Trocar senha', run: onPassword },
        { icon: 'phone', label: 'Código no celular', run: () => setPanel('phones') },
        ...(dev ? [{ icon: 'map', label: 'Chave do satélite', run: () => setPanel('satellite') }, { icon: 'tool', label: 'Erros do sistema', run: () => setPanel('errors') }] as const : []),
        { icon: 'audit', label: 'Termos e privacidade', run: () => setPanel('terms') },
        { icon: 'exit', label: 'Sair', run: () => setPanel('exit') },
      ]} />}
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

const TABS = { info: 'Informações', users: 'Usuários', plugins: 'Plugins', notices: 'Notificações', billing: 'Financeiro', copies: 'Cópias', audit: 'Auditoria' };

function Folder({ money, me, company: c, profiles, plugins, requests, used, bill, reload, onBack }: { /** Valores e pagamentos: o Desenvolvedor, e quem ele liberar. */ money: boolean; me: User; used: string | null; bill?: Bill; company: Company; profiles: Profile[]; plugins: PluginRow[]; requests: Request[]; reload: () => Promise<void>; onBack: () => void }) {
  const own = c.codigo === 'syncronag';
  const [tab, setTab] = useState<keyof typeof TABS>(own ? 'users' : 'info');
  const [removing, setRemoving] = useState(false);
  const [typed, setTyped] = useState('');
  const [saved, setSaved] = useState(false);
  const [logo, setLogo] = useState<string | null>(null);
  useEffect(() => { if (!own) fetchLogo(c.codigo).then(setLogo, () => {}); }, [c.codigo]);
  const { busy, error, act } = useAction(reload);
  const badge: Partial<Record<keyof typeof TABS, boolean>> = { plugins: requests.some((r) => r.tipo === 'plugin'), users: requests.some((r) => r.tipo === 'excluir_perfil'), audit: requests.some((r) => r.tipo === 'selo') };

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => { await access({ acao: 'editar_empresa', empresa: c.codigo, ...v }); setSaved(true); });
  }

  return <>
    <div className="bar">
      <button className="back" onClick={onBack}><Icon name="back" />Início</button>
      <h2>{own ? 'Equipe de suporte' : c.nome}{c.excluida ? <em>Excluída</em> : !c.ativa && <em>Bloqueada</em>}</h2>
      {!own && (c.excluida
        ? <button className="primary" disabled={busy} onClick={() => act(() => access({ acao: 'restaurar_empresa', empresa: c.codigo }))}>Restaurar empresa</button>
        : <>
          <button disabled={busy} onClick={() => act(() => access({ acao: 'ativar_empresa', empresa: c.codigo, ativa: !c.ativa }))}>{c.ativa ? 'Bloquear' : 'Desbloquear'}</button>
          <button className="danger" disabled={busy} onClick={() => { setTyped(''); setRemoving(true); }}>Excluir</button>
        </>)}
    </div>
    {error && <p className="warn" role="alert">{error}</p>}
    {c.excluida && c.excluir_em && <p className="warn">Todos os dados desta empresa saem do sistema em {dayOf(c.excluir_em)}. Até lá você pode restaurar.</p>}
    {requests.map((r) => <p key={r.id} className="asked"><Icon name="bell" />{requestTitle(r)}. Responda no início.</p>)}
    <div className="tabs" role="tablist">
      {(Object.keys(TABS) as (keyof typeof TABS)[]).filter((t) => (!own || t === 'users' || t === 'audit') && (t !== 'billing' || money)).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TABS[t]}{badge[t] && <i />}</button>)}
    </div>

    {tab === 'info' && !c.excluida && <Trial company={c} reload={reload} />}
    {tab === 'info' && !own && !c.excluida && <WorkWay company={c} reload={reload} />}
    {tab === 'info' && !own && !c.excluida && <MainFarm company={c.codigo} />}
    {tab === 'info' && <LogoField company={c.codigo} image={logo} onChange={setLogo} />}
    {tab === 'info' && (
      <form onSubmit={save} onChange={() => setSaved(false)} className="sheet">
        <CompanyFields company={c} />
        <label>Responsável na Diretoria ou Coordenadoria<input name="responsavel" defaultValue={c.responsavel} maxLength={80} /></label>
        <label className="full">Observações internas (o cliente não vê)<textarea name="observacoes" rows={3} maxLength={2000} defaultValue={c.observacoes} /></label>
        <p className="full">Cliente desde {when(c.criada_em)}. {used ? `Último uso em ${when(used)}.` : 'Ninguém usou ainda.'} Na tela de entrada, a empresa é digitada como <b>{entryName(c)}</b>, mesmo que você mude o nome aqui.</p>
        <div className="row"><button className="primary" disabled={busy}>Salvar informações</button>{saved && !busy && <span>Salvo</span>}</div>
      </form>
    )}
    {tab === 'users' && <Users me={me} legacy={c.adm_edita} company={{ codigo: c.codigo, nome: entryName(c) }} profiles={profiles} reload={reload} />}
    {tab === 'plugins' && <CompanyPlugins company={c.codigo} rows={plugins} reload={reload} />}
    {tab === 'notices' && <SentNotices company={c} people={profiles.filter((p) => p.ativo)} />}
    {tab === 'billing' && <Billing key={c.codigo} company={c.codigo} bill={bill} reload={reload} />}
    {tab === 'copies' && <Copies company={c} />}
    {tab === 'audit' && <Audit me={me} company={c} />}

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

const MODELS: { label: string; categoria: string; para: string; titulo: string; texto: string }[] = [
  { label: 'Pagamento em atraso', categoria: 'pagamento', para: 'ADM', titulo: 'Pagamento em atraso', texto: 'Identificamos um pagamento em aberto da sua empresa. Regularize para evitar o bloqueio do acesso. Se já pagou, desconsidere este aviso.' },
  { label: 'Vencimento próximo', categoria: 'pagamento', para: 'ADM', titulo: 'Sua mensalidade vence em breve', texto: 'A mensalidade do Syncronag Maps vence nos próximos dias. Qualquer dúvida, fale com o suporte.' },
  { label: 'Manutenção', categoria: 'manutencao', para: 'TODOS', titulo: 'Manutenção programada', texto: 'O sistema ficará fora do ar em __/__, das __h às __h, para manutenção. Os mapas continuam abrindo no celular sem internet.' },
];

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
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => { await access({ acao: 'enviar_aviso', empresa: company.codigo, ...draft }); setDraft(blank); }); }}>
        <div className="full chips" role="group" aria-label="Modelos prontos">{MODELS.map(({ label, ...m }) => <button key={label} type="button" onClick={() => setDraft(m)}>{label}</button>)}</div>
        <label>Assunto<select value={draft.categoria} onChange={set('categoria')}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Para<select value={draft.para} onChange={set('para')}><option value="TODOS">Todas as pessoas</option><option value="ADM">Só Diretoria e Coordenadoria</option></select></label>
        <label className="full">Título<input value={draft.titulo} onChange={set('titulo')} maxLength={100} required /></label>
        <label className="full">Mensagem<textarea value={draft.texto} onChange={set('texto')} rows={3} maxLength={2000} required /></label>
        <div className="row"><button className="primary" disabled={busy}>Enviar notificação</button></div>
      </form>
    )}
    {(error || failed) && <p className="warn" role="alert">{error || 'Não consegui carregar. Verifique a internet.'}</p>}
    {list && (list.length ? <ul className="log">{list.map((n) => <li key={n.id}><time dateTime={n.em}>{when(n.em)}</time><div><b>{n.titulo}</b><p>{n.texto}</p><span>{CATEGORY[n.categoria]}. {n.para === 'ADM' ? 'Só Diretoria e Coordenadoria' : 'Todas as pessoas'}, lida por {n.avisos_lidos.length} de {Math.max(audience(n), n.avisos_lidos.length)}</span></div></li>)}</ul> : <p className="empty">Nenhuma notificação enviada.</p>)}
  </>;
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
      {pick !== now && <div className="row"><button className="primary" disabled={busy || (pick === 'lista' && !aware)} onClick={() => act(async () => { const { error: e } = await cloud!.rpc('definir_jeito', { p_empresa: c.codigo, p_jeito: pick }); if (e) throw new Error('Não consegui trocar. Tente de novo.'); })}>Trocar para {pick === 'lista' ? 'Lista de serviços' : 'Cronograma'}</button><span className="solo-soft">Nada do que já foi feito se perde.</span></div>}
    </section>
  );
}
