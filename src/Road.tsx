import { useState } from 'react';
import { Icon } from './Icon';
import { formatMeters, pathLength } from './route';
import type { Farm, Path } from './types';
import { readWidth, widthOf } from './width';

const say = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
/** Largura de uma linha inteira do trajeto. Onde ela passa por um talhão, vira carreador. */
export function RoadForm({ farm, line, onSave, onAll, onClose }: { farm: Farm; line: Path; onSave: (m: number) => void; onAll: (m: number) => void; onClose: () => void }) {
  const [v, setV] = useState(say(widthOf(farm, line))), m = readWidth(v);
  return (
    <div className="field road-form">
      <div className="field-head" style={{ borderColor: '#a98b62' }}><button onClick={onClose}><Icon name="back" /> Voltar</button><h2>Trajeto</h2><p>{formatMeters(pathLength(line))}, a linha inteira</p></div>
      <form onSubmit={(e) => { e.preventDefault(); if (m) onSave(m); }}>
        <label className="road-width">Largura (metros)<input inputMode="decimal" maxLength={5} value={v} aria-invalid={!m} onChange={(e) => setV(e.target.value)} /></label>
        {!m && <p className="warn" role="alert">Escreva de 1 a 30 metros.</p>}
        <p className="solo-soft">Onde esta linha passa por um talhão, vira carreador.</p>
        <div className="choices"><button className="primary" disabled={!m}>Salvar</button><button type="button" disabled={!m} onClick={() => onAll(m!)}>Usar {m ? say(m) : 4} m em todos os trajetos</button></div>
      </form>
    </div>
  );
}
