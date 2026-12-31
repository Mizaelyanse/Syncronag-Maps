import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { SyncState } from './store';

const LABEL: Record<SyncState, string> = { off: 'Conectando', busy: 'Sincronizando', ok: 'Sincronizado', offline: 'Sem conexão', error: 'Falha ao sincronizar' };

/** Situação da sincronização. Clicar sincroniza na hora. */
export function SyncStatus({ sync, dirty, onSync }: { sync: SyncState; dirty: boolean; onSync: () => void }) {
  const sending = sync === 'ok' && dirty;
  return <button className={`status ${sending ? 'busy' : sync}`} aria-label={sending ? 'Enviando' : LABEL[sync]} title={`${sending ? 'Enviando' : LABEL[sync]}. Clique para sincronizar agora.`} onClick={onSync}><i className={sending ? 'busy' : sync} /><span>{sending ? 'Enviando' : LABEL[sync]}</span></button>;
}

/** O que a ficha precisa saber para dizer a verdade sobre o que foi salvo. */
export const SaveState = createContext<{ sync: SyncState; dirty: boolean; on: boolean }>({ sync: 'ok', dirty: false, on: false });
/** Diz a hora em que a mudança foi salva de verdade. Antes de mudar algo, só explica que salva sozinho. */
export function SavedMark() {
  const { sync, dirty, on } = useContext(SaveState), was = useRef(false), [at, setAt] = useState('');
  useEffect(() => { if (dirty) { was.current = true; setAt(''); } else if (was.current) { was.current = false; setAt(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }).replace(':', 'h')); } }, [dirty]);
  if (dirty && on) return <span className="saved-mark" role="status">{sync === 'offline' ? 'Guardado aqui, falta enviar' : sync === 'error' ? 'Guardado aqui, vou tentar de novo' : 'Salvando'}</span>;
  return at ? <span className="saved-mark ok" role="status"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M7 12.500l3.300 3.300L17 9" /></svg>Salvo às {at}</span> : <span className="saved-mark">Salva sozinho</span>;
}
