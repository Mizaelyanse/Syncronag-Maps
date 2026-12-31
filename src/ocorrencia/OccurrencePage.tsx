import { useState } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { Page } from '../os/Page';
import type { Order } from '../os/store';
import { MotiveArt } from './Operator';
import { clock, lost, lostBy, motiveName, toCheck, type Occurrence, since, stoppedFor } from './store';
import { farmDate } from '../zone';

const at = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const month = (m: string) => { const t = new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const key = (iso: string) => farmDate(iso).slice(0, 7);

/** O que parou o trabalho: agora, para conferir, e as horas perdidas no mês. Ninguém apaga; corrige-se com observação. */
export function OccurrencePage({ list, orders, where, reload, onNote, onBack }: { list: Occurrence[]; orders: Order[]; where: (o: Occurrence) => string; reload: () => Promise<void>; onNote: (t: string) => void; onBack: () => void }) {
  const months = [...new Set([key(new Date().toISOString()), ...list.map((o) => key(o.inicio_em))])].sort().reverse(), [pick, setPick] = useState(months[0]), [ask, setAsk] = useState<{ o: Occurrence; what: 'fechar' | 'conferir' | 'nota' } | null>(null);
  const open = list.filter((o) => !o.fim_em), check = list.filter(toCheck), of = list.filter((o) => key(o.inicio_em) === pick), total = of.reduce((n, o) => n + lost(o), 0);
  const line = (o: Occurrence) => <><MotiveArt id={o.motivo} size={30} /><div><b>{motiveName(o.motivo)}{o.gravidade === 'seria' && ', séria'}</b><span>{[o.maquina_nome, where(o), orders.find((x) => x.id === o.ordem) && `OS ${orders.find((x) => x.id === o.ordem)!.numero}`, o.pessoa_nome].filter(Boolean).join(', ')}</span><span>{at(o.inicio_em)}{o.fim_em ? ` até ${at(o.fim_em)}` : ''}{o.parado ? `, ${o.fim_em ? stoppedFor(o) : `parado ${since(o)}${/^desde/.test(since(o)) && lost(o) ? `, ${clock(lost(o))} de trabalho perdidas` : ''}`}` : ', sem parar'}</span>{o.texto && <span>{o.texto}</span>}{o.notas.map((n, i) => <span key={i} className="note">{n.por}: {n.texto}</span>)}</div></>;
  const bars = (l: ReturnType<typeof lostBy>) => <ul className="oc-lost">{l.map((x) => <li key={x.name}><b>{x.name}</b><span>{clock(x.min)}, {x.n} {x.n === 1 ? 'vez' : 'vezes'}</span><i><u style={{ width: `${l[0].min ? (x.min / l[0].min) * 100 : 0}%` }} /></i></li>)}</ul>;
  return (
    <Page icon="heart" title="Ocorrências" back="Mapa" onBack={onBack}>
      <section><h2>{open.length ? `Agora: ${open.length}` : 'Nenhuma ocorrência aberta'}</h2>{open.length > 0 && <ul className="oc-list open">{open.map((o) => <li key={o.id}>{line(o)}<div className="acts"><button className="primary" onClick={() => setAsk({ o, what: 'fechar' })}>Encerrar</button><button onClick={() => setAsk({ o, what: 'nota' })}>Observação</button></div></li>)}</ul>}</section>
      {check.length > 0 && <section><h2>Máquina para conferir</h2><p className="solo-soft">Voltou a trabalhar depois de um problema sério. Fica sinalizada até alguém olhar.</p><ul className="oc-list yellow">{check.map((o) => <li key={o.id}>{line(o)}<div className="acts"><button className="primary" onClick={() => setAsk({ o, what: 'conferir' })}>Marcar como conferida</button></div></li>)}</ul></section>}
      <section><div className="solo-title"><h2>Horas perdidas{total > 0 && `: ${clock(total)}`}</h2><select aria-label="Mês" value={pick} onChange={(e) => setPick(e.target.value)}>{months.map((m) => <option key={m} value={m}>{month(m)}</option>)}</select></div>
        {of.length ? <div className="meeting-cols"><div><h3>Por motivo</h3>{bars(lostBy(of, 'motivo'))}</div><div><h3>Por máquina</h3>{bars(lostBy(of, 'maquina'))}</div></div> : <p className="solo-soft">Nenhuma ocorrência neste mês.</p>}</section>
      {of.some((o) => o.fim_em && !toCheck(o)) && <section><h2>Histórico do mês</h2><ul className="oc-list">{of.filter((o) => o.fim_em && !toCheck(o)).map((o) => <li key={o.id}>{line(o)}<div className="acts"><button onClick={() => setAsk({ o, what: 'nota' })}>Observação</button></div></li>)}</ul></section>}
      {ask && <Ask {...ask} onDone={async (t) => { setAsk(null); await reload(); onNote(t); }} onClose={() => setAsk(null)} />}
    </Page>
  );
}

function Ask({ o, what, onDone, onClose }: { o: Occurrence; what: 'fechar' | 'conferir' | 'nota'; onDone: (t: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(''), { busy, error, act } = useAction(async () => {}), name = `${motiveName(o.motivo)}${o.maquina_nome ? `, ${o.maquina_nome}` : ''}`;
  const W = { fechar: ['Encerrar a ocorrência?', 'Encerrar', 'Ocorrência encerrada.'], conferir: ['A máquina foi conferida?', 'Está certa', 'Máquina conferida.'], nota: ['Observação', 'Salvar', 'Observação guardada.'] }[what];
  /** Acidente com pessoa: não se encerra sem dizer o que aconteceu. */
  const hurt = o.gravidade === 'acidente' && what === 'fechar';
  const go = () => act(async () => {
    const { error: e } = await cloud!.rpc(what === 'fechar' ? 'ocorrencia_fechar' : what === 'conferir' ? 'ocorrencia_conferir' : 'ocorrencia_nota', what === 'nota' ? { p_id: o.id, p_texto: text } : { p_id: o.id, p_nota: text || null });
    if (e) throw new Error(/OCORRENCIA_CHEFIA/.test(e.message) ? 'Acidente com pessoa só o Escritório e a chefia encerram.' : 'Não consegui gravar. Verifique a internet e tente de novo.');
    await onDone(W[2]);
  });
  return <Modal title={W[0]} onClose={busy ? undefined : onClose}><form className="tank-form" onSubmit={(e) => { e.preventDefault(); go(); }}><p>{name}, desde {at(o.inicio_em)}.</p><label>{hurt ? 'O que foi feito' : 'Observação'}{what !== 'nota' && !hurt && ' (opcional)'}<textarea rows={2} maxLength={300} value={text} placeholder={hurt ? 'Foi socorrido e está bem' : 'Trocou a embreagem'} onChange={(e) => setText(e.target.value)} /></label>{error && <p className="warn" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy || ((what === 'nota' || hurt) && !text.trim())}>{W[1]}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div></form></Modal>;
}
