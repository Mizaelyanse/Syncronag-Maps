import { useCallback, useEffect, useState } from 'react';
import { Confirm, useAction } from './Access';
import { cloud } from './cloud';
import { formatPhone } from './doc';
import { when } from './auditLog';
import { Icon } from './Icon';
import { access } from './session';

/** Quem pediu acesso na página de vendas. */
export type Lead = { id: string; nome: string; telefone: string; fazenda: string; cidade: string; area: string; mensagem: string; em: string; vezes: number; status: 'aberto' | 'atendido' | 'recusado'; empresa: string | null; respondido_por: string | null; respondido_em: string | null };
const AREA: Record<string, string> = { 'ate-100': 'até 100 ha', '100-500': 'de 100 a 500 ha', '500-2000': 'de 500 a 2.000 ha', 'mais-2000': 'mais de 2.000 ha' };

/** Pedidos de acesso, ao vivo. */
export function useLeads() {
  const [list, setList] = useState<Lead[]>([]);
  const load = useCallback(async () => {
    const { data } = await cloud!.from('interessados').select('id,nome,telefone,fazenda,cidade,area,mensagem,em,vezes,status,empresa,respondido_por,respondido_em').order('em', { ascending: false }).limit(300);
    if (data) setList(data as Lead[]);
  }, []);
  useEffect(() => {
    load();
    let t = 0;
    const soon = () => { clearTimeout(t); t = window.setTimeout(load, 300); };
    const channel = cloud!.channel('interessados-suporte').on('postgres_changes', { event: '*', schema: 'public', table: 'interessados' }, soon).subscribe((s) => { if (s === 'SUBSCRIBED') soon(); });
    return () => { clearTimeout(t); cloud!.removeChannel(channel); };
  }, [load]);
  return { list, load };
}

export function Leads({ list, reload, onCreate }: { list: Lead[]; reload: () => Promise<void>; onCreate: (lead: Lead) => void }) {
  const [refusing, setRefusing] = useState<Lead | null>(null);
  const { busy, error, act } = useAction(reload);
  if (!list.length) return null;
  const wa = (l: Lead) => `https://wa.me/${l.telefone.length <= 11 ? '55' : ''}${l.telefone}?text=${encodeURIComponent(`Olá, ${l.nome.split(' ')[0]}! Aqui é da Syncronag. Recebemos o seu pedido de acesso ao Syncronag Maps para a ${l.fazenda}.`)}`;
  return <>
    {error && <p className="warn" role="alert">{error}</p>}
    <ul>{list.map((l) => (
      <li key={l.id}>
        <Icon name="user" />
        <div>
          <span>{l.fazenda}, {l.cidade}, {AREA[l.area]}</span>
          <b>{l.nome} pediu acesso ao sistema</b>
          <p>WhatsApp {formatPhone(l.telefone)}</p>
          {l.mensagem && <p>{l.mensagem}</p>}
          <span>{when(l.em)}{l.vezes > 1 && `, pediu ${l.vezes} vezes`}</span>
          {l.status !== 'aberto' && <span>{l.status === 'atendido' ? 'Empresa liberada' : 'Arquivado'}. {l.respondido_por}, {l.respondido_em && when(l.respondido_em)}</span>}
        </div>
        {l.status === 'aberto' && <div className="acts"><button className="primary" disabled={busy} onClick={() => onCreate(l)}>Liberar empresa</button><a className="button" href={wa(l)} target="_blank" rel="noreferrer">WhatsApp</a><button disabled={busy} onClick={() => setRefusing(l)}>Arquivar</button></div>}
      </li>
    ))}</ul>
    {refusing && <Confirm title="Arquivar este pedido?" text={`${refusing.nome} não é avisado pelo sistema. O pedido fica em Ver respondidas.`} ok="Arquivar" onClose={() => setRefusing(null)} onYes={() => act(() => access({ acao: 'responder_interessado', id: refusing.id, recusar: true }))} />}
  </>;
}

const today = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
export const trialText = (c: { teste_ate?: string | null }) => { if (!c.teste_ate) return ''; const n = Math.round((Date.parse(c.teste_ate) - Date.parse(today())) / 864e5), d = c.teste_ate.split('-').reverse().join('/'); return n < 0 ? `Teste terminou em ${d}` : n === 0 ? 'Teste termina hoje' : `Em teste até ${d}, ${n === 1 ? 'falta 1 dia' : `faltam ${n} dias`}`; };

/** Prazo de teste: ao vencer, a empresa bloqueia sozinha e nada é apagado. */
export function Trial({ dev, company: c, reload }: { dev: boolean; company: { codigo: string; ativa: boolean; teste_ate?: string | null }; reload: () => Promise<void> }) {
  const { busy, error, act } = useAction(reload);
  const put = (dias: number | null) => act(() => access({ acao: 'definir_teste', empresa: c.codigo, dias }));
  return (
    <section className="trial">
      <h3>Prazo de teste</h3>
      <p>{c.teste_ate ? `${trialText(c)}.` : 'Esta empresa é cliente, sem prazo.'} {c.teste_ate ? 'Ao vencer, ela bloqueia sozinha, e tudo que foi cadastrado fica guardado.' : 'Para dar um teste, escolha quantos dias.'}</p>
      <div className="row">{(dev ? [7, 15, 30] : [7, 15]).map((n) => <button key={n} disabled={busy} onClick={() => put(n)}>{c.teste_ate ? `Mais ${n} dias` : `Testar por ${n} dias`}</button>)}{c.teste_ate && <button className="primary" disabled={busy} onClick={() => put(null)}>Virou cliente</button>}</div>
      {error && <p className="warn" role="alert">{error}</p>}
    </section>
  );
}
