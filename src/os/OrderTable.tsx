import { Fragment, useState } from 'react';
import { plain } from '../find';
import { br, num } from '../solo/store';
import type { Service } from '../servico/store';
import { LevelTag } from './Level';
import { days, firsts, hours, money, span, stateOf, sumCosts, teamOf, type Order } from './store';

type Key = 'numero' | 'prioridade' | 'talhao' | 'tipo' | 'pessoa' | 'maquina' | 'data' | 'horimetro' | 'situacao';
const COLUMNS: { key: Key; name: string }[] = [{ key: 'numero', name: 'OS' }, { key: 'prioridade', name: 'Prioridade' }, { key: 'talhao', name: 'Talhão ou lugar' }, { key: 'tipo', name: 'Serviço' }, { key: 'pessoa', name: 'Funcionário' }, { key: 'maquina', name: 'Máquina e implemento' }, { key: 'data', name: 'Início' }, { key: 'horimetro', name: 'Horímetro' }, { key: 'situacao', name: 'Situação' }];
export type Acts = { busy: boolean; close?: (o: Order) => void; edit: (o: Order) => void; remove: (o: Order) => void; /** Só quando a missão não está no celular de ninguém. */ send?: (o: Order) => void };

/** As ordens em aberto em linhas e colunas: buscar, ordenar pelo título da coluna e fechar na própria linha. */
export function OrderTable({ list, workOf, nameOf, fresh, acts }: { list: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; /** Número da que acabou de ser enviada. */ fresh?: string; /** Vazio: só consulta. */ acts?: Acts }) {
  const [find, setFind] = useState(''), [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'data', down: false });
  const rows = list.map((o) => { const state = stateOf(o, workOf(o)); return { o, state, cells: { numero: o.numero, prioridade: o.prioridade ? String(o.prioridade) : '', talhao: nameOf(o), tipo: o.tipo, pessoa: teamOf(o).join(', '), maquina: o.bracal ? 'Braçal' : [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '), data: br(o.data), horimetro: o.hor_inicial === null ? '' : num(o.hor_inicial, 1), situacao: state.text } as Record<Key, string> }; });
  const words = plain(find).split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => { const all = plain([...Object.values(r.cells), r.o.observacao].join(' ')); return words.every((w) => all.includes(w)); }).sort((a, b) => {
    const by = sort.key === 'data' ? a.o.data.localeCompare(b.o.data) : sort.key === 'horimetro' ? (a.o.hor_inicial ?? -1) - (b.o.hor_inicial ?? -1) : sort.key === 'prioridade' ? (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) : a.cells[sort.key].localeCompare(b.cells[sort.key], 'pt-BR', { numeric: true });
    const up = +(b.state.tone === 'ended' && !!b.o.bracal) - +(a.state.tone === 'ended' && !!a.o.bracal); // os que pediram para finalizar vêm primeiro
    return up || (sort.down ? -by : by) || (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) || a.o.numero.localeCompare(b.o.numero);
  });
  return <>
    {list.length > 1 && <label className="os-find">Buscar<input id="os-find" type="search" value={find} maxLength={60} placeholder="Talhão, funcionário, serviço, número da OS" onChange={(e) => setFind(e.target.value)} /></label>}
    {!shown.length ? <p className="empty">Nenhuma ordem encontrada.</p> : (
      <div className="os-sheet"><table>
        <thead><tr>{COLUMNS.map((c) => <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}><button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key && !sort.down })}>{c.name}</button></th>)}{acts && <th scope="col">Ações</th>}</tr></thead>
        <tbody>{shown.map(({ o, state, cells }) => (
          <tr key={o.id} className={o.numero === fresh ? 'fresh' : undefined}>
            {COLUMNS.map((c) => <td key={c.key} data-name={c.name}>{c.key === 'numero' ? <b>{o.numero}</b> : c.key === 'prioridade' && o.prioridade ? <LevelTag n={o.prioridade} name /> : c.key === 'situacao' ? <><span className={`state ${state.tone}`}>{state.text}</span>{o.ordens_custos && <small>{money(sumCosts([o]).total)} até agora</small>}{(state.tone === 'none' || state.tone === 'draft') && acts?.send && <button type="button" disabled={acts.busy} onClick={() => acts.send!(o)}>Enviar</button>}</> : c.key === 'tipo' ? <>{o.tipo}{o.observacao && <small title={o.observacao}>{o.observacao}</small>}</> : cells[c.key] || <span className="solo-soft">Sem</span>}</td>)}
            {acts && <td className="do">{acts.close && <button type="button" className="primary" disabled={acts.busy} onClick={() => acts.close!(o)}>Fechar</button>}<button type="button" disabled={acts.busy} onClick={() => acts.edit(o)}>Corrigir</button><button type="button" className="danger" disabled={acts.busy} onClick={() => acts.remove(o)}>Excluir</button></td>}
          </tr>))}</tbody>
      </table></div>)}
  </>;
}

/** O que o dono da tela pode fazer com uma ordem fechada. */
export type PastActs = { busy: boolean; /** Editor: pedir para apagar, ou desistir. */ ask?: (o: Order) => void; drop?: (o: Order) => void; /** Administrador: responder ao pedido. */ decide?: (o: Order, yes: boolean) => void; see: (s: Service) => void };
type Past = 'data' | 'tipo' | 'numero' | 'pessoa' | 'maquina' | 'horas' | 'diesel' | 'custo';
const month = (d: string) => { const t = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
/** As ordens fechadas de um talhão em linhas e colunas, separadas por mês quando estão em ordem de data. */
export function PastTable({ list, workOf, costs, seasonName, acts }: { list: Order[]; workOf: (o: Order) => Service | undefined; costs: boolean; seasonName: (o: Order) => string; acts: PastActs }) {
  const [sort, setSort] = useState<{ key: Past; down: boolean }>({ key: 'data', down: true });
  const cols: { key?: Past; name: string }[] = [{ key: 'data', name: 'Data' }, { key: 'tipo', name: 'Serviço' }, { key: 'numero', name: 'OS' }, { key: 'pessoa', name: 'Funcionário' }, { key: 'maquina', name: 'Máquina e implemento' }, { key: 'horas', name: 'Horas' }, { name: 'Horímetro' }, { key: 'diesel', name: 'Diesel' }, { name: 'Produtos' }, { name: 'Observação' }, ...(costs ? [{ key: 'custo', name: 'Custo' } as const] : []), { name: 'Ações' }];
  const fuel = (o: Order) => o.diesel_gasto ?? o.abastecido, gear = (o: Order) => (o.bracal ? 'Braçal' : [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', ')), cost = (o: Order) => (o.ordens_custos ? sumCosts([o]).total : 0);
  const value = (o: Order): string | number => ({ data: o.data, tipo: o.tipo, numero: o.numero, pessoa: o.funcionario_nome, maquina: gear(o), horas: hours(o), diesel: fuel(o) ?? -1, custo: cost(o) })[sort.key];
  const rows = [...list].sort((a, b) => { const x = value(a), y = value(b), by = typeof x === 'number' ? x - (y as number) : x.localeCompare(y as string, 'pt-BR', { numeric: true }); return (sort.down ? -by : by) || b.data.localeCompare(a.data); }), group = (o: Order) => `${month(o.data)}, ${seasonName(o)}`;
  const none = <span className="solo-soft">Sem</span>;
  return (
    <div className="os-sheet past"><table>
      <thead><tr>{cols.map((c) => <th key={c.name} scope="col" aria-sort={c.key && sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}>{c.key ? <button type="button" onClick={() => setSort({ key: c.key!, down: sort.key === c.key ? !sort.down : c.key === 'data' })}>{c.name}</button> : c.name}</th>)}</tr></thead>
      <tbody>{rows.map((o, i) => { const work = workOf(o), last = o.data_final && o.data_final !== o.data ? o.data_final : null, wait = o.exclusao && !o.exclusao.recusou; return (
        <Fragment key={o.id}>
          {sort.key === 'data' && (!i || group(rows[i - 1]) !== group(o)) && <tr className="month"><th colSpan={cols.length} scope="colgroup">{group(o)}</th></tr>}
          <tr className={wait ? 'leaving' : undefined}>
            <td data-name="Data"><b>{br(o.data)}</b>{last && <small>até {br(last)}, {days(o.data, last)}</small>}</td>
            <td data-name="Serviço">{o.tipo}</td><td data-name="OS">{o.numero}</td><td data-name="Funcionário">{teamOf(o).join(', ')}</td><td data-name="Máquina e implemento">{gear(o) || none}</td>
            <td data-name="Horas">{span(hours(o))}</td><td data-name="Horímetro">{o.hor_inicial === null ? none : `${num(o.hor_inicial, 1)} a ${num(o.hor_final!, 1)}`}</td><td data-name="Diesel">{fuel(o) ? `${num(fuel(o)!, 1)} L` : none}</td>
            <td data-name="Produtos">{o.ordens_produtos.length ? o.ordens_produtos.map((p) => <span key={p.item} className="line">{p.nome}: {num(p.quantidade)} {p.unidade}</span>) : none}</td>
            <td data-name="Observação">{o.observacao || work?.recado ? <>{o.observacao}{work?.recado && <span className="line">Recado: {work.recado}</span>}</> : none}</td>
            {costs && <td data-name="Custo">{o.ordens_custos ? money(cost(o)) : none}{o.ordens_custos && (o.ordens_custos.mao_obra === null || o.ordens_custos.diesel === null) && <small>falta valor</small>}</td>}
            <td className="do">
              {wait && <span className="state none">{acts.decide ? `${firsts([o.exclusao!.nome])} pediu para apagar: ${o.exclusao!.motivo}` : 'Esperando o administrador autorizar'}</span>}
              {o.exclusao?.recusou && <span className="state none">Exclusão recusada por {firsts([o.exclusao.recusou])}</span>}
              {work && !work.bracal && work.status !== 'programado' && <button type="button" disabled={acts.busy} onClick={() => acts.see(work)}>Ver no mapa</button>}
              {acts.decide && wait && <><button type="button" className="danger" disabled={acts.busy} onClick={() => acts.decide!(o, true)}>Autorizar</button><button type="button" disabled={acts.busy} onClick={() => acts.decide!(o, false)}>Recusar</button></>}
              {acts.ask && (wait ? <button type="button" disabled={acts.busy} onClick={() => acts.drop!(o)}>Desistir</button> : <button type="button" className="danger" disabled={acts.busy} onClick={() => acts.ask!(o)}>Apagar</button>)}
            </td>
          </tr>
        </Fragment>); })}</tbody>
    </table></div>
  );
}
