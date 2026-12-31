import { useState } from 'react';
import { Icon } from './Icon';
import { formatMeters, pathLength } from './route';
import type { Farm, Path } from './types';
import { readWidth, thinOf, widthOf } from './width';

const say = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
/** Largura de uma linha inteira do trajeto. Onde ela passa por um talhão, vira carreador. */
export function RoadForm({ farm, line, onSave, onAll, onClose }: { farm: Farm; line: Path; onSave: (m: number, thin: boolean) => void; onAll: (m: number, thin: boolean) => void; onClose: () => void }) {
  const [v, setV] = useState(say(widthOf(farm, line))), m = readWidth(v), [thin, setThin] = useState(thinOf(farm, line));
  return (
    <div className="field road-form">
      <div className="field-head" style={{ borderColor: '#a98b62' }}><button onClick={onClose}><Icon name="back" /> Voltar</button><h2>Trajeto</h2><p>{formatMeters(pathLength(line))}, a linha inteira</p></div>
      <form onSubmit={(e) => { e.preventDefault(); if (m) onSave(m, thin); }}>
        <label className="road-width">Largura (metros)<input inputMode="decimal" maxLength={5} value={v} aria-invalid={!m} onChange={(e) => setV(e.target.value)} /></label>
        {!m && <p className="warn" role="alert">Escreva de 1 a 30 metros.</p>}
        <p id="road-look" className="road-look">Como aparece no mapa</p>
        <div className="switch" role="radiogroup" aria-labelledby="road-look">{([[false, 'Estrada e linha', <><path d="M2 9H58" stroke="#a98b62" strokeWidth="11" /><path d="M2 9H58" stroke="#dcc6a2" strokeWidth="9" /><path d="M2 9H58" stroke="#ff1a1a" strokeWidth="1.500" /></>], [true, 'Só a linha', <path key="l" d="M2 9H58" stroke="#ff1a1a" strokeWidth="3" />]] as const).map(([k, name, art]) => <button type="button" key={name} role="radio" aria-checked={thin === k} onClick={() => setThin(k)}><svg viewBox="0 0 60 18" width="60" height="18" aria-hidden="true">{art}</svg>{name}</button>)}</div>
        <p className="solo-soft">{thin ? `No mapa aparece só a linha vermelha. Os ${m ? say(m) : 4} metros continuam valendo: as linhas de plantio param neles, e a planta impressa mostra a estrada.` : 'Onde esta linha passa por um talhão, vira carreador.'}</p>
        <div className="choices"><button className="primary" disabled={!m}>Salvar</button><button type="button" disabled={!m} onClick={() => onAll(m!, thin)}>Usar assim em todos os trajetos</button></div>
      </form>
    </div>
  );
}
