import { useState } from 'react';
import { hectares } from '../geo';
import type { Data } from '../types';
import { folderOf, money, placeFolders, sumCosts, type Order, type Sum } from './store';

const PARTS = [['mao', 'Mão de obra'], ['diesel', 'Diesel'], ['produtos', 'Produtos']] as const;
const month = (m: string) => new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('. de ', ' ').replace(' de ', ' ');

const Bar = ({ s, most }: { s: Sum; most: number }) => <span className="cost-bar" aria-hidden="true">{PARTS.map(([k]) => s[k] > 0 && <i key={k} className={`cost-${k}`} style={{ width: `${(s[k] / most) * 100}%` }} />)}</span>;
const Split = ({ s }: { s: Sum }) => <small>{PARTS.map(([k, name]) => `${name} ${money(s[k])}`).join(', ')}</small>;

/** Quanto cada talhão custou na safra, inteira ou mês a mês. Só o administrador vê. */
export function Costs({ data, orders, onField }: { data: Data; orders: Order[]; onField: (id: string) => void }) {
  const [when, setWhen] = useState<string>();
  const months = [...new Set(orders.map((o) => o.data.slice(0, 7)))].sort(), m = when && months.includes(when) ? when : undefined;
  const list = m ? orders.filter((o) => o.data.startsWith(m)) : orders, all = sumCosts(list);
  const rows = [...new Set(list.map(folderOf))].map((id) => { const f = data.fields.find((x) => x.id === id); return { id, f, ha: f ? hectares(f.geometry) : 0, s: sumCosts(list.filter((o) => folderOf(o) === id)) }; }).sort((a, b) => b.s.total - a.s.total);
  const by = months.map((x) => ({ x, s: sumCosts(orders.filter((o) => o.data.startsWith(x))) })), most = Math.max(1, ...rows.map((r) => r.s.total)), top = Math.max(1, ...by.map((b) => b.s.total)), ha = rows.reduce((t, r) => t + r.ha, 0);
  const places = placeFolders(orders), name = (id: string) => places.find((p) => p.id === id)?.name;
  const names = (l: Order[]) => [...new Set(l.map((o) => o.funcionario_nome))].join(', ');
  if (!orders.length) return <p className="solo-soft">Nenhuma ordem de serviço nesta safra.</p>;
  return <>
    <div className="chips solo-dates" role="group" aria-label="Período"><button aria-pressed={!m} onClick={() => setWhen(undefined)}>Safra inteira</button>{months.map((x) => <button key={x} aria-pressed={x === m} onClick={() => setWhen(x)}>{month(x)}</button>)}</div>
    <div className="cost-total"><b>{money(all.total)}</b>{ha > 0 && <span>{money(all.total / ha)} por hectare trabalhado</span>}</div>
    <ul className="cost-key">{PARTS.map(([k, name]) => <li key={k}><i className={`cost-${k}`} />{name}<b>{money(all[k])}</b></li>)}</ul>
    {all.noWage.length > 0 && <p className="warn">Falta mão de obra em {all.noWage.length} {all.noWage.length === 1 ? 'ordem' : 'ordens'}: cadastre o salário de {names(all.noWage)} em Cadastros.</p>}
    {all.noFuel.length > 0 && <p className="warn">Falta o preço do diesel nas OS {all.noFuel.slice(0, 8).map((o) => o.numero).join(', ')}{all.noFuel.length > 8 && ' e outras'}.</p>}
    <section><h3>Por talhão</h3><ul className="cost-rows">{rows.map((r) => <li key={r.id}><button disabled={!r.f && !name(r.id)} onClick={() => onField(r.id)}><b>{r.f ? `Talhão ${r.f.number}` : name(r.id) ?? 'Talhão excluído'}</b><span>{money(r.s.total)}{r.ha > 0 && `, ${money(r.s.total / r.ha)} por ha`}</span><Bar s={r.s} most={most} /><Split s={r.s} /></button></li>)}</ul></section>
    {!m && by.length > 1 && <section><h3>Mês a mês</h3><ul className="cost-rows">{by.map((b) => <li key={b.x}><button onClick={() => setWhen(b.x)}><b>{month(b.x)}</b><span>{money(b.s.total)}</span><Bar s={b.s} most={top} /><Split s={b.s} /></button></li>)}</ul></section>}
  </>;
}
