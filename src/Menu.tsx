import { Activate } from './CodeDuty';
import { Brand } from './Brand';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal, Reason, values, PhoneField } from './Access';
import { Icon, type IconName } from './Icon';
import { APK, VERSION } from './native';
import { access, canEdit, code, roleOf, type User } from './session';
import { cloud } from './cloud';
import { DevicesDialog } from './Devices';
import { LogoField } from './logo';

export type MenuItem = { icon: IconName; label: string; run: () => void; count?: number; /** No celular, avisa que é melhor no computador. */ desk?: boolean } | 'line' | { title: string };

/** Menu lateral, igual para todos: muda só a lista de itens. */
export function SideMenu({ user, logo, items, onName, onClose }: { user: User; /** Tocar no nome abre a janela da conta. */ onName?: () => void; /** Logo do cliente. */ logo?: string | null; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="side" aria-label="Menu" onCancel={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div>
        <div className="side-head">
          {logo ? <img className="brand" src={logo} alt="" /> : <Brand size={44} />}
          {onName ? <button className="side-name" onClick={() => { onClose(); onName(); }}><b>{user.nome}</b><span>{user.empresaNome}</span><span>{roleOf(user)}</span></button> : <div><b>{user.nome}</b><span>{user.empresaNome}</span><span>{roleOf(user)}</span></div>}
          <button aria-label="Fechar menu" onClick={onClose}><Icon name="close" /></button>
        </div>
        <nav>
          {items.map((i, n) => (i === 'line' ? <hr key={n} /> : 'title' in i ? <h2 key={n}>{i.title}</h2> : (
            <button key={i.label} onClick={() => { onClose(); i.run(); }}><Icon name={i.icon} /><span>{i.label}</span>{!!i.count && <i>{i.count}</i>}</button>
          )))}
        </nav>
        <p>{APK && <><a href={APK}>Baixar o aplicativo Android</a><br /></>}Versão {VERSION}</p>
      </div>
    </dialog>
  );
}

export function MyAccount({ user, logo = null, onPassword, onSaved, onClose }: { user: User; logo?: string | null; onPassword: () => void; onSaved: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<'perfil' | 'empresa' | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [devices, setDevices] = useState(false), [codes, setCodes] = useState(false);
  const client = user.papel !== 'SUPORTE';
  useEffect(() => {
    if (!client) return;
    cloud!.from('pedidos').select('tipo,perfil').eq('status', 'aberto').then(({ data }) => {
      if (data) setOpen(data.filter((p) => p.tipo === 'excluir_empresa' || p.perfil === user.id).map((p) => (p.tipo === 'excluir_empresa' ? 'empresa' : 'perfil')));
    });
  }, []);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    setBusy(true);
    try {
      const r = await access({ acao: 'minha_conta', ...v });
      setNote({ ok: true, text: r.login === user.login ? 'Salvo.' : `Salvo. Na próxima vez, entre com o usuário ${r.login}.` });
      onSaved();
    } catch (err: any) {
      setNote({ ok: false, text: err.message });
    } finally { setBusy(false); }
  }
  return (
    <Modal title="Minha conta" onClose={onClose}>
      <form onSubmit={save} onChange={() => setNote(null)}>
        <label>Empresa<input value={code(user.empresaNome) === user.empresa ? user.empresaNome : user.empresa} disabled /></label>
        <p>O nome da empresa não pode ser alterado.</p>
        <label>Seu nome<input name="nome" defaultValue={user.nome} maxLength={80} required /></label>
        <label>Usuário<input name="login" defaultValue={user.login} maxLength={40} autoCapitalize="none" autoComplete="username" required /></label>
        {note && <p className={note.ok ? 'done' : 'warn'} role="status">{note.text}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" onClick={onPassword}>Trocar senha</button><button type="button" onClick={onClose}>Fechar</button></div>
      </form>
      {client && user.funcao !== 'VISITANTE' && <PhoneField id={user.id} value={user.telefone ?? ''} onSaved={onSaved} />}
      <div className="row"><button onClick={() => setDevices(true)}>Aparelhos conectados</button>{user.papel !== 'TECNICO' && <button onClick={() => setCodes(true)}>Código no celular</button>}</div>
      {codes && <Activate user={user} onClose={() => setCodes(false)} />}
      {devices && <DevicesDialog onClose={() => setDevices(false)} />}
      {canEdit(user) && <LogoField image={logo} onChange={onSaved} />}
      {client && (
        <div className="leave">
          <h3>Excluir</h3>
          <p>O pedido vai para o suporte. Depois que ele confirmar, o acesso acaba na hora e os dados saem do sistema em 30 dias.</p>
          <div className="row">
            <button className="danger" disabled={open.includes('perfil')} onClick={() => setAsking('perfil')}>{open.includes('perfil') ? 'Exclusão do perfil pedida' : 'Pedir exclusão do meu perfil'}</button>
            {user.papel === 'ADM' && <button className="danger" disabled={open.includes('empresa')} onClick={() => setAsking('empresa')}>{open.includes('empresa') ? 'Exclusão da empresa pedida' : 'Pedir exclusão da empresa'}</button>}
          </div>
        </div>
      )}
      {asking && <Reason danger title={asking === 'perfil' ? 'Pedir a exclusão do seu perfil?' : `Pedir a exclusão de ${user.empresaNome}?`} ok="Enviar pedido" label="Motivo (opcional)" onClose={() => setAsking(null)}
        text={asking === 'perfil' ? 'Você perde o acesso quando o suporte confirmar. Seu nome e seu usuário saem do sistema em 30 dias.' : 'Todas as pessoas perdem o acesso quando o suporte confirmar. Mapas, usuários e auditoria saem do sistema em 30 dias.'}
        onSend={async (motivo) => { await access({ acao: 'pedir_exclusao', tipo: asking, motivo }); setOpen((o) => [...o, asking]); }} />}
    </Modal>
  );
}
