import { cloud } from '../cloud';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal } from '../Access';
import { Icon } from '../Icon';
import { COMPACT, isApp } from '../native';
import { plain } from '../find';
import { save } from '../sealPdf';
import { PdfView } from '../solo/PdfView';
import { br, num, type SoilRow } from '../solo/store';
import type { Crop } from '../types';
import type { User } from '../session';
import { colorOf, covers, fetchSketch, fetchSketches, isOpen, pct, titleOf, type Service, type Sketch } from '../servico/store';
import { WorkSketch } from '../os/OrderView';
import { reportFile, sealedReport } from '../os/reportPdf';
import { hours, jobName, money, span, stateOf, sumCosts, teamOf, beforeOf, type Order } from '../os/store';
import { cents, isSoil } from '../contas/store';
import type { PastActs } from '../os/OrderTable';
import './pasta.css';
import { csvCell } from '../csv';
import { farmDate } from '../zone';

/** Uma linha da história do talhão. */
export type Row = { key: string; date: string; end?: string; sort: 'ordem' | 'servico' | 'solo' | 'conta' | 'nota'; what: string; who: string; os: string; gear: string; hours: number; fuel: number; detail: string; cost: number | null; work?: Service; order?: Order; open?: () => void; extra?: ReactNode };
const NAMES: Record<Row['sort'], string> = { ordem: 'Ordem', servico: 'Serviço', solo: 'Solo', conta: 'Conta', nota: 'Anotação' };
type Key = 'date' | 'what' | 'who' | 'os' | 'gear' | 'hours' | 'fuel' | 'detail' | 'cost' | 'map';


const day = (iso: string) => farmDate(iso);
const fuelOf = (o: Order) => o.diesel_gasto ?? o.abastecido ?? 0;
export function rowsOf(orders: Order[], works: Service[], soil: SoilRow[], costs: boolean): Row[] {
  const byOrder = new Map(works.filter((s) => s.ordem).map((s) => [s.ordem!, s]));
  return [
    ...orders.map((o): Row => ({
      key: o.id, date: o.data, end: o.data_final && o.data_final !== o.data ? o.data_final : undefined, sort: 'ordem', what: jobName(o), who: `${teamOf(o).join(', ')}${beforeOf(o).length ? ` (antes ${beforeOf(o).join(', ')})` : ''}`, os: o.numero, gear: o.bracal ? 'Braçal' : [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '),
      hours: o.aberta ? 0 : hours(o), fuel: fuelOf(o), detail: [o.aberta && 'Em aberto', o.ordens_produtos.map((p) => `${p.nome}, ${num(p.quantidade)} ${p.unidade}`).join('; '), jobName(o) === o.tipo && o.observacao].filter(Boolean).join('. '), cost: costs && o.ordens_custos ? sumCosts([o]).total : null, work: byOrder.get(o.id), order: o,
    })),
    // pintado sem ordem, ou de uma ordem que já não existe
    ...works.filter((s) => s.inicio_em && !orders.some((o) => o.id === s.ordem)).map((s): Row => ({ key: s.id, date: day(s.inicio_em!), sort: 'servico', what: titleOf(s), who: '', os: '', gear: '', hours: 0, fuel: 0, detail: isOpen(s) ? 'Em aberto' : 'Sem ordem', cost: null, work: s })),
    ...[...new Map(soil.map((r) => [r.data, r])).values()].map((r): Row => ({ key: `solo-${r.data}`, date: r.data, sort: 'solo', what: 'Análise de solo', who: r.laboratorio ?? '', os: '', gear: '', hours: 0, fuel: 0, detail: r.descricao ?? '', cost: null })),
  ];
}
const painted = (r: Row) => (r.work && !r.work.bracal && !r.work.local && r.work.status !== 'programado' && r.work.inicio_em ? r.work : undefined);

const COLS: { key: Key; name: string; right?: boolean }[] = [{ key: 'date', name: 'Data' }, { key: 'what', name: 'O que foi' }, { key: 'who', name: 'Quem' }, { key: 'os', name: 'OS' }, { key: 'gear', name: 'Máquina' }, { key: 'hours', name: 'Horas', right: true }, { key: 'fuel', name: 'Diesel', right: true }, { key: 'detail', name: 'Produto ou detalhe' }, { key: 'cost', name: 'Custo', right: true }, { key: 'map', name: 'Mapa' }];
const text = (r: Row, k: Key) => ({ date: br(r.date), what: r.what, who: r.who, os: r.os, gear: r.gear, hours: r.hours ? num(r.hours, 1) : '', fuel: r.fuel ? num(r.fuel, 1) : '', detail: r.detail, cost: r.cost === null ? '' : cents(r.cost), map: painted(r) && covers(r.work!) ? pct(r.work!.feito) : painted(r) ? 'Trajeto' : '' })[k];

/** Planilha que o Excel abre direto, com o que está na tela. */
export function toCsv(rows: Row[], cols = COLS): string {
  return '\ufeff' + [cols.map((c) => csvCell(c.name)), ...rows.map((r) => cols.map((c) => csvCell(text(r, c.key))))].map((l) => l.join(';')).join('\r\n');
}
export const download = (name: string, type: string, body: BlobPart) => { const url = URL.createObjectURL(new Blob([body], { type })); Object.assign(document.createElement('a'), { href: url, download: name }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000); };
const useCompact = () => useSyncExternalStore((on) => { const q = matchMedia(COMPACT); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, () => matchMedia(COMPACT).matches);

type Props = { /** "Talhão CA20", "Silo 2". */ name: string; /** Café, 7,9 ha. */ about: string; orders: Order[]; works: Service[]; soil: SoilRow[]; crops: Crop[]; user: User; costs: boolean; acts: PastActs; /** Linhas e abas de outras partes: contas, anotações. */ more?: Row[]; extraTabs?: { id: string; name: string; n: number; body: ReactNode | ((small: boolean) => ReactNode) }[]; /** Pasta que começa em outra aba. */ first?: string; actions?: ReactNode; /** Hectares, para o custo por hectare. */ area?: number; onSoil?: () => void; placeOf: (o: Order) => string };

/** A pasta do talhão, no formato que o fazendeiro já conhece: linhas, colunas, filtro e abas embaixo. */
export function FolderSheet(p: Props) {
  const { name, about, costs, crops } = p, small = useCompact();
  const all = useMemo(() => [...rowsOf(p.orders, p.works, p.soil, costs), ...(p.more ?? [])], [p.orders, p.works, p.soil, costs, p.more]);
  const [tab, setTab] = useState<string>(p.first ?? 'tudo'), [find, setFind] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'date', down: false });
  const [only, setOnly] = useState<Partial<Record<Key, string>>>({}), [menu, setMenu] = useState<Key | null>(null), [more, setMore] = useState(false), [picked, setPicked] = useState<string | null>(null);
  const words = plain(find).split(/\s+/).filter(Boolean), cols = COLS.filter((c) => (c.key !== 'cost' || costs) && all.some((r) => c.key === 'date' || c.key === 'what' || text(r, c.key)));
  const rows = all.filter((r) => (tab !== 'ordens' || r.sort === 'ordem') && (!from || (r.end ?? r.date) >= from) && (!to || r.date <= to) && Object.entries(only).every(([k, v]) => text(r, k as Key) === v) && (!words.length || words.every((w) => plain(cols.map((c) => text(r, c.key)).join(' ')).includes(w))))
    .sort((a, b) => { const v = (r: Row) => (sort.key === 'date' ? r.date : sort.key === 'hours' ? r.hours : sort.key === 'fuel' ? r.fuel : sort.key === 'cost' ? r.cost ?? -1 : text(r, sort.key)), x = v(a), y = v(b), by = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'pt-BR', { numeric: true }); return (sort.down ? -by : by) || a.date.localeCompare(b.date); });
  const maps = all.filter(painted).sort((a, b) => a.date.localeCompare(b.date)), current = rows.find((r) => r.key === picked) ?? null, dirty = !!(find || from || to || Object.keys(only).length);
  useEffect(() => { if (!menu) return; const off = (e: Event) => { if (!(e.target as HTMLElement).closest('.fs-menu, .fs-funnel')) setMenu(null); }; addEventListener('pointerdown', off); return () => removeEventListener('pointerdown', off); }, [menu]);
  const tabs: { id: string; name: string; n?: number }[] = [{ id: 'tudo', name: 'Tudo', n: all.length }, { id: 'ordens', name: 'Ordens', n: all.filter((r) => r.sort === 'ordem').length }, { id: 'mapas', name: 'Mapas', n: maps.length }, ...(costs ? [{ id: 'custos', name: 'Custos' }] : []), ...(p.extraTabs ?? []).map(({ id, name, n }) => ({ id, name, n })), ...(p.soil.length && p.onSoil ? [{ id: 'solo', name: 'Solo', n: new Set(p.soil.map((r) => r.data)).size }] : [])];
  const extra = p.extraTabs?.find((t) => t.id === tab), table = tab === 'tudo' || tab === 'ordens';
  const kinds = [...new Set(all.map((r) => r.what))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const total = { hours: rows.reduce((n, r) => n + r.hours, 0), fuel: rows.reduce((n, r) => n + r.fuel, 0), cost: rows.reduce((n, r) => n + (r.cost ?? 0), 0) };
  const whole = all.reduce((n, r) => n + (r.cost ?? 0), 0);
  return (
    <div className="fs">
      <div className="fs-head">
        <div><h2>{name}</h2><p>{[about, `${all.length} ${all.length === 1 ? 'registro' : 'registros'}`, costs && whole > 0 && money(whole), costs && whole > 0 && !!p.area && `${money(whole / p.area)} por hectare`].filter(Boolean).join(', ')}</p></div>
        <div className="fs-do">{p.actions}{table && rows.length > 0 && !isApp && <button className="excel" onClick={() => download(`${plain(name).replace(/\W+/g, '-')}.csv`, 'text/csv;charset=utf-8', toCsv(rows, cols))}><Icon name="down" />Baixar no Excel</button>}</div>
      </div>
      {table && all.length > 0 && <div className={`fs-filter${more ? ' more' : ''}`}>
        <input type="search" aria-label="Buscar nesta pasta" placeholder="Buscar nesta pasta" value={find} maxLength={60} onChange={(e) => setFind(e.target.value)} />
        {small && <button aria-expanded={more} onClick={() => setMore(!more)}>Filtrar</button>}
        <label>De<input type="date" aria-label="De" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label><label>até<input type="date" aria-label="Até" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
        <select aria-label="Serviço" value={only.what ?? ''} onChange={(e) => setOnly(({ what: _, ...o }) => (e.target.value ? { ...o, what: e.target.value } : o))}><option value="">Todos os serviços</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select>
        {dirty && <button onClick={() => { setFind(''); setFrom(''); setTo(''); setOnly({}); }}>Limpar filtro</button>}
      </div>}
      <div className={`fs-body${current && table && !small ? ' two' : ''}`}>
        {table && (rows.length ? <div className="fs-grid" tabIndex={0}><table>
          <thead><tr>{!small && <th className="n" aria-label="Linha" />}{(small ? [cols[1], cols[0], ...cols.slice(2)] : cols).map((c) => <th key={c.key} scope="col" className={`${c.right ? 'r ' : ''}k-${c.key}`} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}>
            <button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key && !sort.down })}>{c.name}</button>
            {!['date', 'hours', 'fuel', 'cost', 'detail'].includes(c.key) && <button type="button" className={`fs-funnel${only[c.key] ? ' on' : ''}`} aria-label={`Filtrar ${c.name}`} onClick={() => setMenu(menu === c.key ? null : c.key)}><Icon name="down" /></button>}
            {menu === c.key && <div className="fs-menu" role="menu"><button role="menuitem" onClick={() => { setOnly(({ [c.key]: _, ...o }) => o); setMenu(null); }}>Todos</button>{[...new Set(all.map((r) => text(r, c.key)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).slice(0, 60).map((v) => <button key={v} role="menuitem" aria-current={only[c.key] === v || undefined} onClick={() => { setOnly({ ...only, [c.key]: v }); setMenu(null); }}>{v}</button>)}</div>}
          </th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.key} aria-selected={r.key === picked} onClick={() => setPicked(r.key === picked && !small ? null : r.key)}>
            {!small && <td className="n">{i + 1}</td>}
            {(small ? [cols[1], cols[0], ...cols.slice(2)] : cols).map((c) => <td key={c.key} className={`${c.right ? 'r ' : ''}k-${c.key}`} title={c.key === 'detail' ? r.detail : undefined}>{c.key === 'what' ? <button type="button" className="fs-open" onClick={(e) => { e.stopPropagation(); setPicked(r.key); }}><i className={r.sort} title={NAMES[r.sort]} />{r.what}</button> : c.key === 'map' && painted(r) ? <><i className="chip" style={{ background: colorOf(r.work!, crops) }} />{text(r, 'map')}</> : c.key === 'date' && r.end ? <>{br(r.date)}<small> até {br(r.end)}</small></> : text(r, c.key)}</td>)}
          </tr>)}</tbody>
          <tfoot><tr>{!small && <td className="n" />}{(small ? [cols[1], cols[0], ...cols.slice(2)] : cols).map((c, i) => <td key={c.key} className={`${c.right ? 'r ' : ''}k-${c.key}`}>{i === 0 ? `${small ? '' : 'Total de '}${rows.length} ${rows.length === 1 ? 'linha' : 'linhas'}` : c.key === 'hours' ? num(total.hours, 1) : c.key === 'fuel' ? num(total.fuel, 1) : c.key === 'cost' ? cents(total.cost) : ''}</td>)}</tr></tfoot>
        </table></div> : <p className="empty">{all.length ? 'Nada com este filtro.' : 'Nada registrado aqui ainda. Cada ordem fechada entra sozinha.'}</p>)}
        {current && table && (small ? <Modal title={current.what} onClose={() => setPicked(null)}><Detail row={current} {...p} /><div className="row"><button onClick={() => setPicked(null)}>Fechar</button></div></Modal> : <aside className="fs-side"><Detail key={current.key} row={current} index={rows.indexOf(current) + 1} {...p} /></aside>)}
        {tab === 'mapas' && <Maps list={maps} crops={crops} onOpen={(r) => { setFind(''); setFrom(''); setTo(''); setOnly({}); setTab('tudo'); setPicked(r.key); }} />}
        {tab === 'custos' && <Months rows={all} area={p.area} />}
        {typeof extra?.body === 'function' ? extra.body(small) : extra?.body}
      </div>
      <div className="fs-tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => (t.id === 'solo' ? p.onSoil!() : setTab(t.id))}>{t.name}{t.n !== undefined && <span>{t.n}</span>}</button>)}</div>
    </div>
  );
}

function Detail({ row: r, index, crops, costs, acts, user, name, placeOf }: Props & { row: Row; index?: number }) {
  const work = painted(r), o = r.order, [sketch, setSketch] = useState<Sketch | null>(null), [bad, setBad] = useState(''), [trail, setTrail] = useState(false), [busy, setBusy] = useState(false), [pdf, setPdf] = useState<Uint8Array | null>(null);
  useEffect(() => { if (!work) return; let live = true; fetchSketch(work).then((s) => live && setSketch(s), (e) => live && setBad((e as Error).message)); return () => { live = false; }; }, [work?.id]);
  /** Plantio de cultura perene: quantas mudas, ditas ao fechar. */
  const [plants, setPlants] = useState(0);
  useEffect(() => { if (!o || !/^plantio/i.test(o.tipo)) return; let live = true; cloud?.from('mudas').select('quantidade').eq('ordem', o.id).then(({ data }) => { if (live && data?.[0]) setPlants(data[0].quantidade); }); return () => { live = false; }; }, [o?.id]);
  const facts = ([['Data', `${br(r.date)}${r.end ? ` até ${br(r.end)}` : ''}`], ['Quem', r.who], ['Situação', o && [stateOf(o, r.work).text, stateOf(o, r.work).note].filter(Boolean).join(', ')], ['Mudas plantadas', plants ? plants.toLocaleString('pt-BR') : ''], ['Terminou', o?.terminou_em && day(o.terminou_em).split('-').reverse().join('/')], ['Conferido', o && !o.aberta && (o.conferida_em ? `${br(day(o.conferida_em))}${o.conferida_por ? `, por ${o.conferida_por}` : ''}` : '')], ['Mudou de dia', o?.mudancas?.map((m) => `de ${br(m.de).slice(0, 5)} para ${br(m.para).slice(0, 5)}${m.motivo ? `, ${m.motivo.toLowerCase()}` : ''}`).join('; ')], ['Ficou para depois', r.work?.paradas?.filter((x) => x.motivo).map((x) => `${br(day(x.em)).slice(0, 5)}, ${x.motivo!.toLowerCase()}`).join('; ')], ['Máquina', r.gear], ['Horas', r.hours > 0 && span(r.hours)], ['Horímetro', o && !o.aberta && o.hor_inicial !== null && `${num(o.hor_inicial, 1)} a ${num(o.hor_final ?? o.hor_inicial, 1)}`], ['Diesel', r.fuel > 0 && `${num(r.fuel, 1)} L`], ['Produtos', o?.ordens_produtos.map((x) => `${x.nome}, ${num(x.quantidade)} ${x.unidade}`).join('; ')], ['Custo', costs && r.cost !== null && money(r.cost)], ['Recado', r.work?.recado], ['Observação', o ? o.observacao : r.detail]] as [string, string | false | null | undefined][]).filter((x): x is [string, string] => !!x[1]);
  const say = [`${r.what}, ${name}${r.os ? `, OS ${r.os}` : ''}`, ...facts.filter(([k]) => k !== 'Custo').map(([k, v]) => `${k}: ${v}`), work && covers(work) && `Feito: ${pct(work.feito)}`].filter(Boolean).join('\n');
  const print = async () => { setBusy(true); try { const rep = { company: user.empresa, companyName: user.empresaNome, by: user.nome, costs, orders: [o!], placeOf, filters: [`OS ${o!.numero}`] }, { bytes } = await sealedReport(rep); if (isApp) setPdf(bytes); else save(bytes, reportFile(rep, 'pdf')); } catch (e) { setBad((e as Error).message); } setBusy(false); };
  const wait = o?.exclusao && !o.exclusao.recusou;
  return <>
    <header>{index && <small>Linha {index}</small>}<h3>{r.what}{r.os && `, OS ${r.os}`}</h3></header>
    {work && (sketch ? sketch.shape.length || sketch.lines.length ? <div className="fs-map">
      <div className="fs-switch" role="group" aria-label="O que mostrar"><button aria-pressed={!trail} onClick={() => setTrail(false)}>Pintura</button><button aria-pressed={trail} onClick={() => setTrail(true)}>Trajeto</button></div>
      <WorkSketch sketch={sketch} color={colorOf(work, crops)} trail={trail} />
      {covers(work) && <p><span><i style={{ background: colorOf(work, crops) }} />Pintado, {pct(work.feito)}</span><span><i className="left" />Falta, {pct(Math.max(0, 100 - work.feito))}</span></p>}
    </div> : <p className="solo-soft">Este serviço foi fechado sem pintura.</p> : !bad && <p className="solo-soft">Abrindo o mapa.</p>)}
    {bad && <p className="warn" role="alert">{bad}</p>}
    <dl className="os-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {r.extra}
    <div className="fs-acts">
      <button className="zap" onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(say)}`, '_blank', 'noopener')}>WhatsApp</button>
      {o && !o.aberta && <button disabled={busy} onClick={print}>{busy ? 'Montando' : 'PDF'}</button>}
      {work && acts.report && <button onClick={() => acts.report!(work)}>Relatório do serviço</button>}
      {work && <button onClick={() => acts.see(work)}>Ver no mapa grande</button>}
    </div>
    {wait && <p className="solo-soft">{acts.decide ? `${o!.exclusao!.nome} pediu para apagar: ${o!.exclusao!.motivo}` : 'Esperando a Diretoria ou Coordenadoria autorizar a exclusão.'}</p>}
    {o && acts.decide && wait && <div className="fs-acts"><button className="danger" disabled={acts.busy} onClick={() => acts.decide!(o, true)}>Autorizar</button><button disabled={acts.busy} onClick={() => acts.decide!(o, false)}>Recusar</button></div>}
    {o && !o.aberta && acts.ask && <div className="fs-acts">{wait ? <button disabled={acts.busy} onClick={() => acts.drop!(o)}>Desistir de apagar</button> : <button disabled={acts.busy} onClick={() => acts.ask!(o)}>Apagar esta OS</button>}</div>}
    {pdf && <PdfView bytes={pdf} name={`OS ${r.os}`} onClose={() => setPdf(null)} />}
  </>;
}

/** Todos os mapas pintados, do mais antigo para o mais novo. */
function Maps({ list, crops, onOpen }: { list: Row[]; crops: Crop[]; onOpen: (r: Row) => void }) {
  const [got, setGot] = useState<Map<string, Sketch> | null>(null), [bad, setBad] = useState(''), box = useRef<HTMLDivElement>(null), ids = list.map((r) => r.work!.id).join();
  useEffect(() => { let live = true; fetchSketches(list.map((r) => r.work!)).then((m) => live && setGot(m), (e) => live && setBad((e as Error).message)); return () => { live = false; }; }, [ids]);
  if (!list.length) return <p className="empty">Nenhum mapa pintado ainda. Ele aparece quando um serviço com máquina é feito.</p>;
  return bad ? <p className="warn" role="alert">{bad}</p> : <div className="fs-maps" ref={box}>{list.map((r) => { const s = got?.get(r.work!.id); return <button key={r.key} onClick={() => onOpen(r)}>{s ? <WorkSketch sketch={s} color={colorOf(r.work!, crops)} trail={false} /> : <span className="wait" />}<b><i style={{ background: colorOf(r.work!, crops) }} />{r.what}{covers(r.work!) && <em>{pct(r.work!.feito)}</em>}</b><small>{br(r.date)}{r.who && `, ${r.who.split(' ')[0]}`}{r.os && `, OS ${r.os}`}</small></button>; })}</div>;
}

const PARTS: { name: string; of: (r: Row) => number }[] = [
  { name: 'Mão de obra', of: (r) => r.order?.ordens_custos?.mao_obra ?? 0 }, { name: 'Diesel', of: (r) => r.order?.ordens_custos?.diesel ?? 0 }, { name: 'Produtos', of: (r) => r.order?.ordens_custos?.produtos ?? 0 }, { name: 'Contas', of: (r) => (r.sort === 'conta' && !isSoil(r.what) ? r.cost ?? 0 : 0) }, { name: 'Análises', of: (r) => (r.sort === 'conta' && isSoil(r.what) ? r.cost ?? 0 : 0) },
];
/** Custos mês a mês: soma sozinho o que vem das ordens e das contas. */
function Months({ rows, area }: { rows: Row[]; area?: number }) {
  const paid = rows.filter((r) => PARTS.some((x) => x.of(r))), months = [...new Set(paid.map((r) => r.date.slice(0, 7)))].sort(), label = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace(' de ', ' ').replace('.', '');
  const missing = rows.filter((r) => r.order && !r.order.aberta && r.order.ordens_custos && (r.order.ordens_custos.mao_obra === null || r.order.ordens_custos.diesel === null)).length, sum = (l: Row[], f: (r: Row) => number) => l.reduce((n, r) => n + f(r), 0), of = (m: string) => paid.filter((r) => r.date.startsWith(m)), v = (n: number) => (n ? cents(n) : '');
  if (!paid.length) return <p className="empty">Nenhum custo ainda. Ele sai das ordens fechadas, do salário das pessoas e do preço do diesel e dos produtos.</p>;
  return <div className="fs-costs"><p className="solo-soft">Soma sozinho o que vem das ordens{paid.some((r) => r.sort === 'conta') && ' e das contas'}.{missing > 0 && ` Em ${missing} ${missing === 1 ? 'ordem falta' : 'ordens falta'} o salário ou o preço do diesel.`}</p><div className="fs-grid"><table>
    <thead><tr><th>Custo</th>{months.map((m) => <th key={m} className="r">{label(m)}</th>)}<th className="r">Total</th>{area && <th className="r">Por hectare</th>}</tr></thead>
    <tbody>{PARTS.filter((x) => sum(paid, x.of)).map((x) => <tr key={x.name}><td><b>{x.name}</b></td>{months.map((m) => <td key={m} className="r">{v(sum(of(m), x.of))}</td>)}<td className="r"><b>{v(sum(paid, x.of))}</b></td>{area && <td className="r">{v(sum(paid, x.of) / area)}</td>}</tr>)}</tbody>
    <tfoot><tr><td>Total</td>{months.map((m) => <td key={m} className="r">{v(PARTS.reduce((n, x) => n + sum(of(m), x.of), 0))}</td>)}<td className="r">{v(PARTS.reduce((n, x) => n + sum(paid, x.of), 0))}</td>{area && <td className="r">{v(PARTS.reduce((n, x) => n + sum(paid, x.of), 0) / area)}</td>}</tr></tfoot>
  </table></div></div>;
}
