import { useEffect, useId, useRef, useState } from 'react';
import type { TankKind } from './tanks';

const dark = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
/** Por dentro: até onde vai o que está guardado, em cima e embaixo, e o contorno do vidro. */
const INSIDE: Record<TankKind, { top: number; floor: number; path: string; liquid: boolean }> = {
  colheita: { top: 38, floor: 142, path: 'M30 38h50v104H30z', liquid: false },
  combustivel: { top: 30, floor: 138, path: 'M38 34a4 4 0 0 1 4-4h26a4 4 0 0 1 4 4v100a4 4 0 0 1-4 4H42a4 4 0 0 1-4-4z', liquid: true },
  leite: { top: 52, floor: 140, path: 'M40 60a8 8 0 0 1 8-8h14a8 8 0 0 1 8 8v74a6 6 0 0 1-6 6H46a6 6 0 0 1-6-6z', liquid: true },
  beneficiamento: { top: 34, floor: 132, path: 'M33 34h44v60L62 132H48L33 94z', liquid: false },
};

/** Os quatro desenhos, um de cada cor: leite branco, diesel vermelho, colheita amarelo e despolpa verde. */
export function Vessel({ kind, color, level, label }: { kind: TankKind; color: string; /** 0 a 1. */ level: number; label: string }) {
  const id = useId().replace(/:/g, ''), [at, setAt] = useState(0), box = INSIDE[kind], deep = dark(color, kind === 'leite' ? 0.86 : 0.72);
  // começa vazio e enche até onde está
  useEffect(() => { const t = setTimeout(() => setAt(level), 80); return () => clearTimeout(t); }, [level]);
  // entrou alguma coisa: ela cai de cima por alguns segundos
  const before = useRef(level), [filling, setFilling] = useState(false);
  useEffect(() => { const up = level > before.current + 1e-4; before.current = level; if (!up) return; setFilling(true); const t = setTimeout(() => setFilling(false), 4000); return () => clearTimeout(t); }, [level]);
  const h = box.floor - box.top, y = at ? h * (1 - at) : h + 16, m = `url(#m${id})`, surface = box.liquid ? `M10 ${box.top + 3}q11-5 22 0t22 0 22 0 22 0 22 0` : `M10 ${box.top + 6}q22-13 45-13t45 13`;
  return (
    <svg className={`vessel ${kind}${filling ? ' filling' : ''}`} viewBox="0 0 110 160" role="img" aria-label={label}>
      <defs>
        <clipPath id={`b${id}`}><path d={box.path} /></clipPath>
        <linearGradient id={`m${id}`} x2="1">{(kind === 'combustivel' ? ['#7d120b', '#f0523f', '#cf2a1b', '#6d0f09'] : kind === 'beneficiamento' ? ['#2c5a24', '#8fcb6d', '#55973f', '#25501e'] : kind === 'colheita' ? ['#a87708', '#ffe184', '#efb92b', '#96690a'] : ['#a9a49d', '#ffffff', '#dcd8d1', '#98928a']).map((c, i) => <stop key={c} offset={[0, 0.28, 0.62, 1][i]} stopColor={c} />)}</linearGradient>
        <linearGradient id={`g${id}`} x2="1"><stop offset="0" stopColor={deep} /><stop offset=".35" stopColor={color} /><stop offset="1" stopColor={deep} /></linearGradient>
      </defs>
      <ellipse cx="55" cy="151" rx="44" ry="5" fill="#0005" />
      {kind === 'colheita' && <><path d="M26 142v9M46 142v9M64 142v9M84 142v9" stroke="#7d5806" strokeWidth="5" /><rect x="18" y="38" width="74" height="104" rx="5" fill={m} /><path d="M14 38L50 12h10l36 26z" fill={m} /><path d="M49 5h12v8H49z" fill="#a87708" /></>}
      {kind === 'combustivel' && <><rect x="20" y="16" width="70" height="133" rx="8" fill={m} /><path d="M17 22h76M17 58h76M17 108h76M17 144h76" stroke="#5e0c07" strokeWidth="6" strokeLinecap="round" /><path d="M17 20.500h76M17 56.500h76M17 106.500h76M17 142.500h76" stroke="#ff8a76" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" /><rect x="30" y="8" width="16" height="9" rx="2.500" fill="#2a2420" /></>}
      {kind === 'leite' && <><path d="M24 62q-12 3-11 17t11 14M86 62q12 3 11 17t-11 14" fill="none" stroke="#8d877f" strokeWidth="5" strokeLinecap="round" /><path d="M38 18h34v12q0 9 9 14 8 5 8 15v82a9 9 0 0 1-9 9H30a9 9 0 0 1-9-9V59q0-10 8-15 9-5 9-14z" fill={m} /><path d="M32 17a5 5 0 0 1 5-5h36a5 5 0 0 1 5 5v5H32z" fill={m} stroke="#8d877f" /><path d="M48 12V7h14v5" fill="none" stroke="#8d877f" strokeWidth="4" strokeLinejoin="round" /></>}
      {kind === 'beneficiamento' && <><path d="M28 86v65M82 86v65M28 128h54" stroke="#24491d" strokeWidth="5" /><path d="M23 34h64v62L66 138H44L23 96z" fill={m} /><path d="M23 35q0-20 32-20t32 20z" fill={m} /><path d="M50 7h10v9H50z" fill="#3c6f2e" /><path d="M47 138h16v8H47z" fill="#3c6f2e" /></>}
      <path d={box.path} fill="#191512" />
      <g clipPath={`url(#b${id})`}>
        {filling && <g className="fall" fill={color}>{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={52 + (i % 3) * 3} cy={box.top} r="2" style={{ animationDelay: `${i * -0.17}s` }} />)}</g>}
        <g className="grain" style={{ transform: `translateY(${y}px)` }}>
          <g className={box.liquid ? 'sway' : ''}><path d={`${surface}V${box.floor + 30}H10z`} fill={`url(#g${id})`} /><path className="ripple" d={surface} fill="none" stroke={kind === 'leite' ? '#b9b2a5' : '#fff'} strokeOpacity=".5" strokeWidth="2" strokeDasharray={box.liquid ? undefined : '1 5'} strokeLinecap="round" /></g>
        </g>
      </g>
      <path d={box.path} fill="none" stroke="#0006" strokeWidth="2" />
      {kind !== 'beneficiamento' && <path d={`M${box.path.match(/M(\d+)/)![1]} ${box.top + 26}h${kind === 'colheita' ? 50 : 34}M${box.path.match(/M(\d+)/)![1]} ${box.top + 52}h${kind === 'colheita' ? 50 : 34}`} stroke="#fff" strokeOpacity=".14" strokeWidth="1.5" />}
      <text className={kind === 'leite' ? 'on-white' : undefined} x="55" y={kind === 'beneficiamento' ? 76 : 98} textAnchor="middle">{Math.floor(level * 100)}%</text>
    </svg>
  );
}
