import { useState } from 'react';
import { Modal } from '../Access';
import { plain } from '../find';
import type { Occurrence } from '../ocorrencia/store';
import { KindArt } from '../servico/Kinds';
import { colorOf, type Service } from '../servico/store';
import type { Crop } from '../types';
import { LevelTag } from './Level';
import { orderParts } from './orderRows';
import type { Acts } from './OrderTable';
import { beforeOf, isDraft, jobName, kindOfService, plus, stateOf, teamOf, today, type Order } from './store';

const RANK: Record<string, number> = { conferir: 0, andando: 1, parado: 2 };
const dayText = (d: string) => (d === today() ? 'hoje' : d === plus(today(), 1) ? 'amanhã' : d === plus(today(), -1) ? 'ontem' : `${d.slice(8)}/${d.slice(5, 7)}`);
const Art = ({ o, s, crops }: { o: Order; s?: Service; crops: Crop[] }) => { const kind = s?.tipo ?? kindOfService(o.tipo) ?? 'outro'; return <KindArt kind={kind === 'outro' ? 'outro' : kind} hand={o.bracal} color={s ? colorOf(s, crops) : 'transparent'} />; };
type Kit = { workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; crops: Crop[] };
const placeOf = (o: Order, nameOf: Kit['nameOf']) => o.local ?? (/^\d/.test(nameOf(o)) ? `Talhão ${nameOf(o)}` : nameOf(o));

/** No celular, cada serviço é um cartão, uma vez só: a cor diz a situação, e os botões ficam na ficha. Os que esperam conferência vêm primeiro. */
export function JobCards({ list, daily, fresh, workOf, nameOf, crops, onOpen }: Kit & { list: Order[]; /** Na Lista não há data. */ daily: boolean; fresh?: string; onOpen: (o: Order) => void }) {
  const [find, setFind] = useState(''), words = plain(find).split(/\s+/).filter(Boolean);
  const rows = list.map((o) => ({ o, s: workOf(o), state: stateOf(o, workOf(o)), place: placeOf(o, nameOf), team: teamOf(o).join(', '), before: beforeOf(o).join(', ') }))
    .filter((r) => { const t = plain([r.place, r.team, r.before, jobName(r.o), r.o.tipo, r.o.maquina_nome, r.o.implemento_nome, r.o.numero, r.o.observacao].join(' ')); return words.every((w) => t.includes(w)); })
    .sort((a, b) => (RANK[a.state.tone] ?? 3) - (RANK[b.state.tone] ?? 3) || (daily ? 0 : a.o.data.localeCompare(b.o.data)) || (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) || a.place.localeCompare(b.place, 'pt-BR', { numeric: true }) || a.o.numero.localeCompare(b.o.numero));
  return <>
    {list.length > 1 && <input id="os-find" className="job-find" type="search" aria-label="Buscar" value={find} maxLength={60} placeholder="Buscar talhão, pessoa, serviço ou OS" onChange={(e) => setFind(e.target.value)} />}
    {!rows.length ? <p className="empty">Nenhuma ordem encontrada.</p> : <ul className="job-cards">{rows.map(({ o, s, state, place, team, before }) => <li key={o.id}><button type="button" className={`job-card state-${state.tone}${o.numero === fresh ? ' fresh' : ''}`} onClick={() => onOpen(o)}>
      <Art o={o} s={s} crops={crops} /><span className="what"><b>{jobName(o)}</b><span>{place}, {team}{before && ` (antes ${before})`}</span></span>{o.prioridade ? <LevelTag n={o.prioridade} /> : <i />}
      <span className="how"><span className={`state ${state.tone}`}>{state.text}{!daily && state.tone !== 'conferir' && <em>, {dayText(o.data)}</em>}</span>{state.note && <small>{state.note}</small>}</span><span className={`open${state.tone === 'conferir' ? ' go' : ''}`}>{state.tone === 'conferir' ? 'Conferir' : 'Abrir'}</span>
    </button></li>)}</ul>}
  </>;
}

/** O que já aparece no alto da ficha, ou só interessa no papel. */
const SKIP = new Set(['Serviço', 'Prioridade', 'Situação', 'Aberta por', 'Enviada ao celular', 'Mão de obra', 'Diesel|Custo', 'Produtos|Custo']);
/** A ficha que sobe de baixo: tudo da ordem, e o que dá para fazer com ela. */
export function JobSheet({ order: o, workOf, nameOf, crops, acts, troubles, onBackTo, onPrint, onClose }: Kit & { order: Order; acts: Acts; troubles: Occurrence[]; onBackTo?: (o: Order, s: Service) => void; onPrint?: (o: Order, s?: Service) => void; onClose: () => void }) {
  const s = workOf(o), state = stateOf(o, s), rows = orderParts(o, placeOf(o, nameOf), s, troubles, !!o.ordens_custos).flatMap((p) => p.rows.filter(([k]) => !SKIP.has(k) && !SKIP.has(`${k}|${p.title}`)).map(([k, v]) => [p.title === 'Custo' ? 'Custo' : k, v] as const));
  /** Quantos vão de dois em dois: sobrando um, Excluir faz o par; senão, fica sozinho na linha. */
  const odd = (+!!(onBackTo && s && state.tone === 'conferir') + +!!(acts.pass && !o.por_dia) + +!!acts.hand + 1 + +!!onPrint) % 2 === 1;
  return (
    <Modal loose title={jobName(o)} onClose={onClose}>
      <div className="job-sheet">
        <p className="job-top"><Art o={o} s={s} crops={crops} /><span><span className={`state ${state.tone}`}>{state.text}</span>{state.note && <small>{state.note}</small>}</span>{o.prioridade && <LevelTag n={o.prioridade} name />}</p>
        <dl>{rows.map(([k, v], i) => <div key={k + i}><dt>{k}</dt><dd>{v}</dd></div>)}<div><dt>OS</dt><dd>{o.numero}</dd></div></dl>
        <div className="job-acts">
          {acts.close && <button className="close-os" disabled={acts.busy} onClick={() => acts.close!(o)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l5 5L19.500 7" /></svg>Finalizar</button>}
          {acts.send && !s && <button className="all" disabled={acts.busy} onClick={() => acts.send!(o)}>{isDraft(o) ? 'Enviar ao celular' : 'Programar no celular'}</button>}
          {onBackTo && s && state.tone === 'conferir' && <button disabled={acts.busy} onClick={() => onBackTo(o, s)}>Devolver</button>}
          {acts.pass && !o.por_dia && <button disabled={acts.busy} onClick={() => acts.pass!(o)}>Passar de data</button>}
          {acts.hand && <button disabled={acts.busy} onClick={() => acts.hand!(o)}>Transferir</button>}
          <button disabled={acts.busy} onClick={() => acts.edit(o)}>Corrigir</button>
          {onPrint && <button onClick={() => onPrint(o, s)}>Imprimir ou PDF</button>}
          <button className={odd ? 'danger' : 'danger all'} disabled={acts.busy} onClick={() => acts.remove(o)}>Excluir</button>
        </div>
      </div>
    </Modal>
  );
}
