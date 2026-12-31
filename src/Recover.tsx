import { truth } from './blame';
import { Brand } from './Brand';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Confirm, Modal, newPassword, TicketDialog, useAction, values, type Profile, type Ticket } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';
import { formatPhone } from './doc';
import { Icon } from './Icon';
import { access, ROLE } from './session';

/** Na tela de entrada: pede ao suporte um acesso novo. Nenhuma senha muda até alguém do suporte conferir quem é. */
export function RecoverForm({ company, known, onBack }: { company: string; /** Já está dentro e só esqueceu a senha. */ known?: { nome: string; login: string }; onBack: () => void }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    setBusy(true);
    setError('');
    try { await access({ acao: 'recuperar_acesso', ...v }); setSent(true); } catch (err: any) { setError(truth(err.message)); } finally { setBusy(false); }
  }
  if (sent) return (
    <div className="login">
      <form onSubmit={(e) => { e.preventDefault(); onBack(); }}>
        <Brand size={56} />
        <h1>Pedido enviado</h1>
        <p>O suporte vai conferir os seus dados e mandar o novo acesso para o WhatsApp ou o e-mail que você informou.</p>
        <button className="primary">{known ? 'Voltar' : 'Voltar para a entrada'}</button>
      </form>
    </div>
  );
  return (
    <div className="login">
      <form onSubmit={submit}>
        <h1>Recuperar acesso</h1>
        <p>Preencha para o suporte saber quem é você e enviar o novo acesso.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <label>Empresa<input name="empresa" defaultValue={company} maxLength={80} autoComplete="organization" required /></label>
        <label>Nome completo<input name="nome" defaultValue={known?.nome} maxLength={80} autoComplete="name" required /></label>
        <label>Cargo na empresa<input name="cargo" maxLength={60} autoComplete="organization-title" required /></label>
        <label>Usuário, se lembrar<input name="usuario" defaultValue={known?.login} maxLength={40} autoCapitalize="none" autoComplete="username" /></label>
        <label>WhatsApp com DDD<input name="whatsapp" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} maxLength={20} required onChange={(e) => setPhone(formatPhone(e.target.value))} /></label>
        <label>E-mail<input name="email" type="email" maxLength={120} autoComplete="email" required /></label>
        <button className="primary" disabled={busy}>{busy ? 'Enviando' : 'Enviar pedido'}</button>
        <button type="button" className="link" onClick={onBack}>Voltar</button>
        <p className="fine">Usamos esses dados só para devolver o seu acesso. Eles são apagados em 30 dias.</p>
      </form>
    </div>
  );
}

export type Recovery = {
  id: string; empresa_digitada: string; nome: string; cargo: string; usuario: string; whatsapp: string; email: string;
  empresa: string | null; perfil: string | null; em: string; vezes: number; status: 'aberto' | 'atendido' | 'recusado'; respondido_por: string | null; respondido_em: string | null;
};
const COLUMNS = 'id,empresa_digitada,nome,cargo,usuario,whatsapp,email,empresa,perfil,em,vezes,status,respondido_por,respondido_em';

/** Pedidos de recuperação, ao vivo. */
export function useRecoveries() {
  const [list, setList] = useState<Recovery[]>([]);
  const load = useCallback(async () => {
    const { data } = await cloud!.from('recuperacoes').select(COLUMNS).order('em', { ascending: false }).limit(300);
    if (data) setList(data as Recovery[]);
  }, []);
  useEffect(() => {
    load();
    let t = 0;
    const soon = () => { clearTimeout(t); t = window.setTimeout(load, 300); };
    const channel = cloud!.channel('recuperacoes-suporte').on('postgres_changes', { event: '*', schema: 'public', table: 'recuperacoes' }, soon).subscribe((s) => { if (s === 'SUBSCRIBED') soon(); });
    return () => { clearTimeout(t); cloud!.removeChannel(channel); };
  }, [load]);
  return { list, load };
}

type Company = { codigo: string; nome: string; telefone: string; email: string };
/** Só os números, sem o 55, para comparar telefones escritos de jeitos diferentes. */
const local = (v: string) => { const d = v.replace(/\D/g, ''); return d.length > 11 && d.startsWith('55') ? d.slice(2) : d; };

/** Na caixa do suporte: conferir quem pediu, gerar a senha nova e mandar para a pessoa. */
export function Recoveries({ list, companies, profiles, entryName, reload, onOpen }: { list: Recovery[]; companies: Company[]; profiles: Profile[]; /** Como a empresa é digitada na entrada. */ entryName: (codigo: string) => string; reload: () => Promise<void>; onOpen: (codigo: string) => void }) {
  const [chosen, setChosen] = useState<Recovery | null>(null);
  const [refusing, setRefusing] = useState<Recovery | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const { busy, error, act } = useAction(reload);
  if (!list.length && !ticket) return null;
  return <>
    {error && !chosen && <p className="warn" role="alert">{error}</p>}
    <ul>
      {list.map((r) => {
        const c = companies.find((x) => x.codigo === r.empresa), p = profiles.find((x) => x.id === r.perfil);
        return (
          <li key={r.id}>
            <Icon name="key" />
            <div>
              {c ? <button className="from" onClick={() => onOpen(c.codigo)}>{c.nome}</button> : <span>{r.empresa_digitada}, empresa não encontrada</span>}
              <b>{r.nome} pediu para recuperar o acesso</b>
              <p>{r.cargo}{r.usuario && `, usuário ${r.usuario}`}. WhatsApp {formatPhone(r.whatsapp)}, {r.email}</p>
              {r.status === 'aberto' && c && <span>{p ? `Encontrado: ${p.nome} (${p.login}), ${ROLE[p.funcao]}` : 'Não achei esta pessoa entre os usuários da empresa'}</span>}
              <span>{when(r.em)}{r.vezes > 1 && `, pediu ${r.vezes} vezes`}</span>
              {r.status !== 'aberto' && <span>{r.status === 'atendido' ? 'Novo acesso gerado' : 'Recusado'}. {r.respondido_por}, {r.respondido_em && when(r.respondido_em)}</span>}
            </div>
            {r.status === 'aberto' && <div className="acts"><button className="primary" disabled={busy} onClick={() => setChosen(r)}>Conferir e enviar</button><button disabled={busy} onClick={() => setRefusing(r)}>Recusar</button></div>}
          </li>
        );
      })}
    </ul>
    {chosen && <Check request={chosen} companies={companies} profiles={profiles} onClose={() => setChosen(null)} onSend={async (perfil) => {
      const senha = newPassword();
      const p = await access({ acao: 'atender_recuperacao', id: chosen.id, perfil, senha });
      setTicket({ empresa: entryName(p.empresa), people: [{ nome: p.nome, funcao: p.funcao, login: p.login, senha }], to: { whatsapp: chosen.whatsapp, email: chosen.email } });
      setChosen(null);
      await reload();
    }} />}
    {refusing && <Confirm title="Recusar este pedido?" text={`${refusing.nome} não é avisado pelo sistema, porque não está logado. Nenhuma senha muda.`} ok="Recusar" onClose={() => setRefusing(null)} onYes={() => act(() => access({ acao: 'atender_recuperacao', id: refusing.id, recusar: true }))} />}
    {ticket && <TicketDialog ticket={ticket} onClose={() => setTicket(null)} />}
  </>;
}

function Check({ request: r, companies, profiles, onSend, onClose }: { request: Recovery; companies: Company[]; profiles: Profile[]; onSend: (perfil: string) => Promise<void>; onClose: () => void }) {
  const [company, setCompany] = useState(r.empresa ?? '');
  const [person, setPerson] = useState(r.perfil ?? '');
  const { busy, error, act } = useAction(async () => {});
  const c = companies.find((x) => x.codigo === company), people = profiles.filter((p) => p.empresa === company && !p.excluir_em);
  const known = !!c && ((!!c.telefone && local(c.telefone) === local(r.whatsapp)) || (!!c.email && c.email.toLowerCase() === r.email));
  return (
    <Modal title="Conferir quem pediu" onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); act(() => onSend(person)); }}>
        <dl className="who-asks">
          <dt>Nome</dt><dd>{r.nome}</dd><dt>Cargo</dt><dd>{r.cargo}</dd><dt>Empresa</dt><dd>{r.empresa_digitada}</dd><dt>Usuário</dt><dd>{r.usuario || 'Não lembrou'}</dd><dt>WhatsApp</dt><dd>{formatPhone(r.whatsapp)}</dd><dt>E-mail</dt><dd>{r.email}</dd>
        </dl>
        {known ? <p className="done">O contato é o mesmo do cadastro da empresa.</p>
          : <p className="warn">Este contato não é o do cadastro da empresa. Qualquer pessoa pode preencher esse pedido: antes de enviar, confirme com a Diretoria ou Coordenadoria que é ela mesma.</p>}
        <label>Empresa<select value={company} required onChange={(e) => { setCompany(e.target.value); setPerson(''); }}><option value="">Selecione</option>{companies.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}</select></label>
        <label>De quem é o acesso<select value={person} required onChange={(e) => setPerson(e.target.value)}><option value="">Selecione</option>{people.map((p) => <option key={p.id} value={p.id} disabled={!p.ativo}>{p.nome} ({p.login}), {ROLE[p.funcao]}{p.ativo ? '' : ', bloqueado'}</option>)}</select></label>
        <p>A senha atual deixa de valer, e a pessoa cria outra ao entrar.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy || !person}>{busy ? 'Gerando' : 'Gerar senha nova'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
