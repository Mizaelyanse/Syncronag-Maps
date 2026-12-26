import { useEffect, useState } from 'react';
import { action, type Entry } from '../auditLog';
import { cloud } from '../cloud';
import type { User } from '../session';

const SHOWN = 18;
/** O que está acontecendo na empresa, na hora. Só o administrador pode ler a auditoria. */
export function useFeed(user: User | null, on: boolean) {
  const [list, setList] = useState<Entry[]>([]);
  useEffect(() => {
    if (!on || !cloud || !user) return;
    let live = true;
    const load = async () => { const { data } = await cloud!.from('auditoria').select('id,em,por_nome,papel,tipo,alvo,antes,depois').eq('empresa', user.empresa).order('id', { ascending: false }).limit(SHOWN); if (live && data) setList(data as Entry[]); };
    load();
    const channel = cloud.channel(`auditoria:${user.id}`).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'auditoria', filter: `empresa=eq.${user.empresa}` }, ({ new: n }: any) => { if (n?.id) setList((l) => [n as Entry, ...l.filter((x) => x.id !== n.id)].slice(0, SHOWN)); }).subscribe((s) => { if (s === 'SUBSCRIBED') load(); });
    const wake = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', wake);
    return () => { live = false; cloud!.removeChannel(channel); document.removeEventListener('visibilitychange', wake); };
  }, [on, user?.id]);
  return list;
}

const stamp = (iso: string) => { const d = new Date(iso), now = new Date(), t = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === now.toDateString() ? t : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${t}`; };
/** "Marcos criou…", e não "Marcos Criou…". Sigla continua como está. */
const said = (e: Entry) => { const t = action(e); return /^[A-ZÀ-Ú][a-zà-ú]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t; };
/** No celular, as últimas ficam na folha, paradas. */
export const Recent = ({ list, onOpen }: { list: Entry[]; onOpen: () => void }) => (list.length ? <section className="recent" aria-label="Últimas atividades"><h2>Agora há pouco</h2><ul>{list.slice(0, 5).map((e) => <li key={e.id}><time>{stamp(e.em)}</time><span><b>{e.por_nome.split(' ')[0]}</b> {said(e)}</span></li>)}</ul><button onClick={onOpen}>Ver a auditoria</button></section> : null);
/** Faixa que passa embaixo do mapa. O mais novo fica parado à esquerda; os outros passam. */
export function Ticker({ list, onOpen }: { list: Entry[]; onOpen: () => void }) {
  const [last, ...rest] = list, text = rest.map((e) => e.alvo).join('');
  return (
    <button className="ticker" onClick={onOpen} title="Abrir a auditoria">
      {!last ? <span className="none">O que acontecer na fazenda passa por aqui.</span> : <>
        <span className="newest" key={last.id}><time>{stamp(last.em)}</time><b>{last.por_nome.split(' ')[0]}</b>{said(last)}</span>
        <span className="belt" aria-hidden="true"><span key={rest[0]?.id} style={{ animationDuration: `${Math.max(30, text.length * 0.2)}s` }}>{rest.map((e) => <span key={e.id}><time>{stamp(e.em)}</time><b>{e.por_nome.split(' ')[0]}</b>{said(e)}</span>)}</span></span>
      </>}
    </button>
  );
}
