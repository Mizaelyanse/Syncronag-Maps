import type { ReactNode } from 'react';
import { readings, type Layer } from './interpret';
import { complete } from './parse';
import { num } from './store';

type Slice = { name: string; value: number; color: string; note?: string };

/** Pizza com o nome e o valor de cada fatia ao lado: a cor nunca é a única pista. */
export function Pie({ title, slices, format, inside = (_, share) => `${Math.round(share * 100)}%`, children }: { title: string; slices: Slice[]; format: (s: Slice, share: number) => string; /** O que vai escrito na fatia. */ inside?: (s: Slice, share: number) => string; children?: ReactNode }) {
  const list = slices.filter((s) => s.value > 0), total = list.reduce((t, s) => t + s.value, 0);
  if (!total) return null;
  let at = -Math.PI / 2;
  const point = (a: number, r: number) => `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  return (
    <figure className="solo-pie">
      <figcaption>{title}</figcaption>
      <svg viewBox="0 0 100 100" role="img" aria-label={`${title}: ${list.map((s) => `${s.name}, ${format(s, s.value / total)}`).join('; ')}`}>
        {list.map((s) => {
          const share = s.value / total, from = at, to = (at += share * 2 * Math.PI), middle = (from + to) / 2;
          return (
            <g key={s.name}>
              <title>{`${s.name}: ${format(s, share)}`}</title>
              {list.length === 1 ? <circle cx="50" cy="50" r="48" fill={s.color} /> : <path d={`M50 50 L${point(from, 48)} A48 48 0 ${share > 0.5 ? 1 : 0} 1 ${point(to, 48)} Z`} fill={s.color} />}
              {share >= 0.1 && <text x={50 + 30 * Math.cos(list.length === 1 ? 0 : middle) * (list.length === 1 ? 0 : 1)} y={50 + (list.length === 1 ? 0 : 30 * Math.sin(middle))}>{inside(s, share)}</text>}
            </g>
          );
        })}
      </svg>
      <ul>{list.map((s) => <li key={s.name}><i style={{ background: s.color }} /><div><b>{s.name}</b><span>{format(s, s.value / total)}</span>{s.note && <small>{s.note}</small>}</div></li>)}</ul>
      {children}
    </figure>
  );
}

const short = (name: string) => name.replace(/ \(.*/, '');
const percent = (_: Slice, share: number) => `${num(share * 100, share < 0.1 ? 1 : 0)}%`;

/** O resultado inteiro numa pizza: quantos itens estão bons, faltando ou sobrando, e quais são. */
export function ResultPie({ layer }: { layer: Layer }) {
  const rs = readings(layer), of = (tones: string[]) => rs.filter((r) => tones.includes(r.tone));
  const slice = (name: string, tones: string[], color: string): Slice => { const l = of(tones); return { name, value: l.length, color, note: l.map((r) => short(r.name)).join(', ') }; };
  return <Pie title="Como está esta terra" inside={(s) => String(s.value)} format={(s) => `${s.value} de ${rs.length}`} slices={[slice('Bom', ['good', 'ok'], '#74b341'), slice('Pede atenção', ['low'], '#e8962e'), slice('Precisa corrigir', ['bad'], '#d9472b'), slice('Sobrando', ['over'], '#55a3d8')]} />;
}

/** O que ocupa os lugares da terra que seguram alimento: a soma dá a CTC. */
export function BasesPie({ layer, title }: { layer: Layer; title: string }) {
  const v = complete(layer.valores);
  if ([v.ca, v.mg, v.k, v.hal].some((x) => x === undefined)) return null;
  return <Pie title={title} format={percent} slices={[{ name: 'Cálcio', value: v.ca!, color: '#3987e5' }, { name: 'Magnésio', value: v.mg!, color: '#199e70' }, { name: 'Potássio', value: v.k!, color: '#c98500' }, { name: 'Acidez', value: v.hal!, color: '#d55181', note: 'Lugar que o calcário libera' }]} />;
}

export function TexturePie({ layers }: { layers: Layer[] }) {
  const l = layers.find((x) => x.valores.argila !== undefined && x.valores.areia !== undefined);
  if (!l) return null;
  // do grão maior para o menor, do mais claro para o mais escuro
  return <Pie title="Do que a terra é feita" format={percent} slices={[{ name: 'Areia', value: l.valores.areia!, color: '#e0c48c' }, { name: 'Silte', value: l.valores.silte ?? 0, color: '#b58a4e' }, { name: 'Argila', value: l.valores.argila!, color: '#8a5530' }]} />;
}
