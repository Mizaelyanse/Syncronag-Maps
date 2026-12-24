import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import type { User } from './session';
import { Modal } from './Access';
import { Icon } from './Icon';
import { when } from './auditLog';

export const CATEGORY: Record<string, string> = { geral: 'Geral', pagamento: 'Pagamento', manutencao: 'Manutenção', urgente: 'Urgente' };
type Notice = { id: string; titulo: string; texto: string; categoria: string; em: string; read: boolean };

function useNotices(user: User) {
  const [list, setList] = useState<Notice[]>([]);
  const load = useCallback(async () => {
    const [a, l] = await Promise.all([
      cloud!.from('avisos').select('id,titulo,texto,categoria,em').order('em', { ascending: false }).limit(50),
      cloud!.from('avisos_lidos').select('aviso').eq('usuario', user.id),
    ]);
    if (!a.data || !l.data) return;
    const read = new Set(l.data.map((x) => x.aviso));
    setList(a.data.map((n) => ({ ...n, read: read.has(n.id) })));
  }, [user.id]);
  useEffect(() => {
    load();
    const wake = () => { if (document.visibilityState === 'visible') load(); };
    const every = setInterval(wake, 120000);
    document.addEventListener('visibilitychange', wake);
    const channel = cloud!.channel(`avisos-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'avisos', filter: `empresa=eq.${user.empresa}` }, () => load())
      .subscribe();
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', wake); cloud!.removeChannel(channel); };
  }, [load]);
  const markRead = async (ids: string[]) => {
    setList((l) => l.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)));
    await cloud!.from('avisos_lidos').upsert(ids.map((aviso) => ({ aviso, usuario: user.id })), { ignoreDuplicates: true });
  };
  return { list, markRead };
}

/** Sino do cabeçalho. Notificação nova abre sozinha, menos no meio de um desenho. */
export function Notices({ user, quiet, open, setOpen }: { user: User; quiet: boolean; open: boolean; setOpen: (v: boolean) => void }) {
  const { list, markRead } = useNotices(user);
  const fresh = list.filter((n) => !n.read);
  const popup = !open && !quiet && !user.trocarSenha && fresh.length > 0;
  const close = () => {
    if (fresh.length) markRead(fresh.map((n) => n.id));
    setOpen(false);
  };
  const shown = popup ? fresh : list;
  return <>
    <button className="bell" aria-label={fresh.length ? `Notificações, ${fresh.length} novas` : 'Notificações'} onClick={() => setOpen(true)}><Icon name="bell" />{fresh.length > 0 && <i>{fresh.length}</i>}</button>
    {(open || popup) && (
      <Modal title={popup ? 'Nova notificação' : 'Notificações'} onClose={close}>
        {shown.length ? <ul className="log">{shown.map((n) => <li key={n.id}><div>{n.categoria !== 'geral' && <em className={`tag ${n.categoria}`}>{CATEGORY[n.categoria] ?? n.categoria}</em>}<b>{n.titulo}</b><p>{n.texto}</p><span>{when(n.em)}</span></div></li>)}</ul> : <p>Nenhuma notificação.</p>}
        <div className="row"><button className="primary" onClick={close}>Entendi</button></div>
      </Modal>
    )}
  </>;
}
