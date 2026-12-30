import { useCallback, useEffect, useState } from 'react';
import { useAction } from './Access';
import { when } from './auditLog';
import { cloud } from './cloud';
import { Icon } from './Icon';
import type { User } from './session';
import { sketch, type Service } from './servico/store';
import type { WorkData } from './servico/workReport';
import { WorkReportView } from './servico/WorkReport';

export type Relato = { id: string; empresa: string; titulo: string; texto: string | null; por_nome: string | null; em: string; visto_em: string | null };
/** O que os clientes mandaram para o suporte, com o relatório do serviço junto. */
export function useRelatos() {
  const [list, setList] = useState<Relato[]>([]);
  const load = useCallback(async () => { const { data } = await cloud!.from('suporte_relatos').select('id,empresa,titulo,texto,por_nome,em,visto_em').order('em', { ascending: false }).limit(200); if (data) setList(data as Relato[]); }, []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, []);
  return { list, load };
}
export function Relatos({ list, names, me, reload, onVisit }: { /** Vira um atendimento, com o assunto pronto. */ onVisit: (r: Relato) => void; list: Relato[]; names: Record<string, string>; me: User; reload: () => Promise<void> }) {
  const { busy, error, act } = useAction(reload), [open, setOpen] = useState<{ r: Relato; service: Service; data: WorkData & { area: Service['contorno'] } } | null>(null);
  if (!list.length) return null;
  const see = (r: Relato) => act(async () => {
    const { data } = await cloud!.from('suporte_relatos').select('resumo').eq('id', r.id).single(), x = (data as { resumo: { servico: Service; pinturas: string[] | null; tempos: WorkData['times'][number]['trechos'][] | null } } | null)?.resumo;
    if (!x?.servico?.contorno) throw new Error('Este relatório veio sem o mapa.');
    const texts = (x.pinturas ?? []).filter(Boolean), s = { ...x.servico, operador: null } as Service;
    setOpen({ r, service: s, data: { area: s.contorno, sketch: sketch(s, texts), sheets: texts.map((pintura, i) => ({ por: String(i), pintura })), times: (x.tempos ?? []).map((trechos, i) => ({ folha: String(i), trechos, minutos: null })), fixed: [], troubles: [] } });
  });
  return <>
    {error && <p className="warn" role="alert">{error}</p>}
    <ul>{list.map((r) => (
      <li key={r.id}><Icon name="file" /><div><span>{names[r.empresa] ?? r.empresa}</span><b>Relatório de serviço: {r.titulo}</b>{r.texto && <p>{r.texto}</p>}<span>{r.por_nome}, {when(r.em)}{r.visto_em && `. Visto em ${when(r.visto_em)}`}</span></div>
        <div className="acts"><button onClick={() => onVisit(r)}>Registrar atendimento</button><button className={r.visto_em ? '' : 'primary'} disabled={busy} onClick={() => see(r)}>Ver relatório</button>{!r.visto_em && <button disabled={busy} onClick={() => act(async () => { await cloud!.rpc('relato_visto', { p_id: r.id }); })}>Já vi</button>}</div></li>))}</ul>
    {open && <WorkReportView user={me} service={open.service} place={open.r.titulo.split(', ').slice(1).join(', ')} crops={[]} ready={open.data} onClose={() => setOpen(null)} />}
  </>;
}
