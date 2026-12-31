import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal } from '../Access';
import { plain } from '../find';
import { Icon } from '../Icon';
import { COMPACT, isApp } from '../native';
import { br } from '../solo/store';
import { download } from './FolderSheet';
import './pasta.css';
import { csvCell } from '../csv';

/** Uma coluna. `v` é o valor de verdade, que ordena, soma e vai para o Excel; `show`, o que aparece, quando é diferente. */
export type Col<T> = { key: string; name: string; v: (r: T) => string | number | null | undefined; show?: (r: T) => ReactNode; text?: (r: T) => string; right?: boolean; /** Data no formato 2026-12-31. */ date?: boolean; /** Poucos valores que se repetem: ganha o funil. */ pick?: boolean; /** Soma no rodapé. */ sum?: (n: number) => string };
type Props<T> = {
  name: string; about?: ReactNode; rows: T[]; id: (r: T) => string; cols: Col<T>[]; find: string; file: string; empty: ReactNode; actions?: ReactNode;
  /** Coluna do seletor da barra, com o texto de "todos". */ by?: [string, string]; /** Coluna da data, para o de/até. */ day?: string; /** Lançamentos: começa pelo mais novo. */ newest?: boolean;
  /** Desativado: fica apagado. */ off?: (r: T) => boolean; /** Pede atenção: vermelho na primeira coluna. */ alert?: (r: T) => boolean;
  /** Botões do fim da linha. */ acts?: (r: T) => ReactNode; /** O que mais dá para fazer, na ficha do lado. */ more?: (r: T, close: () => void) => ReactNode; note?: (r: T) => ReactNode; /** Dentro de outra tela: altura pelo conteúdo. */ inline?: boolean; onOpen?: (r: T) => void;
};
const useCompact = () => useSyncExternalStore((on) => { const q = matchMedia(COMPACT); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, () => matchMedia(COMPACT).matches);
const say = <T,>(c: Col<T>, r: T): string => { if (c.text) return c.text(r); const v = c.v(r); return v === null || v === undefined || v === '' ? '' : c.date ? br(String(v)) : typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : v; };

/** O que passa pelos filtros, na ordem pedida. Separado da tela para poder ser testado. */
export function arrange<T>(rows: T[], cols: Col<T>[], f: { find: string; only: Record<string, string>; from: string; to: string; day?: string; sort: { key: string; down: boolean } }): T[] {
  const words = plain(f.find).split(/\s+/).filter(Boolean), of = (k?: string) => cols.find((c) => c.key === k), day = of(f.day), by = of(f.sort.key) ?? cols[0];
  return rows.filter((r) => (!day || ((!f.from || String(day.v(r) ?? '') >= f.from) && (!f.to || (!!day.v(r) && String(day.v(r)) <= f.to)))) && Object.entries(f.only).every(([k, v]) => { const c = of(k); return !c || say(c, r) === v; }) && (!words.length || ((t) => words.every((w) => t.includes(w)))(plain(cols.map((c) => say(c, r)).join(' ')))))
    .sort((a, b) => { const x = by.v(a), y = by.v(b), none = (v: unknown) => v === null || v === undefined || v === ''; if (none(x) || none(y)) return +none(x) - +none(y); const n = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true }); return (f.sort.down ? -n : n) || String(cols[0].v(a)).localeCompare(String(cols[0].v(b)), 'pt-BR', { numeric: true }); });
}
/** Lista grande em planilha, igual à do Histórico: busca, filtro por coluna, ordem, datas, Excel e a ficha do lado. */
export function Grid<T>(p: Props<T>) {
  const { rows: all, id } = p, small = useCompact(), [find, setFind] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [sort, setSort] = useState({ key: p.newest && p.day ? p.day : p.cols[0].key, down: !!p.newest }), [only, setOnly] = useState<Record<string, string>>({}), [menu, setMenu] = useState<string | null>(null), [more, setMore] = useState(false), [picked, setPicked] = useState<string | null>(null);
  // coluna que ninguém preencheu não ocupa lugar
  const cols = p.cols.filter((c, i) => i === 0 || all.some((r) => say(c, r))), rows = arrange(all, p.cols, { find, only, from, to, day: p.day, sort }), current = all.find((r) => id(r) === picked) ?? null, dirty = !!(find || from || to || Object.keys(only).length);
  const by = p.by && p.cols.find((c) => c.key === p.by![0]), values = (c: Col<T>) => [...new Set(all.map((r) => say(c, r)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })), set = (k: string, v: string) => setOnly(({ [k]: _, ...o }) => (v ? { ...o, [k]: v } : o));
  useEffect(() => { if (!menu) return; const off = (e: Event) => { if (!(e.target as HTMLElement).closest('.fs-menu, .fs-funnel')) setMenu(null); }; addEventListener('pointerdown', off); return () => removeEventListener('pointerdown', off); }, [menu]);
  const excel = () => { download(`${p.file}.csv`, 'text/csv;charset=utf-8', '\ufeff' + [cols.map((c) => csvCell(c.name)), ...rows.map((r) => cols.map((c) => csvCell(say(c, r))))].map((l) => l.join(';')).join('\r\n')); };
  const close = () => setPicked(null), card = current && <><dl className="os-facts">{p.cols.slice(1).map((c) => [c, say(c, current)] as const).filter(([, v]) => v).map(([c, v]) => <div key={c.key}><dt>{c.name}</dt><dd>{v}</dd></div>)}</dl>{p.note?.(current)}{(p.acts || p.more) && <div className="fs-acts">{p.acts?.(current)}{p.more?.(current, close)}</div>}</>;
  return <div className={`fs fs-list${p.inline ? ' inline' : ''}`}>
    <div className="fs-head"><div><h2>{p.name}</h2>{p.about && <p>{p.about}</p>}</div><div className="fs-do">{p.actions}{rows.length > 0 && !isApp && <button className="excel" onClick={excel}><Icon name="down" />Baixar no Excel</button>}</div></div>
    {all.length > 0 && <div className={`fs-filter${more ? ' more' : ''}`}>
      <input type="search" aria-label={p.find} placeholder={p.find} value={find} maxLength={60} onChange={(e) => setFind(e.target.value)} />
      {small && <button aria-expanded={more} onClick={() => setMore(!more)}>Filtrar</button>}
      {by && <select aria-label={by.name} value={only[by.key] ?? ''} onChange={(e) => set(by.key, e.target.value)}><option value="">{p.by![1]}</option>{values(by).map((v) => <option key={v}>{v}</option>)}</select>}
      {p.day && <><label>De<input type="date" aria-label="De" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label><label>até<input type="date" aria-label="Até" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label></>}
      {dirty && <button onClick={() => { setFind(''); setFrom(''); setTo(''); setOnly({}); }}>Limpar filtro</button>}
    </div>}
    <div className={`fs-body${current && !small ? ' two' : ''}`}>
      {rows.length ? <div className="fs-grid" tabIndex={0}><table>
        <thead><tr>{!small && <th className="n" aria-label="Linha" />}{cols.map((c, i) => <th key={c.key} scope="col" className={`${c.right ? 'r ' : ''}${i ? '' : 'k-what '}`} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}>
          <button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key && !sort.down })}>{c.name}</button>
          {c.pick && <button type="button" className={`fs-funnel${only[c.key] ? ' on' : ''}`} aria-label={`Filtrar ${c.name}`} onClick={() => setMenu(menu === c.key ? null : c.key)}><Icon name="down" /></button>}
          {menu === c.key && <div className="fs-menu" role="menu"><button role="menuitem" onClick={() => { set(c.key, ''); setMenu(null); }}>Todos</button>{values(c).slice(0, 80).map((v) => <button key={v} role="menuitem" aria-current={only[c.key] === v || undefined} onClick={() => { set(c.key, v); setMenu(null); }}>{v}</button>)}</div>}
        </th>)}{p.acts && !small && <th className="c-do" aria-label="Ações" />}</tr></thead>
        <tbody>{rows.map((r, n) => <tr key={id(r)} aria-selected={id(r) === picked} className={p.off?.(r) ? 'off' : p.alert?.(r) ? 'hot' : undefined} onClick={() => (p.onOpen ? p.onOpen(r) : setPicked(id(r) === picked && !small ? null : id(r)))}>
          {!small && <td className="n">{n + 1}</td>}
          {cols.map((c, i) => <td key={c.key} className={`${c.right ? 'r ' : ''}${i ? '' : 'k-what '}`}>{i ? c.show?.(r) ?? say(c, r) : <button type="button" className="fs-open" onClick={(e) => { e.stopPropagation(); if (p.onOpen) p.onOpen(r); else setPicked(id(r)); }}>{c.show?.(r) ?? say(c, r)}</button>}</td>)}
          {p.acts && !small && <td className="c-do" onClick={(e) => e.stopPropagation()}>{p.acts(r)}</td>}
        </tr>)}</tbody>
        <tfoot><tr>{!small && <td className="n" />}{cols.map((c, i) => <td key={c.key} className={`${c.right ? 'r ' : ''}${i ? '' : 'k-what '}`}>{i === 0 ? `${rows.length === all.length ? '' : `${rows.length} de `}${all.length} ${all.length === 1 ? 'linha' : 'linhas'}` : c.sum ? c.sum(rows.reduce((t, r) => t + Number(c.v(r) ?? 0), 0)) : ''}</td>)}{p.acts && !small && <td className="c-do" />}</tr></tfoot>
      </table></div> : <div className="empty">{all.length ? 'Nada com este filtro.' : p.empty}</div>}
      {current && (small ? <Modal title={say(p.cols[0], current)} onClose={close}>{card}<div className="row"><button onClick={close}>Fechar</button></div></Modal> : <aside className="fs-side"><header><h3>{say(p.cols[0], current)}</h3></header>{card}</aside>)}
    </div>
  </div>;
}
