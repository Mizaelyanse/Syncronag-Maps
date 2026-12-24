import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal, values } from './Access';
import { Icon, type IconName } from './Icon';
import { isApp, SITE, VERSION } from './native';
import { access, code, PAPEL, type User } from './session';

export type MenuItem = { icon: IconName; label: string; run: () => void; count?: number } | 'line';

/** Menu lateral, igual para suporte, administrador e técnico: muda só a lista de itens. */
export function SideMenu({ user, items, onClose }: { user: User; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="side" aria-label="Menu" onCancel={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div>
        <div className="side-head">
          <img src="./icon.svg" alt="" width="44" height="44" />
          <div><b>{user.nome}</b><span>{user.empresaNome}</span><span>{PAPEL[user.papel]}</span></div>
          <button aria-label="Fechar menu" onClick={onClose}><Icon name="close" /></button>
        </div>
        <nav>
          {items.map((i, n) => (i === 'line' ? <hr key={n} /> : (
            <button key={i.label} onClick={() => { onClose(); i.run(); }}><Icon name={i.icon} /><span>{i.label}</span>{!!i.count && <i>{i.count}</i>}</button>
          )))}
        </nav>
        <p>{!isApp && <><a href={`${SITE}syncronag-maps.apk`}>Baixar o aplicativo Android</a><br /></>}Versão {VERSION}</p>
      </div>
    </dialog>
  );
}

export function MyAccount({ user, onPassword, onSaved, onClose }: { user: User; onPassword: () => void; onSaved: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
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
    </Modal>
  );
}

export function Plugins({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Plugins" onClose={onClose}>
      <p>Ainda não há plugins para o Syncronag Maps. Quando lançarmos o primeiro, ele aparece aqui para você ativar.</p>
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
