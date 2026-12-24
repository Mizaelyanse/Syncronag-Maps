import { Icon } from '../Icon';
import { advice, INFO, readings, status, type Layer, type Reading } from './interpret';
import { complete, KEYS } from './parse';
import { BasesPie, ResultPie, TexturePie } from './Pie';
import { br, num, ordered, type Latest, type SoilRow } from './store';
import './solo.css';

function Bar({ r }: { r: Reading }) {
  return (
    <li className="solo-line">
      <div><b>{r.name}</b><span>{r.below ? 'menos de ' : ''}{num(r.value)}{r.unit && ` ${r.unit}`}</span><em className={`t-${r.tone}`}>{r.level}</em></div>
      <div className="solo-bar" aria-hidden="true">{r.scale.map((t, i) => <i key={i} className={`t-${t}`} />)}<u style={{ left: `${r.at * 100}%` }} /></div>
      <p>{r.text}</p>
    </li>
  );
}

/** As pizzas da análise: o resultado, o que ocupa a terra em cada camada e a textura. */
export const Pies = ({ current }: { current: Latest }) => (
  <div className="solo-pies">
    <ResultPie layer={current.main} />
    {current.layers.slice(0, 3).map((l) => <BasesPie key={l.id} layer={l} title={`O que ocupa a terra, ${l.de} a ${l.ate} cm`} />)}
    <TexturePie layers={current.layers} />
  </div>
);

export const layerName = (l: Pick<Layer, 'de' | 'ate'>) => `De ${l.de} a ${l.ate} cm`;

export function LayerView({ layer }: { layer: Layer & { descricao?: string } }) {
  const rs = readings(layer), shown = new Set(rs.map((r) => r.key)), v = complete(layer.valores);
  const rest = KEYS.filter((k) => v[k] !== undefined && !shown.has(k));
  return (
    <div className="solo-layer">
      <h3>{layerName(layer)}{layer.descricao ? <span>{layer.descricao}</span> : null}</h3>
      {layer.de >= 20 && <p className="solo-soft">Camada de baixo: mostra se a raiz consegue descer. As faixas de adubo não valem aqui.</p>}
      <ul>{rs.map((r) => <Bar key={r.key} r={r} />)}</ul>
      {rest.length > 0 && <details><summary>Outros números do laudo</summary><dl>{rest.map((k) => <div key={k}><dt>{INFO[k][0]}</dt><dd>{layer.abaixo?.includes(k) ? 'menos de ' : ''}{num(v[k]!)} {INFO[k][1]}</dd></div>)}</dl></details>}
    </div>
  );
}

export function Verdict({ current }: { current: Latest }) {
  const s = status(current.main);
  return (
    <div className={`solo-verdict v-${s.tone}`}>
      <b>{s.title}</b><p>{s.text}</p>
      <span>{br(current.data)}{current.laboratorio && `, ${current.laboratorio}`}</span>
    </div>
  );
}

export const ToDo = ({ current }: { current: Latest }) => (
  <ul className="solo-todo">{advice(ordered(current)).map((a) => <li key={a.title}><b>{a.title}</b>{a.text}</li>)}</ul>
);

/** A análise atual dentro da ficha do talhão, para toda a empresa. */
export function SoilCard({ current, onOpen }: { current: Latest | null; /** Só o administrador. */ onOpen?: () => void }) {
  if (!current) return null;
  return (
    <section className="solo-card">
      <h3>Análise de solo</h3>
      <Verdict current={current} />
      <details>
        <summary>Ver a análise completa</summary>
        <Pies current={current} />
        <h3>O que fazer</h3>
        <ToDo current={current} />
        {current.layers.map((l: SoilRow) => <LayerView key={l.id} layer={l} />)}
        <Notice />
      </details>
      {onOpen && <button onClick={onOpen}><Icon name="soil" />Abrir em Análise de solo</button>}
    </section>
  );
}

export const Notice = () => <p className="solo-soft">Esta explicação ajuda a entender o laudo, com as faixas do IAC, feitas para São Paulo. A dose de calcário, gesso e adubo é o agrônomo quem define.</p>;
