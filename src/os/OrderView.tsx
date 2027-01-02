import { useEffect, useState, type ReactNode } from 'react';
import type { Occurrence } from '../ocorrencia/store';
import { Before, Troubles } from './Past';
import { Modal } from '../Access';
import { colorOf, covers, fetchSketch, pct, type Service, type Sketch } from '../servico/store';
import { br } from '../solo/store';
import type { Crop } from '../types';
import { num } from '../solo/store';
import { batchRows, useBatchesOf } from './batch';
import { defenseRows } from './orderRows';
import { beforeOf, hours, money, span, sumCosts, teamOf, type Order } from './store';

type P = [number, number];
const path = (r: P[], close = true) => (r.length ? `M${r.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}` : '');

/** O talhão visto de cima, com o norte para cima: a pintura, ou o caminho da máquina. */
export function WorkSketch({ sketch, color, trail }: { sketch: Sketch; color: string; trail: boolean }) {
  const all = sketch.field.flat(), w = Math.max(...all.map((p) => p[0])), h = Math.max(...all.map((p) => p[1])), pad = Math.max(w, h) * 0.03, unit = Math.max(w, h) / 320;
  const dots = sketch.lines.filter((l) => l.length > 1);
  return (
    <svg className="os-sketch" viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} role="img" aria-label={trail ? 'Caminho da máquina no talhão' : 'O que foi feito no talhão'}>
      <path d={sketch.field.map((r) => path(r)).join('')} fill="#e6dfd2" stroke="#8b837a" strokeWidth={1.6 * unit} fillRule="evenodd" />
      {/* uma forma de cada vez: juntas, onde duas se cruzam ficaria um buraco */}
      <g fill={color} opacity={trail ? 0.3 : 1}>{sketch.shape.map((g, i) => <path key={i} d={g.map((r) => path(r)).join('')} fillRule="evenodd" />)}</g>
      {!!sketch.faint?.length && <g fill={color} opacity={trail ? 0.15 : 0.45}>{sketch.faint.map((g, i) => <path key={i} d={g.map((r) => path(r)).join('')} />)}</g>}
      {trail && <path d={sketch.lines.map((l) => path(l, false)).join('')} fill="none" stroke="#1d1a17" strokeWidth={1.3 * unit} strokeLinejoin="round" strokeLinecap="round" />}
      {trail && dots.map((l, i) => <g key={i}><circle cx={l[0][0]} cy={l[0][1]} r={2.6 * unit} fill="#1f9d4d" /><circle cx={l[l.length - 1][0]} cy={l[l.length - 1][1]} r={2.6 * unit} fill="#c0301c" /></g>)}
    </svg>
  );
}

/** Uma ordem fechada: o mapa do que foi feito e tudo o que foi registrado. */
export function OrderView({ troubles, order: o, work, place, crops, costs, onSee, onPrint, onClose }: { /** O que aconteceu durante o serviço. */ troubles?: Occurrence[]; order: Order; work?: Service; place: string; crops: Crop[]; /** Só quem pode ver custo. */ costs: boolean; onSee?: (s: Service) => void; /** A ordem inteira, com a pintura. */ onPrint?: () => void; onClose: () => void }) {
  const drawn = work && !work.bracal && !work.local && work.status !== 'programado' ? work : undefined;
  const [sketch, setSketch] = useState<Sketch | null>(null), [error, setError] = useState(''), [trail, setTrail] = useState(false);
  useEffect(() => {
    if (!drawn) return;
    let live = true;
    fetchSketch(drawn).then((s) => { if (live) setSketch(s); }, (e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [drawn?.id]);
  const lots = useBatchesOf(o.ordens_produtos);
  const fuel = o.diesel_gasto ?? o.abastecido, gear = [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '), last = o.data_final && o.data_final !== o.data ? o.data_final : null;
  const facts = ([['Data', `${br(o.data)}${last ? ` até ${br(last)}` : ''}`], ['Funcionário', teamOf(o).join(', ')], ['Operador anterior', beforeOf(o).length > 0 && <Before key="b" order={o} />], ['Ocorrência', !!troubles?.length && <Troubles key="t" list={troubles} />], ['Máquina', o.bracal ? 'Braçal' : gear], ['Feito', drawn && covers(drawn) && pct(drawn.feito)], ['Horas', hours(o) > 0 && span(hours(o))],
    ['Horímetro', o.hor_inicial !== null && `${num(o.hor_inicial, 1)} a ${num(o.hor_final!, 1)}`], ['Diesel', fuel && `${num(fuel, 1)} L`], ['Produtos', o.ordens_produtos.map((p) => `${p.nome}: ${num(p.quantidade)} ${p.unidade}`).join(', ')], ...batchRows(o.ordens_produtos, lots).map(([k, v]): [string, ReactNode] => [`Lote de ${k}`, v]), ...defenseRows(o, work),
    ['Custo', costs && o.ordens_custos && money(sumCosts([o]).total)], ['Recado', work?.recado], ['Observação', o.observacao]] as [string, ReactNode][]).filter((x) => !!x[1]);
  return (
    <Modal title={`OS ${o.numero}, ${o.tipo}`} onClose={onClose}>
      <p>{place[0].toUpperCase() + place.slice(1)}</p>
      {drawn && (sketch ? sketch.shape.length > 0 || sketch.lines.length > 0 ? <>
        <WorkSketch sketch={sketch} color={colorOf(drawn, crops)} trail={trail} />
        <div className="row"><button type="button" aria-pressed={trail} onClick={() => setTrail(!trail)}>{trail ? 'Ver a pintura' : 'Ver o trajeto'}</button>{onSee && <button type="button" onClick={() => onSee(drawn)}>Ver no mapa grande</button>}</div>
        {trail && <p className="solo-soft">Verde é onde começou cada trecho, vermelho é onde parou.</p>}
      </> : <p className="solo-soft">Este serviço foi fechado sem pintura.</p> : error ? <p className="warn" role="alert">{error}</p> : <p className="solo-soft">Abrindo o mapa.</p>)}
      <dl className="os-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="row">{onPrint && <button type="button" className="primary" onClick={onPrint}>Imprimir ou PDF</button>}<button type="button" onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
