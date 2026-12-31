import { useCallback, useEffect, useState } from 'react';
import { Reason, useAction } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';
import { Icon } from './Icon';
import { access } from './session';

export type Permit = { id: string; empresa: string | null; descricao: string; motivo: string; por_nome: string; em: string; status: 'aberto' | 'autorizado' | 'negado'; respondido_em: string | null; resposta: string };
/** O que o ajudante pediu e o Desenvolvedor responde. O servidor já entrega só os pedidos que cada um pode ver. */
export function usePermits() {
  const [list, setList] = useState<Permit[]>([]);
  const load = useCallback(async () => { const { data } = await cloud!.from('autorizacoes').select('id,empresa,descricao,motivo,por_nome,em,status,respondido_em,resposta').order('em', { ascending: false }).limit(200); if (data) setList(data as Permit[]); }, []);
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  return { list, load };
}
export function Permits({ list, dev, reload }: { list: Permit[]; dev: boolean; reload: () => Promise<void> }) {
  const { busy, error, act } = useAction(reload), [refusing, setRefusing] = useState<Permit | null>(null);
  if (!list.length) return null;
  return <>
    {error && <p className="warn" role="alert">{error}</p>}
    <ul>{list.map((p) => <li key={p.id}><Icon name="lock" /><div><span>{p.status === 'aberto' ? (dev ? `${p.por_nome} pede autorização` : 'Esperando o Desenvolvedor') : p.status === 'autorizado' ? 'Autorizado' : 'Negado'}</span><b>{p.descricao}</b>{p.motivo && <p>{p.motivo}</p>}{p.resposta && <p>Resposta: {p.resposta}</p>}<span>{when(p.em)}{p.respondido_em && `. Respondido em ${when(p.respondido_em)}`}</span></div>
      {dev && p.status === 'aberto' && <div className="acts"><button className="primary" disabled={busy} onClick={() => act(async () => { await access({ acao: 'responder_autorizacao', id: p.id, sim: true }); }, 'Autorizado.')}>Autorizar</button><button disabled={busy} onClick={() => setRefusing(p)}>Negar</button></div>}</li>)}</ul>
    {refusing && <Reason title="Negar o pedido?" text={refusing.descricao} label="Por que (opcional)" ok="Negar" onClose={() => setRefusing(null)} onSend={async (resposta) => { await access({ acao: 'responder_autorizacao', id: refusing.id, sim: false, resposta }); await reload(); }} />}
  </>;
}
