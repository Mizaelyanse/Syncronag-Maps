import { useEffect, useId, useState } from 'react';
import { formatHa } from '../geo';
import type { Silo as Data } from './silos';

const dark = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
const TOP = 38, FLOOR = 142;

/** O silo da cultura: o grão sobe conforme a colheita anda, e cai de cima enquanto alguém está colhendo. */
export function Silo({ silo: s }: { silo: Data }) {
  const id = useId().replace(/:/g, ''), [level, setLevel] = useState(0);
  // começa vazio e enche até onde está
  useEffect(() => { const t = setTimeout(() => setLevel(s.level), 80); return () => clearTimeout(t); }, [s.level]);
  const color = /^#[0-9a-f]{6}$/i.test(s.crop.color) ? s.crop.color : '#c9a227', deep = dark(color, 0.72), y = level ? (FLOOR - TOP) * (1 - level) : FLOOR - TOP + 16, pct = Math.floor(s.level * 100);
  return (
    <figure className={`silo${s.filling ? ' filling' : ''}`}>
      <svg viewBox="0 0 110 160" role="img" aria-label={`Silo de ${s.crop.name}, ${pct}% da área colhida`}>
        <defs>
          <clipPath id={`b${id}`}><path d={`M18 ${TOP}h74v98a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6z`} /></clipPath>
          <linearGradient id={`m${id}`} x2="1"><stop offset="0" stopColor="#8f8a84" /><stop offset=".28" stopColor="#e9e5df" /><stop offset=".62" stopColor="#bdb7af" /><stop offset="1" stopColor="#7d7770" /></linearGradient>
          <linearGradient id={`g${id}`} x2="1"><stop offset="0" stopColor={deep} /><stop offset=".35" stopColor={color} /><stop offset="1" stopColor={deep} /></linearGradient>
        </defs>
        <ellipse cx="55" cy="151" rx="46" ry="5" fill="#0005" />
        <path d="M26 142v9M46 142v9M64 142v9M84 142v9" stroke="#6b645d" strokeWidth="5" />
        <rect x="18" y={TOP} width="74" height="104" rx="5" fill="#191512" />
        <g clipPath={`url(#b${id})`}>
          {s.filling && <g className="fall" fill={color}>{[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} cx={52 + (i % 3) * 3} cy={TOP} r="2" style={{ animationDelay: `${i * -0.17}s` }} />)}</g>}
          <g className="grain" style={{ transform: `translateY(${y}px)` }}>
            <path d={`M10 ${TOP + 6}q22-13 45-13t45 13v120H10z`} fill={`url(#g${id})`} />
            <path className="ripple" d={`M10 ${TOP + 6}q22-13 45-13t45 13`} fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="2" strokeDasharray="1 5" strokeLinecap="round" />
          </g>
        </g>
        <path d={`M18 ${TOP}h12v104h-7a5 5 0 0 1-5-5zM80 ${TOP}h12v99a5 5 0 0 1-5 5h-7z`} fill={`url(#m${id})`} opacity=".92" />
        <path d={`M18 ${TOP + 26}h74M18 ${TOP + 52}h74M18 ${TOP + 78}h74`} stroke="#fff" strokeOpacity=".16" strokeWidth="1.5" />
        <path d={`M14 ${TOP}L50 12h10l36 26z`} fill={`url(#m${id})`} /><path d="M49 5h12v8H49z" fill="#9b958e" />
        <text x="55" y="100" textAnchor="middle">{pct}%</text>
      </svg>
      <figcaption><b>{s.crop.name}</b><strong>{s.amount ? `${Math.round(s.amount).toLocaleString('pt-BR')} ${s.unit}` : 'Sem entrada'}</strong><span>{formatHa(s.reaped)} de {formatHa(s.planted)}</span></figcaption>
    </figure>
  );
}
