import { Failed } from '../Failed';
import { useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { br } from '../solo/store';
import { reais, type Move } from './tanks';

type Row = Move & { toneis: { nome: string } };
const month = (m: string) => { const t = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const litres = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString('pt-BR')} L`;

/** Quanto diesel cada frota levou e quanto custou, pelo preço pago nas entradas. Só a chefia vê. */
export function FleetCosts() {
  const [rows, setRows] = useState<Row[] | null>(null), [failed, setFailed] = useState(false), [when, setWhen] = useState(''), [open, setOpen] = useState<string | null>(null), [again, setAgain] = useState(0);
  useEffect(() => {
    let live = true; setFailed(false);
    (async () => {
      const all: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await cloud!.from('tonel_movimentos').select('id,tonel,tipo,quantidade,data,observacao,por_nome,criado_em,maquina,maquina_nome,fornecedor,nota,toneis!inner(nome,tipo),tonel_custos(preco,valor)').eq('toneis.tipo', 'combustivel').order('data', { ascending: false }).order('criado_em', { ascending: false }).order('id').range(from, from + 999);
        if (!live) return;
        if (error) return setFailed(true);
        all.push(...(data as unknown as Row[]));
        if (data.length < 1000) break;
      }
      setRows(all);
    })();
    return () => { live = false; };
  }, [again]);
  const months = useMemo(() => [...new Set((rows ?? []).map((r) => r.data.slice(0, 7)))].sort().reverse(), [rows]), list = (rows ?? []).filter((r) => !when || r.data.startsWith(when));
  if (failed) return <Failed onRetry={() => setAgain((n) => n + 1)} />;
  if (!rows) return <p className="solo-soft">Carregando.</p>;
  if (!rows.length) return <p className="empty">Nenhum diesel lançado ainda. O Escritório registra a entrada em Silos e tonéis, com o preço pago.</p>;
  const sum = (l: Row[]) => ({ n: l.length, q: l.reduce((s, r) => s + Number(r.quantidade), 0), v: l.reduce((s, r) => s + Number(r.tonel_custos?.valor ?? 0), 0), miss: l.some((r) => r.tonel_custos?.valor == null) });
  const ins = list.filter((r) => r.tipo === 'entrada'), outs = list.filter((r) => r.tipo === 'saida'), bought = sum(ins), used = sum(outs), key = (r: Row) => r.maquina_nome || 'Sem frota';
  const groups = [...new Set(outs.map(key))].map((name) => ({ name, of: outs.filter((r) => key(r) === name) })).map((g) => ({ ...g, s: sum(g.of) })).sort((a, b) => b.s.v - a.s.v || b.s.q - a.s.q), most = Math.max(1, ...groups.map((g) => g.s.q));
  return <>
    {months.length > 1 && <div className="chips solo-dates" role="group" aria-label="Período"><button aria-pressed={!when} onClick={() => setWhen('')}>Tudo</button>{months.map((m) => <button key={m} aria-pressed={when === m} onClick={() => setWhen(m)}>{month(m)}</button>)}</div>}
    <dl className="tank-sum fleet-sum"><div><dt>Diesel usado</dt><dd>{reais(used.v)}</dd><dt>{litres(used.q)}</dt></div><div><dt>Diesel comprado</dt><dd>{reais(bought.v)}</dd><dt>{litres(bought.q)}</dt></div></dl>
    {(bought.miss || used.miss) && <p className="warn">Falta o preço de alguma entrada. O Escritório informa em Silos e tonéis.</p>}
    <section><h3>Por frota</h3>{!groups.length ? <p className="solo-soft">Nenhuma saída neste período.</p> : <ul className="cost-rows">{groups.map((g) => <li key={g.name}><button aria-expanded={open === g.name} onClick={() => setOpen(open === g.name ? null : g.name)}><b>{g.name}</b><span>{reais(g.s.v)}</span><span className="cost-bar" aria-hidden="true"><i className="cost-diesel" style={{ width: `${(g.s.q / most) * 100}%` }} /></span><small>{litres(g.s.q)} em {g.s.n === 1 ? '1 saída' : `${g.s.n} saídas`}</small></button>
      {open === g.name && <div className="os-sheet"><table><thead><tr>{['Data', 'Litros', 'Custo', 'Tonel', 'Quem lançou', 'Observação'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{g.of.map((r) => <tr key={r.id}><td data-name="Data"><b>{br(r.data)}</b></td><td data-name="Litros">{litres(Number(r.quantidade))}</td><td data-name="Custo">{r.tonel_custos?.valor != null ? reais(Number(r.tonel_custos.valor)) : 'Falta preço'}</td><td data-name="Tonel">{r.toneis.nome}</td><td data-name="Quem lançou">{r.por_nome}</td><td data-name="Observação">{r.observacao || <span className="solo-soft">Sem</span>}</td></tr>)}</tbody></table></div>}</li>)}</ul>}</section>
    {ins.length > 0 && <section><h3>Compras</h3><div className="os-sheet"><table><thead><tr>{['Data', 'Litros', 'Preço', 'Total', 'Fornecedor', 'Nota', 'Tonel'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{ins.map((r) => <tr key={r.id}><td data-name="Data"><b>{br(r.data)}</b></td><td data-name="Litros">{litres(Number(r.quantidade))}</td><td data-name="Preço">{r.tonel_custos?.preco != null ? reais(Number(r.tonel_custos.preco)) : 'Falta preço'}</td><td data-name="Total">{r.tonel_custos?.valor != null ? reais(Number(r.tonel_custos.valor)) : ''}</td><td data-name="Fornecedor">{r.fornecedor || <span className="solo-soft">Sem</span>}</td><td data-name="Nota">{r.nota || <span className="solo-soft">Sem</span>}</td><td data-name="Tonel">{r.toneis.nome}</td></tr>)}</tbody></table></div></section>}
    <p className="solo-soft fleet-tip">O custo por talhão usa o diesel gasto em cada OS. Aqui é o que saiu do tonel para cada frota: são duas formas de ver o mesmo diesel, então não some as duas.</p>
  </>;
}
