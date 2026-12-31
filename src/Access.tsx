import { useUnsaved } from './unsaved';
import { truth } from './blame';
import { Failed } from './Failed';
import { said } from './Said';
import { formatPhone } from './doc';
import { Brand } from './Brand';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type InputHTMLAttributes } from 'react';
import { cloud } from './cloud';
import { APK, isMobile, SITE, VERSION } from './native';
import { Icon } from './Icon';
import { LIMIT, NewUser } from './NewUser';
import { RecoverForm } from './Recover';
import { TermsDialog } from './Terms';
import { spaced, until, VisitForm, visitLink } from './Visit';
import { access, canEdit, code, ROLE, ROLE_HINT, signIn, type Role, type User } from './session';

import { PhotoField } from './PhotoField';
import { ResetCode, Safety } from './Safety';
export type Profile = { /** Onde trabalha. */ setor?: 'lavoura' | 'pecuaria' | 'completo'; /** Ajudante do suporte que o Desenvolvedor deixou ver valores. */ ve_valores?: boolean; /** Manda e também opera. */ opera?: boolean; id: string; empresa: string; login: string; nome: string; papel: User['papel']; funcao: Role; ativo: boolean; excluir_em: string | null; visto_em: string | null; versao: string | null; aplicativo: boolean | null; aceitou_em: string | null; vence_em: string | null; /** Só os números. Para o botão de acidente e para o suporte. */ telefone?: string | null };
export const PROFILE_COLUMNS = 'id,empresa,login,nome,papel,funcao,ativo,excluir_em,visto_em,versao,aplicativo,aceitou_em,vence_em,telefone,opera,ve_valores,setor';
/** Acessos recém-criados, para enviar às pessoas. */
export type Ticket = { empresa: string; /** Para onde mandar, quando a pessoa pediu pela tela de entrada. */ to?: { whatsapp: string; email: string }; people: { nome: string; funcao: string; login: string; senha: string; /** Visitante: entra com o número, sem usuário nem senha. */ numero?: string; vence_em?: string }[] };

export const newPassword = () => {
  const set = 'abcdefghjkmnpqrstuvwxyz23456789';
  const s = [...crypto.getRandomValues(new Uint32Array(8))].map((n) => set[n % set.length]).join('');
  return `${s.slice(0, 4)}-${s.slice(4)}-${10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90)}`;
};
export const values = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

export function LoginScreen({ notice, onDemo }: { notice: string; onDemo: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [company, setCompany] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [terms, setTerms] = useState(false);
  /** O link da mensagem do visitante já traz a empresa. */
  const [visiting, setVisiting] = useState<string | null>(() => new URLSearchParams(location.search).get('visita'));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    setBusy(true);
    setError((await signIn(v.empresa, v.usuario, v.senha)) ?? '');
    setBusy(false);
  }
  if (visiting !== null) return <VisitForm company={visiting} notice={notice} onBack={() => setVisiting(null)} />;
  if (recovering) return <RecoverForm company={company} onBack={() => setRecovering(false)} />;
  return (
    <div className="login">
      <form onSubmit={submit}>
        <Brand size={56} />
        <h1>Syncronag Maps</h1>
        {(error || notice) && <p className="warn" role="alert">{error || notice}</p>}
        <label>Empresa<input name="empresa" autoComplete="organization" defaultValue={company} onChange={(e) => setCompany(e.target.value)} required autoFocus /></label>
        <label>Usuário<input name="usuario" autoComplete="username" autoCapitalize="none" required /></label>
        <label>Senha<SecretInput name="senha" autoComplete="current-password" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Entrando' : 'Entrar'}</button>
        <button type="button" className="visit" onClick={() => setVisiting(company)}>Entrar como visitante</button>
        <button type="button" className="link" onClick={() => setRecovering(true)}>Esqueci a senha ou o usuário</button>
        {!isMobile && <button type="button" className="link" onClick={onDemo}>Ver demonstração sem entrar</button>}
        <a className="link" href="./?selo=">Conferir documento</a>
        <button type="button" className="link" onClick={() => setTerms(true)}>Termos e privacidade</button>
        {APK && <a className="apk" href={APK}>Baixar o aplicativo Android</a>}
      </form>
      <small>Imagem: INPE, CBERS-4A, CC BY 4.0, modificada</small>
      {terms && <TermsDialog onClose={() => setTerms(false)} />}
    </div>
  );
}

/** O que conta como coisa digitada: texto. Escolher uma data ou um filtro não é trabalho perdido. */
export const typedIn = (t: EventTarget) => t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && /^(text|tel|email|url|number)$/.test(t.type));
/** Antes de jogar fora o que a pessoa preencheu. */
export function LeaveAsk({ text = 'O que você preencheu ainda não foi guardado.', onStay, onLeave }: { text?: string; onStay: () => void; onLeave: () => void }) {
  return <Modal title="Sair sem salvar?" onClose={onStay}><p>{text}</p><div className="row"><button type="button" className="primary" onClick={onStay}>Continuar preenchendo</button><button type="button" onClick={onLeave}>Sair sem salvar</button></div></Modal>;
}
/** Formulário solto na tela, fora de janela: diz se há coisa digitada e pergunta antes de sair. */
export function useDraft() {
  const typed = useRef(false), sent = useRef(false), box = useRef<HTMLDivElement>(null), [next, setNext] = useState<(() => void) | null>(null);
  const mine = (t: EventTarget) => !(t as Element).closest('dialog') && !!(t as Element).closest('form');
  const losing = () => typed.current && (!sent.current || !!box.current?.querySelector('.warn[role=alert]'));
  const clear = () => { typed.current = false; };
  useUnsaved(losing);
  return {
    clear, ask: (go: () => void) => (losing() ? setNext(() => go) : (clear(), go())),
    wrap: (children: ReactNode) => <div className="draft" ref={box} onInput={(e) => { if (mine(e.target) && typedIn(e.target)) { typed.current = true; sent.current = false; } }} onSubmitCapture={(e) => { if (mine(e.target)) sent.current = true; }}>{children}</div>,
    asking: next && <LeaveAsk onStay={() => setNext(null)} onLeave={() => { clear(); setNext(null); next(); }} />,
  };
}
export function Modal({ title, onClose, children, wide = false, loose = false }: { title: string; onClose?: () => void; children: ReactNode; /** Janela larga no computador: fecha também clicando fora. */ wide?: boolean; /** Só escolhas de tela: fecha sem perguntar. */ loose?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), typed = useRef(false), sent = useRef(false), [asking, setAsking] = useState(false), shut = useRef(!!onClose);
  if (onClose) shut.current = true;
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // o X vem antes no texto, mas quem começa com o cursor é o conteúdo
    // no toque ninguém começa com o cursor: no iPhone, a lista de escolhas abria sozinha por cima da tela
    if (matchMedia('(pointer: coarse)').matches) { if (document.activeElement?.classList.contains('modal-x')) { d.tabIndex = -1; d.focus({ preventScroll: true }); } }
    else if (document.activeElement?.classList.contains('modal-x')) (d.querySelector<HTMLElement>(':scope > :not(header) :is(input:not([type=hidden], [type=file], [type=date]), select, textarea, button:not(:disabled), a[href])') ?? d.querySelector<HTMLElement>(':scope > button'))?.focus({ preventScroll: true });
  }, []);
  // mandou e deu erro: continua sem salvar
  const losing = () => !loose && typed.current && (!sent.current || !!ref.current?.querySelector('.warn[role=alert]'));
  useUnsaved(losing);
  const leave = () => { if (!onClose) return; if (losing()) setAsking(true); else onClose(); };
  return <dialog ref={ref} className={wide ? 'wide' : undefined} onInput={(e) => { if ((e.target as Element).closest('dialog') === ref.current && typedIn(e.target) && (e.target as Element).closest('form')) { typed.current = true; sent.current = false; } }} onSubmitCapture={(e) => { if ((e.target as Element).closest('dialog') === ref.current) sent.current = true; }}
    onCancel={(e) => { if (e.target !== ref.current) return; if (!onClose) e.preventDefault(); else if (losing()) { e.preventDefault(); setAsking(true); } }} onClose={(e) => { if (e.target === ref.current) onClose?.(); }} onPointerDown={(e) => { if (!wide || !onClose || e.target !== e.currentTarget) return; const b = e.currentTarget.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) leave(); }}>
    {shut.current ? <header><h2>{title}</h2><button type="button" className="modal-x" aria-label="Fechar" disabled={!onClose} onClick={leave}><Icon name="close" /></button></header> : <h2>{title}</h2>}{children}
    {asking && <LeaveAsk onStay={() => setAsking(false)} onLeave={() => { setAsking(false); onClose?.(); }} />}
  </dialog>;
}
/** Campo de senha com o olho, para conferir o que digitou. */
export function SecretInput(p: InputHTMLAttributes<HTMLInputElement>) {
  const [seen, setSeen] = useState(false);
  return <span className="secret"><input {...p} type={seen ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} /><button type="button" aria-label={seen ? 'Esconder a senha' : 'Mostrar a senha'} aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon name={seen ? 'eyeOff' : 'eye'} /></button></span>;
}

export function PasswordDialog({ forced, onDone, onClose }: { forced: boolean; onDone: () => void; onClose?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    if (v.senha !== v.repetir) return setError('As senhas não são iguais.');
    setBusy(true);
    try {
      await access({ acao: 'trocar_minha_senha', atual: v.atual, nova: v.senha });
    } catch (e: any) {
      setBusy(false);
      return setError(e.message);
    }
    onDone();
  }
  return (
    <Modal title={forced ? 'Crie a sua senha' : 'Trocar minha senha'} onClose={forced ? undefined : onClose}>
      <form onSubmit={submit}>
        <p>{forced ? 'A senha que você recebeu serve só para o primeiro acesso.' : 'Os outros aparelhos em que a sua conta está aberta vão precisar entrar de novo.'}</p>
        {!forced && <label>Senha atual<SecretInput name="atual" autoComplete="current-password" required autoFocus /></label>}
        <label>Nova senha<SecretInput name="senha" minLength={8} maxLength={72} autoComplete="new-password" required autoFocus={forced} /></label>
        <label>Repita a senha<SecretInput name="repetir" autoComplete="new-password" required /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar senha</button>{!forced && <button type="button" onClick={onClose}>Cancelar</button>}</div>
      </form>
    </Modal>
  );
}

export function TicketDialog({ ticket, onAnother, onClose }: { ticket: Ticket; onAnother?: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState('');
  const one = (p: Ticket['people'][number]) => p.numero ? `Syncronag Maps\n${visitLink(SITE, ticket.empresa)}\nEmpresa: ${ticket.empresa}\nNúmero de visitante: ${spaced(p.numero)}\nVale até ${until(p.vence_em!)}` : `Syncronag Maps\n${SITE}\nAplicativo Android: ${SITE}syncronag-maps.apk\nEmpresa: ${ticket.empresa}\nUsuário: ${p.login}\nSenha: ${p.senha}`;
  const copy = (key: string, text: string) => navigator.clipboard.writeText(text).then(() => setCopied(key), () => {});
  const many = ticket.people.length > 1;
  return (
    <Modal title={many ? 'Acessos liberados' : 'Acesso liberado'} onClose={onClose}>
      <p>{ticket.people.every((p) => p.numero) ? 'Envie só para o visitante. Este número não aparece de novo. No aplicativo ou no site, é só tocar em Entrar como visitante.' : 'Envie os dados de cada pessoa só para ela. As senhas não aparecem de novo, e são trocadas no primeiro acesso.'}</p>
      <div className="tickets">
        {ticket.people.map((p) => (
          <div key={p.login}>
            {many && <p><b>{p.nome}</b>, {ROLE[p.funcao]}</p>}
            <pre>{one(p)}</pre>
            {ticket.to ? (
              <div className="row">
                <a className="button primary" target="_blank" rel="noreferrer" href={`https://wa.me/${ticket.to.whatsapp.length > 11 ? '' : '55'}${ticket.to.whatsapp}?text=${encodeURIComponent(`Olá, ${p.nome}! Aqui está o seu novo acesso.\n\n${one(p)}\n\nAo entrar, o sistema pede para você criar a sua senha.`)}`}>Enviar pelo WhatsApp</a>
                <a className="button" href={`mailto:${ticket.to.email}?subject=${encodeURIComponent('Seu novo acesso ao Syncronag Maps')}&body=${encodeURIComponent(`Olá, ${p.nome}! Aqui está o seu novo acesso.\n\n${one(p)}\n\nAo entrar, o sistema pede para você criar a sua senha.`)}`}>Enviar por e-mail</a>
                <button onClick={() => copy(p.login, one(p))}>{copied === p.login ? 'Copiado' : 'Copiar'}</button>
              </div>
            ) : (
              <div className="row">
                <a className={many ? 'button' : 'button primary'} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Olá, ${p.nome}! Aqui está o seu acesso.\n\n${one(p)}${p.numero ? '\n\nNo aplicativo, toque em Entrar como visitante.' : '\n\nAo entrar, o sistema pede para você criar a sua senha.'}`)}`}>Enviar pelo WhatsApp</a>
                <button onClick={() => copy(p.login, one(p))}>{copied === p.login ? 'Copiado' : 'Copiar'}</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="row">{onAnother && <button onClick={onAnother}>Criar outro</button>}<button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}

/** Pergunta um motivo e envia. A janela só fecha se o servidor aceitar. */
export function Reason({ title, text, label, ok, danger, required, extra, onSend, onClose }: { title: string; text: string; /** Outros campos, antes do motivo. */ extra?: ReactNode; label: string; ok: string; danger?: boolean; required?: boolean; onSend: (reason: string) => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => {});
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { motivo } = values(e);
    act(async () => { await onSend(motivo.trim()); onClose(); });
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={send}>
        <p>{text}</p>
        {extra}
        <label>{label}<textarea name="motivo" rows={3} maxLength={500} required={required} /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className={danger ? 'danger' : 'primary'} disabled={busy}>{ok}</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Executa uma ação do servidor, mostra o erro e recarrega a tela. */
export function useAction(reload: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** `done`: o que dizer quando der certo, por cima da tela. */
  async function act(fn: () => Promise<void>, done?: string) {
    setBusy(true);
    setError('');
    try { await fn(); if (done) said(done); await reload(); } catch (e: any) { setError(truth(e.message)); } finally { setBusy(false); }
  }
  return { busy, error, act };
}

const ORDER: Role[] = ['DEV', 'SUPORTE', 'DIRETOR', 'ADM', 'TI', 'EDITOR', 'OPERADOR', 'TECNICO', 'VISITANTE'];
/** Funções oferecidas a quem cadastra. Técnico é o nome antigo do Operador: continua valendo para quem já tem. */
export const ROLES_SUPPORT = ['DIRETOR', 'ADM', 'EDITOR', 'OPERADOR', 'VISITANTE'];
/** A chefia cuida do Escritório e dos operadores; o Escritório, só de operador e visitante. */
const rolesOf = (me: User) => (me.papel === 'SUPORTE' ? ROLES_SUPPORT : me.papel === 'ADM' ? ['EDITOR', 'OPERADOR', 'VISITANTE'] : ['OPERADOR', 'VISITANTE']);
const HEADING: Record<string, string> = { DEV: 'Desenvolvedor', SUPORTE: 'Suporte', DIRETOR: 'Diretoria', ADM: 'Coordenadoria', TI: 'TI', EDITOR: 'Escritório', OPERADOR: 'Operadores', TECNICO: 'Técnicos', VISITANTE: 'Visitantes' };
/** "Aplicativo 1.10.0, desatualizado. Último uso em 24/12/2026" */
const useOf = (p: Profile) => {
  if (!p.visto_em) return 'Ainda não usou';
  const old = !!p.versao && p.versao !== VERSION;
  return `${p.versao ? `${p.aplicativo ? 'Aplicativo' : 'Site'} ${p.versao}${old ? ', desatualizado' : ''}. ` : ''}Último uso em ${dayOf(p.visto_em)}`;
};
/** Visitante com o prazo vencido: já não entra nem ocupa vaga. */
const gone = (p: Profile) => !!p.vence_em && Date.parse(p.vence_em) <= Date.now();
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export function RoleSelect({ value, options, full = [], short, ...p }: { value?: string; options: string[]; /** Funções que já chegaram ao limite. */ full?: string[]; /** Só o nome, sem explicar o que pode. */ short?: boolean; name?: string; disabled?: boolean; onChange?: (v: string) => void }) {
  return <select name={p.name} disabled={p.disabled} aria-label="Função" {...(p.onChange ? { value, onChange: (e) => p.onChange!(e.target.value) } : { defaultValue: value })}>{options.map((f) => <option key={f} value={f} disabled={full.includes(f) && f !== value}>{ROLE[f]}{full.includes(f) && f !== value ? `, limite de ${LIMIT[f]} atingido` : ''}{ROLE_HINT[f] && !short && !(full.includes(f) && f !== value) ? `, ${ROLE_HINT[f]}` : ''}</option>)}</select>;
}

/** Usuários de uma empresa. O suporte cuida de todos; ADM e TI, dos técnicos e visitantes, e pedem as exclusões. */
export function Users({ me, company, legacy, profiles, reload, only, onClose }: { /** Só a ficha desta pessoa, aberta de dentro de outra tela. */ only?: string; onClose?: () => void; me: User; company: { codigo: string; nome: string }; /** Só o suporte informa: empresa anterior ao Escritório, em que o ADM ainda edita. */ legacy?: boolean; profiles: Profile[]; reload: () => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [asking, setAsking] = useState<Profile | null>(null);
  const [asked, setAsked] = useState<string[]>([]);
  /** Quem errou a senha vezes demais e está esperando ou travado. */
  const [locked, setLocked] = useState<string[]>([]);
  const support = me.papel === 'SUPORTE', own = company.codigo === 'syncronag';
  const loadAsked = useCallback(async () => {
    const { data } = await cloud!.from('pedidos').select('perfil').eq('empresa', company.codigo).eq('tipo', 'excluir_perfil').eq('status', 'aberto');
    if (data) setAsked(data.map((x) => x.perfil));
    const stuck = await cloud!.rpc('travados');
    if (stuck.data) setLocked((stuck.data as { usuario: string }[]).map((x) => x.usuario));
  }, [company.codigo]);
  useEffect(() => { loadAsked(); }, [loadAsked]);
  const { busy, error, act } = useAction(async () => { await Promise.all([reload(), loadAsked()]); });

  const reset = (p: Profile) => act(async () => {
    const senha = newPassword(), v = await access({ acao: 'trocar_senha', id: p.id, senha });
    setTicket({ empresa: company.nome, people: [{ nome: p.nome, funcao: p.funcao, login: p.login, senha, numero: v?.numero, vence_em: v?.vence_em }] });
  });
  const hasEditor = profiles.some((p) => p.papel === 'EDITOR' && p.ativo);
  const run = (body: Record<string, unknown>) => act(() => access(body));
  /** Tem serviço aberto: pergunta para quem passar antes de bloquear ou excluir. */
  const [handing, setHanding] = useState<{ p: Profile; list: { nome: string; onde: string }[]; body: Record<string, unknown> } | null>(null);
  const leave = (p: Profile, body: Record<string, unknown>) => act(async () => {
    const { data } = await cloud!.rpc('servicos_da_pessoa', { p_pessoa: p.id });
    if (Array.isArray(data) && data.length) setHanding({ p, list: data, body }); else await access(body);
  });

  /** Das pessoas do suporte, só o Desenvolvedor cuida. Do Desenvolvedor, ninguém. */
  const dev = me.funcao === 'DEV';
  const manages = (p: Profile) => p.id !== me.id && p.funcao !== 'DEV' && (support ? p.papel !== 'SUPORTE' || dev : p.papel === 'TECNICO' || (p.papel === 'EDITOR' && me.papel === 'ADM'));
  const [zeroing, setZeroing] = useState<Profile | null>(null), [safe, setSafe] = useState(0);
  /** A ficha da pessoa, com os botões escritos. */
  const [cutting, setCutting] = useState<Profile | null>(null);
  const [open, openOne] = useState<string | null>(only ?? null), shown = profiles.find((p) => p.id === open);
  const setOpen = (id: string | null) => openOne(id);
  const touch = (p: Profile) => !p.excluir_em && !gone(p) && (manages(p) || !support);
  function buttons(p: Profile) {
    if (p.excluir_em) return manages(p) && <button disabled={busy} onClick={() => run({ acao: 'restaurar_usuario', id: p.id })}>Desfazer exclusão</button>;
    if (gone(p)) return null;
    return <>{manages(p) && locked.includes(p.id) && <button className="primary" disabled={busy} onClick={() => run({ acao: 'liberar_acesso', id: p.id })}>Liberar</button>}{touch(p) && <button disabled={busy} onClick={() => setOpen(p.id)}>Abrir</button>}</>;
  }
  function sheet(p: Profile) {
    const manage = manages(p), visit = p.funcao === 'VISITANTE', go = (f: () => void) => { setOpen(null); f(); };
    return (
      <Modal title={p.nome} onClose={() => setOpen(null)}>
        <p>{ROLE[p.funcao]}{visit ? `, acesso até ${until(p.vence_em!)}` : `, usuário ${p.login}`}{!p.ativo && ', bloqueado'}. {useOf(p)}.</p>
        {manage && !own && !visit && rolesOf(me).filter((x) => x !== 'VISITANTE').length > 1 && <label className="person-role">Função<RoleSelect short value={p.funcao} options={[...rolesOf(me).filter((x) => x !== 'VISITANTE'), ...(p.funcao === 'TECNICO' ? ['TECNICO'] : [])]} full={full} disabled={busy} onChange={(funcao) => run({ acao: 'mudar_funcao', id: p.id, funcao })} /></label>}
        {!visit && (manage || p.id === me.id) && <PhoneField id={p.id} value={p.telefone ?? ''} onSaved={reload} />}
        {!support && !visit && (me.papel === 'ADM' || me.papel === 'EDITOR') && <PhotoField id={p.id} name={p.nome} company={company.nome} />}
        {!own && !visit && (support || me.plugins?.includes('pecuaria')) && (support || me.papel === 'ADM' || me.papel === 'EDITOR') && <label className="person-sector">Setor<select value={p.setor ?? 'completo'} disabled={busy} onChange={(e) => { const v = e.target.value; act(async () => { const { error: x } = await cloud!.rpc('pessoa_setor', { p_pessoa: p.id, p_setor: v }); if (x) throw new Error('Não consegui salvar. Verifique a internet e tente de novo.'); }, `Setor de ${p.nome} salvo.`); }}><option value="lavoura">Lavoura</option><option value="pecuaria">Pecuária</option><option value="completo">Os dois</option></select>{p.papel === 'TECNICO' && <small>{p.setor === 'pecuaria' ? 'Não recebe nenhum talhão no celular.' : p.setor === 'lavoura' ? 'Não recebe os animais.' : ''}</small>}</label>}
        {(p.papel === 'ADM' || p.papel === 'EDITOR') && !own && (support || me.papel === 'ADM' || p.id === me.id) && <label className="check"><input type="checkbox" checked={!!p.opera} disabled={busy} onChange={(e) => { const yes = e.target.checked; act(async () => { const { error: x } = await cloud!.rpc('pessoa_opera', { p_pessoa: p.id, p_sim: yes }); if (x) throw new Error('Não consegui salvar. Verifique a internet e tente de novo.'); }, yes ? `${p.nome} também trabalha no campo.` : `${p.nome} não trabalha mais no campo.`); }} />Também trabalha no campo, com o mesmo login</label>}
        {(manage || p.id === me.id) && !visit && <Safety person={p} version={safe} />}
        {dev && p.papel === 'SUPORTE' && p.funcao !== 'DEV' && <label className="check"><input type="checkbox" checked={!!p.ve_valores} disabled={busy} onChange={(e) => { const yes = e.target.checked; act(async () => { const { error: x } = await cloud!.rpc('valores_liberar', { p_pessoa: p.id, p_sim: yes }); if (x) throw new Error('Não consegui salvar. Verifique a internet e tente de novo.'); }, yes ? `${p.nome} agora vê valores.` : `${p.nome} não vê mais valores.`); }} />Vê valores, descontos e pagamentos dos clientes</label>}
        <div className="person-acts">
          {manage && p.papel !== 'TECNICO' && <button disabled={busy} onClick={() => go(() => setZeroing(p))}><Icon name="lock" /><span>Zerar o código<small>Perdeu ou trocou de celular. Ativa outro ao entrar.</small></span></button>}
          {manage && <button disabled={busy} onClick={() => go(() => setCutting(p))}><Icon name="phone" /><span>Desligar o celular<small>Sai de todos os aparelhos. A pintura que está neles continua chegando.</small></span></button>}
          {manage && <button disabled={busy} onClick={() => go(() => reset(p))}><Icon name="key" /><span>{visit ? 'Outro número' : 'Nova senha'}<small>{visit ? 'O número antigo deixa de valer.' : 'Para quem esqueceu. A antiga deixa de valer.'}</small></span></button>}
          {manage && <button disabled={busy} onClick={() => go(() => { const body = { acao: 'ativar_usuario', id: p.id, ativo: !p.ativo }; if (p.ativo) leave(p, body); else run(body); })}><Icon name="lock" /><span>{p.ativo ? 'Bloquear' : 'Desbloquear'}<small>{p.ativo ? 'Sai do sistema agora. Dá para voltar atrás.' : 'Volta a entrar com a mesma senha.'}</small></span></button>}
          {(!support || manage) && <button className="danger" disabled={busy || (!manage && asked.includes(p.id))} onClick={() => go(() => setAsking(p))}><Icon name="close" /><span>{manage ? 'Excluir' : asked.includes(p.id) ? 'Exclusão pedida' : 'Pedir exclusão'}<small>{manage ? 'O histórico do que a pessoa fez continua.' : 'O pedido vai para o suporte.'}</small></span></button>}
        </div>
        <div className="row"><button onClick={() => setOpen(null)}>Fechar</button></div>
      </Modal>
    );
  }

  const count = (f: string) => profiles.filter((p) => (p.funcao === f || (f === 'OPERADOR' && p.funcao === 'TECNICO')) && !p.excluir_em && !gone(p)).length;
  const [find, setFind] = useState('');
  const match = (p: Profile) => !find.trim() || code(`${p.nome} ${p.login}`).includes(code(find));
  const offered = own ? [] : rolesOf(me), full = offered.filter((f) => f in LIMIT && count(f) >= LIMIT[f]);
  // aberta de Cadastros: quando a ficha e as perguntas dela fecham, volta para lá
  const idle = !!only && !shown && !zeroing && !cutting && !handing && !ticket && !asking && !busy && !error;
  useEffect(() => { if (idle) onClose?.(); }, [idle]);
  return (
    <div className={only ? 'users one' : 'users'}>
      {!only && <>{(!own || dev) && <button className="primary create" disabled={busy} onClick={() => setAdding(true)}><Icon name="user" />Criar usuário</button>}
      {profiles.length > 8 && <input type="search" className="find-user" aria-label="Procurar pessoa" placeholder="Procurar pelo nome ou usuário" value={find} onChange={(e) => setFind(e.target.value)} />}
      {adding && <NewUser company={company} roles={offered.map((id) => ({ id, full: full.includes(id) }))} first={!hasEditor && offered.includes('EDITOR') && !full.includes('EDITOR') ? 'EDITOR' : 'OPERADOR'} taken={profiles.map((p) => p.login)} onClose={() => setAdding(false)}
        onDone={async (t) => { setAdding(false); setTicket(t); await Promise.all([reload(), loadAsked()]); }} />}
      {!own && !hasEditor && <p className="notice">{me.papel === 'ADM' && !canEdit(me) || (support && profiles.length && !legacy) ? 'Ninguém pode editar os mapas agora. Libere uma pessoa para o Escritório.' : 'Enquanto não houver ninguém no Escritório, a Diretoria e a Coordenadoria editam os mapas. Ao liberar a primeira pessoa, só o Escritório passa a editar.'}</p>}
      {ORDER.map((f) => {
        const group = profiles.filter((p) => p.funcao === f && match(p));
        return group.length > 0 && (
          <section key={f}>
            <h3>{HEADING[f]}{!own && LIMIT[f] ? `, ${count(f)} de ${LIMIT[f]}` : ''}</h3>
            <ul>
              {group.map((p) => (
                <li key={p.id} className={p.ativo ? '' : 'blocked'}>
                  <div><b>{p.nome}</b><span>{p.funcao === 'VISITANTE' ? (gone(p) ? 'Prazo terminado. Sai da lista sozinho' : `Acesso até ${until(p.vence_em!)}`) : p.login}{p.id === me.id ? ', você' : ''}{p.excluir_em ? `, excluído. Os dados saem em ${dayOf(p.excluir_em)}` : p.ativo ? '' : ', bloqueado'}{support && asked.includes(p.id) ? ', exclusão pedida' : ''}{(p.funcao === 'ADM' || p.funcao === 'DIRETOR') && !own ? (p.aceitou_em ? `, aceitou os termos em ${dayOf(p.aceitou_em)}` : ', ainda não aceitou os termos') : ''}{locked.includes(p.id) ? ', travado por senhas erradas' : ''}</span>{support && !p.excluir_em && <span className="use">{useOf(p)}</span>}</div>
                  <div className="acts">{buttons(p)}</div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}</>}
      {error && <p className="warn" role="alert">{error}</p>}
      {shown && sheet(shown)}
      {zeroing && <ResetCode person={zeroing} phone={zeroing.telefone ?? undefined} support={support} onDone={async () => { setSafe((n) => n + 1); await reload(); }} onClose={() => setZeroing(null)} />}
      {cutting && <Confirm title={`Desligar o celular de ${cutting.nome}?`} text="Sai da conta em todos os aparelhos, agora. Para voltar, entra de novo com a senha. A pintura que ainda está no celular continua chegando." ok="Desligar" onYes={() => { const p = cutting; act(async () => { const { error: x } = await cloud!.rpc('pessoa_desligar', { p_pessoa: p.id }); if (x) throw new Error('Não consegui desligar. Verifique a internet e tente de novo.'); }, `Celular de ${p.nome} desligado.`); }} onClose={() => setCutting(null)} />}
      {handing && <HandOver name={handing.p.nome} list={handing.list} people={profiles.filter((x) => x.id !== handing.p.id && x.ativo && !x.excluir_em && (x.funcao === 'OPERADOR' || x.funcao === 'TECNICO'))} onClose={() => setHanding(null)} onYes={(to) => { const h = handing; setHanding(null); act(async () => { if (to !== 'deixar') { const { error: e } = await cloud!.rpc('servicos_repassar', { p_de: h.p.id, p_para: to || null }); if (e) throw new Error('Não consegui passar os serviços. Tente de novo.'); } await access(h.body); }, 'Pronto. Mudança feita.'); }} />}
      {!support && !only && <p className="hint">Outra pessoa na Diretoria ou na Coordenadoria? Peça ao suporte.</p>}
      {ticket && <TicketDialog ticket={ticket} onAnother={only ? undefined : () => { setTicket(null); setAdding(true); }} onClose={() => setTicket(null)} />}
      {asking && (manages(asking)
        ? <Confirm title={`Excluir ${asking.nome}?`} text={asking.funcao === 'VISITANTE' ? 'O acesso acaba agora, e o número deixa de valer.' : "A pessoa perde o acesso agora. O nome e o login saem do sistema em 30 dias, e até lá você pode desfazer. O histórico do que ela fez continua, sem o nome."} ok="Excluir perfil" onYes={() => leave(asking, { acao: 'excluir_usuario', id: asking.id })} onClose={() => setAsking(null)} />
        : <Reason title={`Pedir a exclusão de ${asking.nome}?`} text="O pedido vai para o suporte. Depois que ele confirmar, a pessoa perde o acesso e os dados dela saem do sistema em 30 dias." label="Motivo (opcional)" ok="Enviar pedido" onClose={() => setAsking(null)} onSend={async (motivo) => { await access({ acao: 'pedir_exclusao', tipo: 'perfil', id: asking.id, motivo }); await loadAsked(); }} />)}
    </div>
  );
}

/** Telefone da pessoa. No acidente, um toque liga para a chefia. */
export function PhoneField({ id, value, onSaved }: { id: string; value: string; onSaved?: () => void }) {
  const [v, setV] = useState(formatPhone(value)), [note, setNote] = useState(''), plain = v.replace(/\D/g, ''), bad = plain.length > 0 && (plain.length < 10 || plain.length > 13);
  const save = async () => { const { error } = await cloud!.rpc('telefone_salvar', { p_pessoa: id, p_telefone: plain }); setNote(error ? 'Não consegui salvar. Confira o número e a internet.' : 'Salvo.'); if (!error) onSaved?.(); };
  return <div className="phone-field"><label>Telefone com DDD<input type="tel" inputMode="tel" maxLength={20} value={v} placeholder="(19) 90000-0000" onChange={(e) => { setV(e.target.value); setNote(''); }} /></label><button type="button" disabled={bad || plain === value.replace(/\D/g, '')} onClick={save}>Salvar</button>{note && <small role="status">{note}</small>}</div>;
}
/** Bloqueou alguém com serviço aberto: para quem passar? */
function HandOver({ name, list, people, onYes, onClose }: { name: string; list: { nome: string; onde: string }[]; people: Profile[]; onYes: (to: string) => void; onClose: () => void }) {
  const [to, setTo] = useState(people[0]?.id ?? '');
  return (
    <Modal title={`${name} tem ${list.length === 1 ? 'um serviço aberto' : `${list.length} serviços abertos`}`} onClose={onClose}>
      <ul className="hand-over">{list.slice(0, 6).map((x, i) => <li key={i}>{x.nome}, {x.onde}</li>)}{list.length > 6 && <li>e mais {list.length - 6}</li>}</ul>
      <label>Passar para<select value={to} onChange={(e) => setTo(e.target.value)}>{people.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}<option value="">Quem puder (só na Lista de serviços)</option><option value="deixar">Deixar como está</option></select></label>
      <p className="solo-soft">A pintura e o que já foi feito continuam.</p>
      <div className="row"><button className="primary" onClick={() => onYes(to)}>Continuar</button><button onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}

export function Confirm({ title, text, ok, onYes, onClose, calm, children }: { title: string; /** Não apaga nada: botão normal. */ calm?: boolean; text: string; ok: string; onYes: () => void; onClose: () => void; children?: ReactNode }) {
  return <Modal title={title} onClose={onClose}><p>{text}</p>{children}<div className="row"><button className={calm ? 'primary' : 'danger'} onClick={() => { onClose(); onYes(); }}>{ok}</button><button onClick={onClose}>Cancelar</button></div></Modal>;
}

/** A mesma ficha de Usuários da empresa, aberta de Cadastros. */
export function PersonSheet({ me, id, onClose }: { me: User; id: string; onClose: () => void }) {
  const [profiles, setProfiles] = useState<Profile[] | null>(null), [failed, setFailed] = useState(false);
  const reload = useCallback(async () => { const { data, error } = await cloud!.from('perfis').select(PROFILE_COLUMNS).order('nome'); setFailed(!!error); if (data) setProfiles(data as unknown as Profile[]); }, []);
  useEffect(() => { reload(); }, []);
  if (failed && !profiles) return <Modal title="Acesso e celular" onClose={onClose}><Failed onRetry={reload} /><div className="row"><button onClick={onClose}>Fechar</button></div></Modal>;
  return profiles && <Users only={id} onClose={onClose} me={me} company={{ codigo: me.empresa, nome: code(me.empresaNome) === me.empresa ? me.empresaNome : me.empresa }} profiles={profiles} reload={reload} />;
}

export function TeamDialog({ me, onClose }: { me: User; onClose: () => void }) {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data, error } = await cloud!.from('perfis').select(PROFILE_COLUMNS).order('nome');
    setFailed(!!error);
    if (data) setProfiles(data as unknown as Profile[]);
  }, []);
  useEffect(() => { reload(); }, []);
  return (
    <Modal title="Usuários da empresa" onClose={onClose}>
      {!profiles ? failed ? <Failed text="Não consegui carregar os usuários. Verifique a internet." onRetry={reload} /> : <p role="status">Carregando.</p> : <Users me={me} company={{ codigo: me.empresa, nome: code(me.empresaNome) === me.empresa ? me.empresaNome : me.empresa }} profiles={profiles} reload={reload} />}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
