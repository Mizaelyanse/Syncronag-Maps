import { TvsOf } from './TvsOf';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { cloud } from './cloud';
import { access } from './session';
import { Confirm, Reason, useAction } from './Access';
import { Icon, type IconName } from './Icon';
import { when } from './auditLog';
import { PLUGINS } from './pluginCatalog';
import type { SealRow } from './Seal';
import { SendSeal } from './SendSeal';

export type Request = {
  id: string; empresa: string; tipo: 'plugin' | 'excluir_perfil' | 'excluir_empresa' | 'selo'; plugin: string | null; perfil: string | null; perfil_nome: string;
  de: string | null; ate: string | null; motivo: string; por_nome: string; em: string; status: 'aberto' | 'atendido' | 'recusado'; resposta: string; respondido_por: string | null; respondido_em: string | null; whatsapp: string; /** Já emitido, esperando o envio. */ selo: string | null;
};

const br = (d: string | null) => (d ? d.split('-').reverse().join('/') : '');
const ICON: Record<Request['tipo'], IconName> = { plugin: 'plugin', excluir_perfil: 'user', excluir_empresa: 'file', selo: 'audit' };
export const requestTitle = (r: Request) => ({
  plugin: `Pediu o plugin ${PLUGINS.find((p) => p.id === r.plugin)?.name ?? r.plugin}`,
  excluir_perfil: `Pediu para excluir o perfil de ${r.perfil_nome}`,
  excluir_empresa: 'Pediu para excluir a empresa',
  selo: `Pediu auditoria com selo, de ${br(r.de)} a ${br(r.ate)}`,
})[r.tipo];

/** Pedidos dos clientes, atualizados ao vivo. */
export function useRequests() {
  const [list, setList] = useState<Request[] | null>(null);
  const load = useCallback(async () => {
    const [open, done] = await Promise.all([
      cloud!.from('pedidos').select('*').eq('status', 'aberto').order('em', { ascending: false }).limit(200),
      cloud!.from('pedidos').select('*').neq('status', 'aberto').order('respondido_em', { ascending: false }).limit(50),
    ]);
    if (open.data && done.data) setList([...(open.data as Request[]), ...(done.data as Request[])]);
  }, []);
  useEffect(() => {
    load();
    let t = 0;
    const soon = () => { clearTimeout(t); t = window.setTimeout(load, 300); };
    const channel = cloud!.channel('pedidos-suporte').on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, soon).subscribe((s) => { if (s === 'SUBSCRIBED') soon(); });
    return () => { clearTimeout(t); cloud!.removeChannel(channel); };
  }, [load]);
  return { list, load };
}

/** Caixa do suporte: o que os clientes pediram, com a resposta ali mesmo. */
export function Inbox({ list, extra, names, phones, reload, onOpen }: { list: Request[]; /** Pedidos de recuperação de acesso, que têm uma resposta própria. */ extra: { open: number; done: number; show: (history: boolean) => ReactNode }; names: Record<string, string>; /** Telefone do cadastro, para quando o pedido não traz o WhatsApp. */ phones: Record<string, string>; reload: () => Promise<void>; onOpen: (empresa: string) => void }) {
  const [history, setHistory] = useState(false);
  const [all, setAll] = useState(false);
  const [refusing, setRefusing] = useState<Request | null>(null);
  const [confirming, setConfirming] = useState<Request | null>(null);
  const { busy, error, act } = useAction(reload);
  const open = list.filter((r) => r.status === 'aberto'), done = list.filter((r) => r.status !== 'aberto');

  const shown = history ? done : all ? open : open.slice(0, 3);

  const [sending, setSending] = useState<{ seal: SealRow; request: Request } | null>(null);
  /** Emite uma vez só: voltar ao pedido reabre o mesmo selo. */
  const send = (r: Request) => act(async () => {
    const codigo = r.selo ?? (await access({ acao: 'emitir_selo', empresa: r.empresa, de: r.de, ate: r.ate, pedido: r.id, enviar: true })).codigo;
    const { data } = await cloud!.from('auditoria_selos').select('*').eq('codigo', codigo).single();
    if (!data) throw new Error('O selo foi emitido, mas não consegui abrir. Tente de novo.');
    setSending({ seal: data as SealRow, request: r });
  });
  const accept = (r: Request) => r.tipo === 'selo' ? send(r) : act(() => access(
    r.tipo === 'plugin' ? { acao: 'definir_plugin', empresa: r.empresa, plugin: r.plugin, ativo: true }
      : r.tipo === 'excluir_perfil' ? { acao: 'excluir_usuario', id: r.perfil }
        : { acao: 'excluir_empresa', empresa: r.empresa }));
  const label = { plugin: 'Ativar plugin', excluir_perfil: 'Excluir perfil', excluir_empresa: 'Excluir empresa', selo: 'Emitir e enviar' };
  const risky = (r: Request) => r.tipo === 'excluir_perfil' || r.tipo === 'excluir_empresa';

  return (
    <section className="inbox" aria-label="Pedidos dos clientes">
      <div className="bar"><h2>Notificações{open.length + extra.open > 0 && <i>{open.length + extra.open}</i>}</h2>{done.length + extra.done > 0 && <button onClick={() => setHistory(!history)}>{history ? 'Ver abertas' : 'Ver respondidas'}</button>}</div>
      {error && <p className="warn" role="alert">{error}</p>}
      {extra.show(history)}
      {shown.length ? <>
        <ul>
          {shown.map((r) => (
            <li key={r.id}>
              <Icon name={ICON[r.tipo]} />
              <div>
                <button className="from" onClick={() => onOpen(r.empresa)}>{names[r.empresa] ?? r.empresa}</button>
                <b>{requestTitle(r)}</b>
                {r.motivo && <p>{r.motivo}</p>}
                <span>{r.por_nome}, {when(r.em)}</span>
                {r.status !== 'aberto' && <span>{r.status === 'atendido' ? 'Atendido' : `Recusado: ${r.resposta}`}. {r.respondido_por}, {r.respondido_em && when(r.respondido_em)}</span>}
              </div>
              {r.status === 'aberto' && <div className="acts"><button className="primary" disabled={busy} onClick={() => (risky(r) ? setConfirming(r) : accept(r))}>{r.selo ? 'Enviar auditoria' : label[r.tipo]}</button><button disabled={busy} onClick={() => setRefusing(r)}>Recusar</button></div>}
            </li>
          ))}
        </ul>
        {!history && open.length > 3 && <button className="more" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver as ${open.length} notificações`}</button>}
      </> : !(history ? extra.done : extra.open) && <p className="empty">{history ? 'Nenhum pedido respondido.' : 'Nenhum pedido aberto. Quando um cliente pedir um plugin, uma exclusão, uma auditoria ou um acesso novo, aparece aqui.'}</p>}
      {sending && <SendSeal seal={sending.seal} phone={sending.request.whatsapp || phones[sending.request.empresa] || ''} who={sending.request.por_nome} request={sending.request.id} onSent={reload} onClose={() => { setSending(null); reload(); }} />}
      {refusing && <Reason title="Recusar o pedido?" text={`${names[refusing.empresa] ?? refusing.empresa}: ${requestTitle(refusing).toLowerCase()}.`} label="Motivo, que o cliente vai receber" ok="Recusar pedido" required onClose={() => setRefusing(null)} onSend={async (resposta) => { await access({ acao: 'recusar_pedido', id: refusing.id, resposta }); await reload(); }} />}
      {confirming && <Confirm title={confirming.tipo === 'excluir_perfil' ? `Excluir ${confirming.perfil_nome}?` : `Excluir ${names[confirming.empresa]}?`} ok={label[confirming.tipo]}
        text={confirming.tipo === 'excluir_perfil' ? 'A pessoa perde o acesso agora, e os dados dela saem do sistema em 30 dias. Até lá você pode desfazer na pasta da empresa.' : 'Todos os usuários perdem o acesso agora. Mapas, usuários e auditoria saem do sistema em 30 dias. Até lá você pode restaurar a empresa.'}
        onYes={() => accept(confirming)} onClose={() => setConfirming(null)}>{confirming.tipo === 'excluir_empresa' && <TvsOf company={confirming.empresa} />}</Confirm>}
    </section>
  );
}
