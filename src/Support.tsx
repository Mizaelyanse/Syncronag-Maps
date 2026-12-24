import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { cloud } from './cloud';
import { access, code, type User } from './session';
import { Modal, newPassword, TicketDialog, useAction, Users, values, type Profile, type Ticket } from './Access';
import { Audit, when } from './Audit';
import { Icon } from './Icon';
import { TermsDialog } from './Terms';
import { MyAccount, SideMenu } from './Menu';
import { CompanyPlugins, type PluginRow } from './Plugins';

type Company = { codigo: string; nome: string; responsavel: string; cargo: string; telefone: string; email: string; cnpj: string; observacoes: string; ativa: boolean; excluida: boolean; criada_em: string };
type Sent = { id: string; titulo: string; texto: string; para: string; por_nome: string; em: string; avisos_lidos: { usuario: string }[] };

/** Nome para digitar na entrada. Depois de renomear a empresa, o de entrada continua o original. */
const entryName = (c: Company) => (code(c.nome) === c.codigo ? c.nome : c.codigo);

export function SupportScreen({ me, onSignOut, onPassword, onAccount }: { me: User; onSignOut: () => Promise<void>; onPassword: () => void; onAccount: () => void }) {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [plugins, setPlugins] = useState<PluginRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [page, setPage] = useState<'list' | 'new' | { codigo: string }>('list');
  const [query, setQuery] = useState('');
  const [trash, setTrash] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'account' | 'terms' | 'exit' | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);

  const reload = useCallback(async () => {
    const [c, p, g] = await Promise.all([cloud!.from('empresas').select('*').order('nome'), cloud!.from('perfis').select('id,empresa,login,nome,papel,ativo').order('papel').order('nome'), cloud!.from('plugins').select('empresa,plugin,status,pedido_por')]);
    if (g.data) setPlugins(g.data as PluginRow[]);
    setFailed(!!(c.error || p.error || g.error));
    if (c.data && p.data) { setCompanies(c.data); setProfiles(p.data as Profile[]); }
  }, []);
  useEffect(() => {
    reload();
    const every = setInterval(() => { if (document.visibilityState === 'visible') reload(); }, 60000); // pedidos de plugin
    return () => clearInterval(every);
  }, []);
  const { busy, error, act } = useAction(reload);

  const current = typeof page === 'object' ? companies?.find((c) => c.codigo === page.codigo) : undefined;
  const all = companies ?? [];
  const asked = (codigo: string) => plugins.filter((g) => g.empresa === codigo && g.status === 'pedido').length;
  const gone = all.filter((c) => c.excluida).length;
  const shown = all.filter((c) => c.excluida === trash && code(c.nome).includes(code(query)));

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { login, senha, ...v } = values(e);
    act(async () => {
      const r = await access({ acao: 'criar_empresa', ...v, adm: { nome: v.responsavel, login, senha } });
      setTicket({ empresa: v.nome.trim(), login: r.login, senha });
      setPage({ codigo: r.empresa });
    });
  }

  return (
    <div className="support">
      <header>
        <button className="burger" aria-label="Abrir menu" onClick={() => setPanel('menu')}><Icon name="menu" /></button>
        <img src="./icon.svg" alt="" width="30" height="30" />
        <h1>Syncronag Maps, suporte</h1>
        <span className="who">{me.nome}</span>
      </header>
      <main>
        {failed && <p className="warn">Não consegui carregar. Verifique a internet. <button onClick={reload}>Tentar de novo</button></p>}
        {error && <p className="warn" role="alert">{error}</p>}

        {page === 'new' ? <>
          <div className="bar"><button className="back" onClick={() => setPage('list')}><Icon name="back" />Empresas</button><h2>Nova empresa</h2></div>
          <form onSubmit={add} className="sheet">
            <label>Nome da empresa<input name="nome" maxLength={80} required autoFocus /></label>
            <label>CNPJ ou CPF<input name="cnpj" maxLength={20} /></label>
            <label>Responsável (administrador)<input name="responsavel" maxLength={80} required /></label>
            <label>Cargo<input name="cargo" maxLength={60} /></label>
            <label>Telefone<input name="telefone" type="tel" maxLength={30} /></label>
            <label>E-mail<input name="email" type="email" maxLength={120} /></label>
            <label>Usuário do administrador<input name="login" maxLength={40} autoCapitalize="none" autoComplete="off" required /></label>
            <label>Senha inicial<input name="senha" defaultValue={newPassword()} minLength={8} maxLength={72} autoComplete="off" required /></label>
            <div className="row"><button className="primary" disabled={busy}>Liberar empresa</button><button type="button" onClick={() => setPage('list')}>Cancelar</button></div>
          </form>
        </> : current ? (
          <Folder key={current.codigo} me={me} company={current} plugins={plugins.filter((g) => g.empresa === current.codigo)} profiles={profiles.filter((p) => p.empresa === current.codigo)} reload={reload} onBack={() => setPage('list')} />
        ) : companies && <>
          <div className="bar">
            <h2>{trash ? 'Empresas excluídas' : 'Empresas'}</h2>
            <input aria-label="Buscar empresa" placeholder="Buscar empresa" value={query} onChange={(e) => setQuery(e.target.value)} />
            {(gone > 0 || trash) && <button onClick={() => setTrash(!trash)}>{trash ? 'Ver ativas' : `Excluídas (${gone})`}</button>}
            <button className="primary" onClick={() => setPage('new')}>Nova empresa</button>
          </div>
          {shown.length ? (
            <ul className="folders">
              {shown.map((c) => {
                const n = profiles.filter((p) => p.empresa === c.codigo).length;
                const own = c.codigo === 'syncronag';
                return (
                  <li key={c.codigo}><button className={own ? 'folder own' : !c.ativa || c.excluida ? 'folder off' : 'folder'} onClick={() => setPage({ codigo: c.codigo })}>
                    {asked(c.codigo) > 0 && <i>{asked(c.codigo) === 1 ? 'Pediu um plugin' : `Pediu ${asked(c.codigo)} plugins`}</i>}
                    <b>{own ? 'Equipe de suporte' : c.nome}</b>
                    <span>{own ? 'Syncronag' : c.responsavel || 'Sem responsável'}</span>
                    <span>{n} {n === 1 ? 'usuário' : 'usuários'}{c.excluida ? ', excluída' : c.ativa ? '' : ', bloqueada'}</span>
                  </button></li>
                );
              })}
            </ul>
          ) : <p className="empty">{trash ? 'Nenhuma empresa excluída.' : 'Nenhuma empresa encontrada.'}</p>}
        </>}
      </main>
      {panel === 'menu' && <SideMenu user={me} onClose={() => setPanel(null)} items={[
        { icon: 'file', label: 'Empresas', run: () => { setTrash(false); setPage('list'); } },
        { icon: 'users', label: 'Equipe de suporte', run: () => setPage({ codigo: 'syncronag' }) },
        'line',
        { icon: 'user', label: 'Minha conta', run: () => setPanel('account') },
        { icon: 'key', label: 'Trocar senha', run: onPassword },
        { icon: 'audit', label: 'Termos e privacidade', run: () => setPanel('terms') },
        { icon: 'exit', label: 'Sair', run: () => setPanel('exit') },
      ]} />}
      {panel === 'account' && <MyAccount user={me} onPassword={() => { setPanel(null); onPassword(); }} onSaved={() => { onAccount(); reload(); }} onClose={() => setPanel(null)} />}
      {panel === 'terms' && <TermsDialog onClose={() => setPanel(null)} />}
      {panel === 'exit' && <Modal title="Sair da conta?" onClose={() => setPanel(null)}><div className="row"><button className="primary" onClick={() => { setPanel(null); act(onSignOut); }}>Sair</button><button onClick={() => setPanel(null)}>Cancelar</button></div></Modal>}
      {ticket && <TicketDialog ticket={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}

const TABS = { info: 'Informações', users: 'Usuários', plugins: 'Plugins', notices: 'Notificações', audit: 'Auditoria' };

function Folder({ me, company: c, profiles, plugins, reload, onBack }: { me: User; company: Company; profiles: Profile[]; plugins: PluginRow[]; reload: () => Promise<void>; onBack: () => void }) {
  const own = c.codigo === 'syncronag';
  const [tab, setTab] = useState<keyof typeof TABS>(own ? 'users' : 'info');
  const [removing, setRemoving] = useState(false);
  const [typed, setTyped] = useState('');
  const [saved, setSaved] = useState(false);
  const { busy, error, act } = useAction(reload);

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => { await access({ acao: 'editar_empresa', empresa: c.codigo, ...v }); setSaved(true); });
  }
  const field = (name: 'nome' | 'cnpj' | 'responsavel' | 'cargo' | 'telefone' | 'email', label: string, max: number) => <label>{label}<input name={name} defaultValue={c[name]} maxLength={max} required={name === 'nome'} /></label>;

  return <>
    <div className="bar">
      <button className="back" onClick={onBack}><Icon name="back" />Empresas</button>
      <h2>{own ? 'Equipe de suporte' : c.nome}{c.excluida ? <em>Excluída</em> : !c.ativa && <em>Bloqueada</em>}</h2>
      {!own && (c.excluida
        ? <button className="primary" disabled={busy} onClick={() => act(() => access({ acao: 'restaurar_empresa', empresa: c.codigo }))}>Restaurar empresa</button>
        : <>
          <button disabled={busy} onClick={() => act(() => access({ acao: 'ativar_empresa', empresa: c.codigo, ativa: !c.ativa }))}>{c.ativa ? 'Bloquear' : 'Desbloquear'}</button>
          <button className="danger" disabled={busy} onClick={() => { setTyped(''); setRemoving(true); }}>Excluir</button>
        </>)}
    </div>
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="tabs" role="tablist">
      {(Object.keys(TABS) as (keyof typeof TABS)[]).filter((t) => !own || t === 'users' || t === 'audit').map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TABS[t]}{t === 'plugins' && plugins.some((g) => g.status === 'pedido') && <i />}</button>)}
    </div>

    {tab === 'info' && (
      <form onSubmit={save} onChange={() => setSaved(false)} className="sheet">
        {field('nome', 'Nome da empresa', 80)}
        {field('cnpj', 'CNPJ ou CPF', 20)}
        {field('responsavel', 'Responsável', 80)}
        {field('cargo', 'Cargo', 60)}
        {field('telefone', 'Telefone', 30)}
        {field('email', 'E-mail', 120)}
        <label className="full">Observações internas (o cliente não vê)<textarea name="observacoes" rows={3} maxLength={2000} defaultValue={c.observacoes} /></label>
        <p className="full">Cliente desde {when(c.criada_em)}. Na tela de entrada, a empresa é digitada como <b>{entryName(c)}</b>, mesmo que você mude o nome aqui.</p>
        <div className="row"><button className="primary" disabled={busy}>Salvar informações</button>{saved && !busy && <span>Salvo</span>}</div>
      </form>
    )}
    {tab === 'users' && <Users me={me} company={{ codigo: c.codigo, nome: entryName(c) }} profiles={profiles} reload={reload} />}
    {tab === 'plugins' && <CompanyPlugins company={c.codigo} rows={plugins} reload={reload} />}
    {tab === 'notices' && <SentNotices company={c} total={profiles.filter((p) => p.ativo)} />}
    {tab === 'audit' && <Audit company={c} />}

    {removing && (
      <Modal title={`Excluir ${c.nome}?`} onClose={() => setRemoving(false)}>
        <form onSubmit={(e) => { e.preventDefault(); act(() => access({ acao: 'excluir_empresa', empresa: c.codigo })); setRemoving(false); }}>
          <p>Todos os usuários dela perdem o acesso. Os mapas e a auditoria ficam guardados, e você pode restaurar em Excluídas.</p>
          <label>Digite o nome da empresa para confirmar<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus /></label>
          <div className="row"><button className="danger" disabled={busy || code(typed) !== code(c.nome)}>Excluir empresa</button><button type="button" onClick={() => setRemoving(false)}>Cancelar</button></div>
        </form>
      </Modal>
    )}
  </>;
}

function SentNotices({ company, total }: { company: Company; total: Profile[] }) {
  const [list, setList] = useState<Sent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('avisos').select('id,titulo,texto,para,por_nome,em,avisos_lidos(usuario)').eq('empresa', company.codigo).order('em', { ascending: false }).limit(100);
    setFailed(!!error);
    if (data) setList(data as Sent[]);
  }, [company.codigo]);
  useEffect(() => { load(); }, [load]);
  const { busy, error, act } = useAction(load);
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget, v = values(e);
    act(async () => { await access({ acao: 'enviar_aviso', empresa: company.codigo, ...v }); form.reset(); });
  }
  const audience = (n: Sent) => total.filter((p) => n.para === 'TODOS' || p.papel === 'ADM').length;
  return <>
    {!company.excluida && (
      <form onSubmit={send} className="sheet">
        <label>Título<input name="titulo" maxLength={100} required /></label>
        <label>Para<select name="para"><option value="TODOS">Todos os usuários</option><option value="ADM">Só administradores</option></select></label>
        <label className="full">Mensagem<textarea name="texto" rows={3} maxLength={2000} required /></label>
        <div className="row"><button className="primary" disabled={busy}>Enviar notificação</button></div>
      </form>
    )}
    {(error || failed) && <p className="warn" role="alert">{error || 'Não consegui carregar. Verifique a internet.'}</p>}
    {list && (list.length ? <ul className="log">{list.map((n) => <li key={n.id}><time dateTime={n.em}>{when(n.em)}</time><div><b>{n.titulo}</b><p>{n.texto}</p><span>{n.para === 'ADM' ? 'Só administradores' : 'Todos'}, lida por {n.avisos_lidos.length} de {audience(n)}</span></div></li>)}</ul> : <p className="empty">Nenhuma notificação enviada.</p>)}
  </>;
}
