import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { cloud } from './cloud';
import { SITE } from './native';
import { access, code, PAPEL, signIn, type User } from './session';

type Company = { codigo: string; nome: string; responsavel: string; telefone: string; ativa: boolean };
type Profile = { id: string; empresa: string; login: string; nome: string; papel: User['papel']; ativo: boolean };
type Ticket = { empresa: string; login: string; senha: string };

const newPassword = () => {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  const s = [...crypto.getRandomValues(new Uint32Array(8))].map((n) => set[n % set.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}-${10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90)}`;
};
const values = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

export function LoginScreen({ notice, onDemo }: { notice: string; onDemo: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    setBusy(true);
    setError((await signIn(v.empresa, v.usuario, v.senha)) ?? '');
    setBusy(false);
  }
  return (
    <div className="login">
      <form onSubmit={submit}>
        <img src="./icon.svg" alt="" width="56" height="56" />
        <h1>Syncronag Maps</h1>
        {(error || notice) && <p className="warn" role="alert">{error || notice}</p>}
        <label>Empresa<input name="empresa" autoComplete="organization" required autoFocus /></label>
        <label>Usuário<input name="usuario" autoComplete="username" autoCapitalize="none" required /></label>
        <label>Senha<input name="senha" type="password" autoComplete="current-password" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Entrando' : 'Entrar'}</button>
        <button type="button" className="link" onClick={onDemo}>Ver demonstração sem entrar</button>
      </form>
      <small>Imagem: Esri, Maxar, Earthstar Geographics</small>
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return <dialog ref={ref} onCancel={(e) => { if (!onClose) e.preventDefault(); }} onClose={() => onClose?.()}><h2>{title}</h2>{children}</dialog>;
}

export function PasswordDialog({ forced, onDone, onClose }: { forced: boolean; onDone: () => void; onClose?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    if (v.senha !== v.repetir) return setError('As senhas não são iguais.');
    setBusy(true);
    const { error } = await cloud!.auth.updateUser({ password: v.senha });
    if (error) {
      setBusy(false);
      return setError(error.code === 'same_password' ? 'Escolha uma senha diferente da atual.' : error.code === 'weak_password' ? 'Senha fraca. Misture letras e números.' : 'Não consegui trocar a senha. Verifique a internet e tente de novo.');
    }
    await cloud!.rpc('senha_trocada');
    onDone();
  }
  return (
    <Modal title={forced ? 'Crie a sua senha' : 'Trocar minha senha'} onClose={forced ? undefined : onClose}>
      <form onSubmit={submit}>
        {forced && <p>A senha que você recebeu serve só para o primeiro acesso.</p>}
        <label>Nova senha<input name="senha" type="password" minLength={8} maxLength={72} autoComplete="new-password" required autoFocus /></label>
        <label>Repita a senha<input name="repetir" type="password" autoComplete="new-password" required /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar senha</button>{!forced && <button type="button" onClick={onClose}>Cancelar</button>}</div>
      </form>
    </Modal>
  );
}

function TicketDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `Syncronag Maps\n${SITE}\nAplicativo Android: ${SITE}syncronag-maps.apk\nEmpresa: ${ticket.empresa}\nUsuário: ${ticket.login}\nSenha: ${ticket.senha}`;
  return (
    <Modal title="Acesso liberado" onClose={onClose}>
      <p>Envie estes dados para a pessoa. A senha não aparece de novo, e será trocada no primeiro acesso.</p>
      <pre>{text}</pre>
      <div className="row">
        <button className="primary" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? 'Copiado' : 'Copiar'}</button>
        <button onClick={onClose}>Fechar</button>
      </div>
    </Modal>
  );
}

/** Usuários de uma empresa. O suporte cuida de todos; o ADM, só dos técnicos e visitantes. */
export function Users({ me, company, profiles, reload }: { me: User; company: { codigo: string; nome: string }; profiles: Profile[]; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const support = me.papel === 'SUPORTE';

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); await reload(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => {
      const r = await access({ acao: 'criar_usuario', empresa: company.codigo, ...v });
      setTicket({ empresa: company.nome, login: r.login, senha: v.senha });
      setAdding(false);
    });
  }
  const reset = (p: Profile) => act(async () => {
    const senha = newPassword();
    await access({ acao: 'trocar_senha', id: p.id, senha });
    setTicket({ empresa: company.nome, login: p.login, senha });
  });

  return (
    <div className="users">
      <ul>
        {profiles.map((p) => (
          <li key={p.id} className={p.ativo ? '' : 'blocked'}>
            <div><b>{p.nome}</b><span>{p.login} · {PAPEL[p.papel]}{p.ativo ? '' : ' · bloqueado'}</span></div>
            {p.id !== me.id && (support || p.papel === 'TECNICO') && <>
              <button disabled={busy} onClick={() => reset(p)}>Nova senha</button>
              <button disabled={busy} onClick={() => act(() => access({ acao: 'ativar_usuario', id: p.id, ativo: !p.ativo }))}>{p.ativo ? 'Bloquear' : 'Liberar'}</button>
            </>}
          </li>
        ))}
      </ul>
      {error && <p className="warn" role="alert">{error}</p>}
      {adding ? (
        <form onSubmit={add} className="sheet">
          <label>Nome<input name="nome" maxLength={80} required autoFocus /></label>
          <label>Usuário<input name="login" maxLength={40} autoCapitalize="none" autoComplete="off" required /></label>
          <label>Senha inicial<input name="senha" defaultValue={newPassword()} minLength={8} maxLength={72} autoComplete="off" required /></label>
          {support && company.codigo !== 'syncronag' && <label>Papel<select name="papel" defaultValue="TECNICO"><option value="TECNICO">{PAPEL.TECNICO}</option><option value="ADM">{PAPEL.ADM}</option></select></label>}
          <div className="row"><button className="primary" disabled={busy}>Liberar acesso</button><button type="button" onClick={() => setAdding(false)}>Cancelar</button></div>
        </form>
      ) : <button onClick={() => setAdding(true)}>{support ? 'Novo usuário' : 'Novo técnico ou visitante'}</button>}
      {ticket && <TicketDialog ticket={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}

function useAccess() {
  const [companies, setCompanies] = useState<Company[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const [c, p] = await Promise.all([cloud!.from('empresas').select('codigo,nome,responsavel,telefone,ativa').order('nome'), cloud!.from('perfis').select('id,empresa,login,nome,papel,ativo').order('papel').order('nome')]);
    setFailed(!!(c.error || p.error));
    if (c.data && p.data) { setCompanies(c.data); setProfiles(p.data as Profile[]); }
  }, []);
  useEffect(() => { reload(); }, []);
  return { companies, profiles, failed, reload };
}

export function TeamDialog({ me, onClose }: { me: User; onClose: () => void }) {
  const { companies, profiles, failed, reload } = useAccess();
  return (
    <Modal title="Usuários da empresa" onClose={onClose}>
      {failed ? <p className="warn">Não consegui carregar os usuários. Verifique a internet.</p> : companies && <Users me={me} company={{ codigo: me.empresa, nome: me.empresaNome }} profiles={profiles} reload={reload} />}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}

export function SupportScreen({ me, onSignOut, onPassword }: { me: User; onSignOut: () => Promise<void>; onPassword: () => void }) {
  const { companies, profiles, failed, reload } = useAccess();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); await reload(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => {
      const r = await access({ acao: 'criar_empresa', nome: v.nome, responsavel: v.responsavel, telefone: v.telefone, adm: { nome: v.responsavel, login: v.login, senha: v.senha } });
      setTicket({ empresa: v.nome.trim(), login: r.login, senha: v.senha });
      setAdding(false);
      setOpen(r.empresa);
    });
  }
  const shown = (companies ?? []).filter((c) => code(c.nome).includes(code(query)));

  return (
    <div className="support">
      <header>
        <img src="./icon.svg" alt="" width="30" height="30" />
        <h1>Syncronag Maps, suporte</h1>
        <span className="who">{me.nome}</span>
        <button onClick={onPassword}>Trocar minha senha</button>
        <button onClick={() => onSignOut().catch(() => setError('Não consegui sair. Verifique a internet.'))}>Sair</button>
      </header>
      <main>
        <div className="bar">
          <h2>Empresas</h2>
          <input aria-label="Buscar empresa" placeholder="Buscar empresa" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="primary" onClick={() => setAdding(true)}>Nova empresa</button>
        </div>
        {error && <p className="warn" role="alert">{error}</p>}
        {failed && <p className="warn">Não consegui carregar. Verifique a internet. <button onClick={reload}>Tentar de novo</button></p>}
        {adding && (
          <form onSubmit={add} className="sheet">
            <label>Nome da empresa<input name="nome" maxLength={80} required autoFocus /></label>
            <label>Telefone<input name="telefone" type="tel" maxLength={30} /></label>
            <label>Responsável (administrador)<input name="responsavel" maxLength={80} required /></label>
            <label>Usuário do administrador<input name="login" maxLength={40} autoCapitalize="none" autoComplete="off" required /></label>
            <label>Senha inicial<input name="senha" defaultValue={newPassword()} minLength={8} maxLength={72} autoComplete="off" required /></label>
            <div className="row"><button className="primary" disabled={busy}>Liberar empresa</button><button type="button" onClick={() => setAdding(false)}>Cancelar</button></div>
          </form>
        )}
        <ul className="companies">
          {shown.map((c) => {
            const mine = profiles.filter((p) => p.empresa === c.codigo);
            return (
              <li key={c.codigo} className={c.ativa ? '' : 'blocked'}>
                <div className="company">
                  <button className="name" aria-expanded={open === c.codigo} onClick={() => setOpen(open === c.codigo ? null : c.codigo)}>
                    <b>{c.nome}</b><span>{[`${mine.length} ${mine.length === 1 ? 'usuário' : 'usuários'}`, c.responsavel, c.telefone, c.ativa ? '' : 'bloqueada'].filter(Boolean).join(' · ')}</span>
                  </button>
                  {c.codigo !== 'syncronag' && <button disabled={busy} onClick={() => act(() => access({ acao: 'ativar_empresa', empresa: c.codigo, ativa: !c.ativa }))}>{c.ativa ? 'Bloquear empresa' : 'Liberar empresa'}</button>}
                </div>
                {open === c.codigo && <Users me={me} company={c} profiles={mine} reload={reload} />}
              </li>
            );
          })}
        </ul>
      </main>
      {ticket && <TicketDialog ticket={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}
