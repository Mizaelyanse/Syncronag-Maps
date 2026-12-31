import { useCallback, useEffect, useState } from 'react';
import { Confirm, Modal, useAction, type Profile } from '../Access';
import { when } from '../auditLog';
import { cloud } from '../cloud';
import { CATEGORY } from '../Notices';
import { access } from '../session';
import { rpc } from './store';

/** Mensagens prontas. Pagamento só chega para a chefia. */
export const MODELS: { label: string; categoria: string; para: string; titulo: string; texto: string }[] = [
  { label: 'Vencimento', categoria: 'pagamento', para: 'ADM', titulo: 'Seu plano vence em breve', texto: 'O plano do Syncronag Maps vence nos próximos dias. Vamos conversar sobre a renovação? Se já pagou, desconsidere.' },
  { label: 'Pagamento em atraso', categoria: 'pagamento', para: 'ADM', titulo: 'Pagamento em atraso', texto: 'Identificamos um pagamento em aberto. Fale com a gente para continuar usando tudo. Se já pagou, desconsidere este aviso.' },
  { label: 'Manutenção', categoria: 'manutencao', para: 'TODOS', titulo: 'Manutenção programada', texto: 'O sistema ficará fora do ar em __/__, das __h às __h, para manutenção. Os mapas continuam abrindo no celular sem internet.' },
  { label: 'Novidade', categoria: 'geral', para: 'TODOS', titulo: 'Novidade no Syncronag Maps', texto: 'Chegou uma novidade: ' },
  { label: 'Boas-vindas', categoria: 'geral', para: 'TODOS', titulo: 'Bem-vindos ao Syncronag Maps', texto: 'O sistema está pronto para vocês. Qualquer dúvida, é só chamar o suporte. Bom trabalho!' },
];
type Sent = { grupo: string; empresa: string; titulo: string; para: string; em: string; sai_em: string | null; avisos_lidos: { usuario: string }[] };

/** Um aviso para os clientes escolhidos, agora ou com data. */
export function GroupNotice({ chosen, firms, profiles, dev, onClose }: { chosen: string[]; firms: { codigo: string; nome: string }[]; profiles: Profile[]; dev: boolean; onClose: () => void }) {
  const blank = { titulo: '', texto: '', para: 'TODOS', categoria: 'geral', quando: '' }, [d, setD] = useState(blank), [sure, setSure] = useState(false), [note, setNote] = useState(''), [list, setList] = useState<Sent[]>([]), [gone, setGone] = useState<{ grupo: string; titulo: string; n: number } | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('avisos').select('grupo,empresa,titulo,para,em,sai_em,avisos_lidos(usuario)').not('grupo', 'is', null).order('em', { ascending: false }).limit(1000); if (data) setList(data as Sent[]); }, []);
  const { busy, error, act } = useAction(load);
  useEffect(() => { load(); }, [load]);
  const para = d.categoria === 'pagamento' ? 'ADM' : d.para, reach = profiles.filter((p) => chosen.includes(p.empresa) && p.ativo && (para === 'TODOS' || p.papel === 'ADM')).length, names = firms.filter((f) => chosen.includes(f.codigo)).map((f) => f.nome);
  const groups = [...new Set(list.map((x) => x.grupo))].slice(0, 20).map((g) => { const l = list.filter((x) => x.grupo === g); return { grupo: g, titulo: l[0].titulo, em: l[0].em, late: !!l[0].sai_em && Date.parse(l[0].sai_em) > Date.now(), n: l.length, read: l.reduce((n, x) => n + x.avisos_lidos.length, 0) }; });
  return <Modal wide title="Aviso em grupo" onClose={busy ? undefined : onClose}>
    {chosen.length ? <form className="sheet" onSubmit={(e) => { e.preventDefault(); setSure(true); }}>
      <p className="full"><b>Para {chosen.length} {chosen.length === 1 ? 'cliente' : 'clientes'}:</b> {names.slice(0, 6).join(', ')}{names.length > 6 && ` e mais ${names.length - 6}`}</p>
      <div className="full chips" role="group" aria-label="Avisos prontos">{MODELS.map(({ label, ...m }) => <button key={label} type="button" onClick={() => setD({ ...d, ...m })}>{label}</button>)}</div>
      <label>Assunto<select value={d.categoria} onChange={(e) => setD({ ...d, categoria: e.target.value })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Quem recebe<select value={para} disabled={d.categoria === 'pagamento'} onChange={(e) => setD({ ...d, para: e.target.value })}><option value="TODOS">Todas as pessoas</option><option value="ADM">Só Diretoria e Coordenadoria</option></select></label>
      <label className="full">Título<input required maxLength={100} value={d.titulo} onChange={(e) => setD({ ...d, titulo: e.target.value })} /></label>
      <label className="full">Mensagem<textarea required rows={3} maxLength={2000} value={d.texto} onChange={(e) => setD({ ...d, texto: e.target.value })} /></label>
      <label>Sai em (vazio é agora)<input type="datetime-local" value={d.quando} onChange={(e) => setD({ ...d, quando: e.target.value })} /></label>
      {error && <p className="warn full" role="alert">{error}</p>}{note && <p className="done full" role="status">{note}</p>}
      <div className="row"><button className="primary" disabled={busy}>{dev ? 'Conferir e mandar' : 'Conferir e pedir autorização'}</button><button type="button" onClick={onClose}>Fechar</button></div>
    </form> : <p>Marque os clientes na lista antes de escrever um aviso.</p>}
    {groups.length > 0 && <><h3>Avisos em grupo enviados</h3><ul className="cl-rows">{groups.map((g) => <li key={g.grupo}><div><b>{g.titulo}</b><span>{g.late ? `Sai em ${when(g.em)}` : when(g.em)}. {g.n} {g.n === 1 ? 'cliente' : 'clientes'}{!g.late && `, lido por ${g.read} ${g.read === 1 ? 'pessoa' : 'pessoas'}`}</span></div>{dev && <div className="cl-acts"><button disabled={busy} onClick={() => setGone(g)}>Apagar</button></div>}</li>)}</ul></>}
    {!chosen.length && <div className="cl-line"><button onClick={onClose}>Fechar</button></div>}
    {sure && <Confirm title={`Mandar para ${chosen.length} ${chosen.length === 1 ? 'cliente' : 'clientes'}?`} text={`"${d.titulo}" vai para ${reach} ${reach === 1 ? 'pessoa' : 'pessoas'}${d.quando ? `, em ${when(new Date(d.quando).toISOString())}` : ', agora'}.${dev ? '' : ' Sai só depois que o Desenvolvedor autorizar.'}`} ok="Mandar" onClose={() => setSure(false)} onYes={() => act(async () => {
      const r = await access({ acao: 'aviso_grupo', empresas: chosen, titulo: d.titulo, texto: d.texto, para, categoria: d.categoria, sai_em: d.quando ? new Date(d.quando).toISOString() : null }); setNote(r.pedido ? 'Pedido enviado ao Desenvolvedor.' : `Enviado para ${r.quantos} ${r.quantos === 1 ? 'cliente' : 'clientes'}.`); setD(blank);
    })} />}
    {gone && <Confirm title="Apagar este aviso?" text={`"${gone.titulo}" some do sininho de ${gone.n} ${gone.n === 1 ? 'cliente' : 'clientes'}. Quem já leu, já leu.`} ok="Apagar" onClose={() => setGone(null)} onYes={() => act(async () => { await rpc('avisos_apagar', { p_grupo: gone.grupo }); }, 'Avisos apagados.')} />}
  </Modal>;
}
