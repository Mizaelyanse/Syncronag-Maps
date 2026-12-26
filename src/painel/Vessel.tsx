import { useEffect, useId, useRef, useState } from 'react';
import type { TankKind } from './tanks';

/** Por dentro: até onde vai o que está guardado e o recorte dele; por onde entra e por onde sai. O traço é o da arte do cliente. */
const BOX: Record<TankKind, { top: number; floor: number; fill: string; mouth: number; spout: [number, number]; line: string }> = {
  // o leite é branco como o traço: fica uma folga entre os dois
  leite: { top: 80, floor: 175, fill: 'M67 80H209C230 80 243 104 243 127.500S230 175 209 175H67C46 175 33 151 33 127.500S46 80 67 80Z', mouth: 138, spout: [138, 196], line: 'M65 71H211C238 71 252 99 252 127.500S238 184 211 184H65C38 184 24 156 24 127.500S38 71 65 71Z M111 71V53H165V71 M126 53V17H150V53 M72 184V224 M57 224H87 M204 184V224 M189 224H219' },
  combustivel: { top: 29, floor: 221, fill: 'M72 29H204V221H72Z', mouth: 106, spout: [138, 236], line: 'M72 29V221 M204 29V221 M63 29H213 M63 91.500H213 M63 157.500H213 M63 221H213 M93 29V11H120V29' },
  colheita: { top: 89, floor: 221, fill: 'M48 89H228V221H48Z', mouth: 138, spout: [138, 236], line: 'M48 89V221 M228 89V221 M48 89H228 M31 221H245 M37 89L123 26H153L239 89 M123 26V5H153V26' },
  beneficiamento: { top: 47, floor: 191, fill: 'M78 47H198V125L156 191H121L78 125Z', mouth: 138, spout: [138, 220], line: 'M78 47V232 M198 47V232 M63 232H93 M183 232H213 M78 47H198 M78 47L121 14H156L198 47 M78 125L121 191 M198 125L156 191 M121 191H156V208H121Z' },
};

/** Os quatro desenhos. O nível sobe e desce devagar: entrando, cai de cima; saindo, escorre por baixo. */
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
    <svg className={`vessel${flow ? ` ${flow}` : ''}`} viewBox="8 0 260 250" role="img" aria-label={label}>
      <defs><clipPath id={id}><path d={b.fill} /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        {flow === 'in' && <g className="fall" fill={color}>{drops.map((i) => <rect key={i} x={b.mouth - 9 + (i % 3) * 7} y={b.top - 10} width="5" height="9" style={{ animationDelay: `${i * -0.15}s` }} />)}</g>}
        <g className="grain" style={{ transform: `translateY(${at ? y : h + 6}px)` }}>
          <path className="top" d={`M-60 ${b.top}q15-7 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0V${b.top + 8}H-60z`} fill={color} />
          <rect x="0" y={b.top} width="300" height={h + 20} fill={color} />
        </g>
      </g>
      <path className="shell" d={b.line} />
      {flow === 'out' && <g className="drip" fill={color}>{drops.slice(0, 4).map((i) => <rect key={i} x={b.spout[0] - 6 + (i % 2) * 7} y={b.spout[1] - 4} width="5" height="8" style={{ animationDelay: `${i * -0.2}s` }} />)}</g>}
    </svg>
  );
}
