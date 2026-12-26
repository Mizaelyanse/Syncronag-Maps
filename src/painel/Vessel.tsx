import { useEffect, useId, useRef, useState } from 'react';
import type { TankKind } from './tanks';

const METAL = '#8f857a', RIM = '#b8ada0', DARK = '#14110e';
/** Por dentro: até onde vai o que está guardado, o contorno, as marcas que só aparecem no que está cheio, e por onde entra e sai. */
const BOX: Record<TankKind, { top: number; floor: number; path: string; marks: string; mouth: number; spout: [number, number] }> = {
  leite: { top: 83, floor: 197, path: 'M69 83H210C234 83 252 109 252 140S234 197 210 197H69C45 197 24 171 24 140S45 83 69 83Z', marks: 'M90 80V200M186 80V200', mouth: 138, spout: [138, 206] },
  combustivel: { top: 42, floor: 233, path: 'M72 42H204V233H72Z', marks: 'M72 107H204M72 170H204', mouth: 105, spout: [138, 250] },
  colheita: { top: 101, floor: 233, path: 'M48 101H228V233H48Z', marks: 'M48 134H228M48 167H228M48 200H228', mouth: 138, spout: [138, 252] },
  beneficiamento: { top: 59, floor: 203, path: 'M78 59H198V136L156 203H120L78 136Z', marks: 'M78 136H198', mouth: 138, spout: [138, 226] },
};
const Frame = ({ kind }: { kind: TankKind }) => (kind === 'leite'
  ? <path d="M123 26h30v30h-30zM108 62h60v15h-60zM60 203h21v36H60zM195 203h21v36h-21z" />
  : kind === 'combustivel' ? <path d="M90 11h30v12H90zM63 26h150v12H63zM63 237h150v12H63z" />
  : kind === 'colheita' ? <path d="M120 14h36v15h-36zM37 92L120 35h36l83 57zM30 239h216v12H30z" />
  : <path d="M73 50L116 20h44l43 30zM123 209h30v15h-30zM57 119h15v132H57zM204 119h15v132h-15z" />);

/** Os quatro desenhos, com a régua do lado. O nível sobe e desce devagar: entrando, cai de cima; saindo, escorre por baixo. */
export function Vessel({ kind, color, level, label }: { kind: TankKind; color: string; /** 0 a 1. */ level: number; label: string }) {
  const id = useId().replace(/:/g, ''), [at, setAt] = useState(0), b = BOX[kind], h = b.floor - b.top;
  // começa vazio e enche até onde está
  useEffect(() => { const t = setTimeout(() => setAt(level), 80); return () => clearTimeout(t); }, [level]);
  const before = useRef(level), [flow, setFlow] = useState<'in' | 'out' | null>(null);
  useEffect(() => {
    const d = level - before.current;
    before.current = level;
    if (Math.abs(d) < 1e-4) return;
    setFlow(d > 0 ? 'in' : 'out');
    const t = setTimeout(() => setFlow(null), 4000);
    return () => clearTimeout(t);
  }, [level]);
  const drops = [0, 1, 2, 3, 4, 5], y = h * (1 - at);
  return (
    <svg className={`vessel${flow ? ` ${flow}` : ''}`} viewBox="0 0 300 262" role="img" aria-label={label}>
      <defs><clipPath id={id}><path d={b.path} /></clipPath></defs>
      <g fill={METAL}><Frame kind={kind} /></g>
      <path d={b.path} fill={DARK} />
      <g clipPath={`url(#${id})`}>
        {flow === 'in' && <g className="fall" fill={color}>{drops.map((i) => <rect key={i} x={b.mouth - 9 + (i % 3) * 7} y={b.top - 10} width="5" height="9" style={{ animationDelay: `${i * -0.15}s` }} />)}</g>}
        <g className="grain" style={{ transform: `translateY(${at ? y : h + 6}px)` }}>
          <path className="top" d={`M-60 ${b.top}q15-7 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0V${b.top + 8}H-60z`} fill={color} />
          <rect x="0" y={b.top} width="300" height={h + 20} fill={color} />
          <g className="stay" style={{ transform: `translateY(${at ? -y : -h - 6}px)` }}><path d={b.marks} stroke="#000" strokeOpacity=".34" strokeWidth="4" /></g>
        </g>
      </g>
      <path d={b.path} fill="none" stroke={RIM} strokeWidth="6" />
      {flow === 'out' && <g className="drip" fill={color}>{drops.slice(0, 4).map((i) => <rect key={i} x={b.spout[0] - 6 + (i % 2) * 7} y={b.spout[1] - 4} width="5" height="8" style={{ animationDelay: `${i * -0.2}s` }} />)}</g>}
      <path d={`M261 ${b.top}h15v${h}h-15M267 ${b.top + h / 4}h9M261 ${b.top + h / 2}h15M267 ${b.top + (h * 3) / 4}h9`} fill="none" stroke={RIM} strokeWidth="4" />
      <path className="grain" style={{ transform: `translateY(${b.top + y}px)` }} d="M279 0l16-10v20z" fill="#f08a1a" />
    </svg>
  );
}
