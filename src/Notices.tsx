import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import type { User } from './session';
import { Modal } from './Access';
import { Icon } from './Icon';
import { read, write } from './storage';
import { Activate, dutyText, useDuty } from './CodeDuty';
import { when } from './auditLog';

export const CATEGORY: Record<string, string> = { geral: 'Geral', pagamento: 'Pagamento', manutencao: 'Manutenção', urgente: 'Urgente' };
type Notice = { /** Lembrete da conta: fica até ativar. */ pin?: boolean; id: string; titulo: string; texto: string; categoria: string; em: string; read: boolean };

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

/** Quanto o aviso novo fica embaixo do sino antes de sumir. Ele continua na lista, com o número no sino. */
const SHOW = 8000;
/** Embaixo do sino, sem cobrir o trabalho: a chefia e o Escritório clicam se quiserem ler. O urgente espera o toque. */
function BellCard({ list, onRead, onHide }: { list: Notice[]; onRead: () => void; onHide: () => void }) {
  const n = list[0], stay = list.some((x) => x.categoria === 'urgente'), key = list.map((x) => x.id).join();
  useEffect(() => { if (stay) return; const t = setTimeout(onHide, SHOW); return () => clearTimeout(t); }, [key, stay]);
  // a seta aponta para o sino, onde ele estiver
  const [x] = useState(() => { const b = document.querySelector('.bell')?.getBoundingClientRect(); return b ? Math.max(12, Math.min(300, innerWidth - 14 - b.right + b.width / 2 - 6)) : 18; });
  return <div style={{ ['--x' as string]: `${x}px` }} className={`bell-card ${stay ? 'urgente' : ''}`} role="status"><button className="read" onClick={onRead}><b>{n.titulo}</b><span>{n.texto}</span>{list.length > 1 && <small>e mais {list.length - 1}</small>}</button><button className="shut" aria-label="Fechar o aviso" onClick={onHide}><Icon name="close" /></button></div>;
}

/** Sino do cabeçalho. No operador, a notificação nova abre sozinha, menos no meio de um desenho. */
export function Notices({ user, quiet, open, setOpen }: { user: User; quiet: boolean; open: boolean; setOpen: (v: boolean) => void }) {
  const { list: sent, markRead } = useNotices(user), { duty, load: loadDuty } = useDuty(user), [activating, setActivating] = useState(false);
  // o lembrete da conta aparece embaixo do sino uma vez por dia, e fica na lista até ativar
  const about = dutyText(duty, user.papel === 'SUPORTE'), today = new Date().toDateString(), pin: Notice | null = about && { id: `conta:${today}`, titulo: about.titulo, texto: about.texto, categoria: about.hard ? 'urgente' : 'geral', em: '', read: false, pin: true };
  const list = pin ? [pin, ...sent] : sent;
  const fresh = list.filter((n) => !n.read);
  /** Já passou embaixo do sino neste aparelho: não aparece de novo a cada vez que abre. */
  const SEEN = `syncronag-maps:avisos-vistos:${user.id}`, [seen, setSeen] = useState<string[]>(() => read(SEEN) ?? []);
  const small = user.papel !== 'TECNICO', ready = !open && !quiet && !user.trocarSenha, cards = small && ready ? fresh.filter((n) => !seen.includes(n.id)) : [];
  const hide = () => { const next = [...cards.map((n) => n.id), ...seen].slice(0, 80); setSeen(next); write(SEEN, next); };
  const popup = !small && ready && fresh.length > 0;
  const close = () => {
    const real = fresh.filter((n) => !n.pin).map((n) => n.id); if (real.length) markRead(real);
    setOpen(false);
  };
  const shown = popup ? fresh : list;
  return <>
    <button className="bell" aria-label={fresh.length ? `Notificações, ${fresh.length} ${fresh.length === 1 ? 'nova' : 'novas'}` : 'Notificações'} onClick={() => setOpen(true)}><Icon name="bell" />{fresh.length > 0 && <i>{fresh.length}</i>}</button>
    {cards.length > 0 && <BellCard list={cards} onHide={hide} onRead={() => { hide(); setOpen(true); }} />}
    {activating && <Activate user={user} onClose={() => { setActivating(false); loadDuty(); }} />}
    {(open || popup) && (
      <Modal title={popup ? 'Nova notificação' : 'Notificações'} onClose={close}>
        {shown.length ? <ul className="log">{shown.map((n) => <li key={n.id}><div>{n.categoria !== 'geral' && <em className={`tag ${n.categoria}`}>{CATEGORY[n.categoria] ?? n.categoria}</em>}<b>{n.titulo}</b><p>{n.texto}</p>{n.pin ? <button className="primary" onClick={() => { setOpen(false); setActivating(true); }}>Ativar</button> : <span>{when(n.em)}</span>}</div></li>)}</ul> : <p>Nenhuma notificação.</p>}
        <div className="row"><button className="primary" onClick={close}>Entendi</button></div>
      </Modal>
    )}
  </>;
}
