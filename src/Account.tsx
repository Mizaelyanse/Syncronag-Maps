import { useState } from 'react';
import { PAPEL, type User } from './session';
import type { SyncState } from './store';

const LABEL: Record<SyncState, string> = { off: 'Conectando', busy: 'Sincronizando', ok: 'Sincronizado', offline: 'Sem conexão', error: 'Falha ao sincronizar' };

type Props = {
  user: User | null; sync: SyncState; dirty: boolean;
  onSync: () => Promise<boolean>; onSignOut: () => Promise<void>; onLogin: () => void; onTeam: () => void; onAudit: () => void; onPassword: () => void; notify: (text: string) => void;
};

export function Account({ user, sync, dirty, onSync, onSignOut, onLogin, onTeam, onAudit, onPassword, notify }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!user) return <button className="primary" onClick={onLogin}>Entrar</button>;

  async function out() {
    setBusy(true);
    try {
      if (!(await onSync()) && user!.papel === 'ADM') return notify('Ainda há alterações não enviadas. Conecte-se à internet antes de sair.');
      await onSignOut();
    } catch {
      notify('Não consegui sair. Verifique a internet e tente de novo.');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }
  const go = (fn: () => void) => () => { setOpen(false); fn(); };

  return (
    <div className="menu">
      <button className="status" aria-expanded={open} onClick={() => setOpen(!open)}><i className={sync === 'ok' && dirty ? 'busy' : sync} />{sync === 'ok' && dirty ? 'Enviando' : LABEL[sync]}</button>
      {open && <>
        <div className="shade" onClick={() => setOpen(false)} />
        <div className="menu-list">
          <p><b>{user.nome}</b><br />{user.empresaNome} · {PAPEL[user.papel]}</p>
          {user.papel === 'ADM' && <button onClick={go(onTeam)}>Usuários da empresa</button>}
          {user.papel === 'ADM' && <button onClick={go(onAudit)}>Auditoria</button>}
          <button onClick={go(onPassword)}>Trocar minha senha</button>
          <button onClick={go(onSync)}>Sincronizar agora</button>
          <button disabled={busy} onClick={out}>Sair</button>
        </div>
      </>}
    </div>
  );
}
