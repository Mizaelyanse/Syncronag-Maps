import type { SyncState } from './store';

const LABEL: Record<SyncState, string> = { off: 'Conectando', busy: 'Sincronizando', ok: 'Sincronizado', offline: 'Sem conexão', error: 'Falha ao sincronizar' };

/** Situação da sincronização. Clicar sincroniza na hora. */
export function SyncStatus({ sync, dirty, onSync }: { sync: SyncState; dirty: boolean; onSync: () => void }) {
  const sending = sync === 'ok' && dirty;
  return <button className="status" title={`${sending ? 'Enviando' : LABEL[sync]}. Clique para sincronizar agora.`} onClick={onSync}><i className={sending ? 'busy' : sync} /><span>{sending ? 'Enviando' : LABEL[sync]}</span></button>;
}
