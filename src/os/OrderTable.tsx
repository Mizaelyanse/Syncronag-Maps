import { useState } from 'react';
import { plain } from '../find';
import { br, num } from '../solo/store';
import { covers, pct, type Service } from '../servico/store';
import { money, sumCosts, type Order } from './store';

type Key = 'numero' | 'talhao' | 'tipo' | 'pessoa' | 'maquina' | 'data' | 'horimetro' | 'situacao';
const COLUMNS: { key: Key; name: string }[] = [{ key: 'numero', name: 'OS' }, { key: 'talhao', name: 'Talhão' }, { key: 'tipo', name: 'Serviço' }, { key: 'pessoa', name: 'Funcionário' }, { key: 'maquina', name: 'Máquina e implemento' }, { key: 'data', name: 'Início' }, { key: 'horimetro', name: 'Horímetro' }, { key: 'situacao', name: 'Situação' }];
/** Em que pé está a missão de uma ordem aberta. */
export function stateOf(o: Order, work: Service | undefined): { text: string; tone: 'wait' | 'now' | 'done' | 'none' } {
  if (!work) return { text: 'Sem missão no celular', tone: 'none' };
  const done = covers(work) ? ` ${work.feito ? pct(work.feito) : 'menos de 1%'}` : '';
  return work.status === 'programado' ? { text: 'Enviada, esperando iniciar', tone: 'wait' } : work.status === 'andando' ? { text: `Fazendo agora${done && `,${done}`}`, tone: 'now' } : { text: `Parou${done && ` em${done}`}, pode fechar`, tone: 'done' };
}
export type Acts = { busy: boolean; close?: (o: Order) => void; edit: (o: Order) => void; remove: (o: Order) => void; /** Só quando a missão não está no celular de ninguém. */ send?: (o: Order) => void };

/** As ordens em aberto em linhas e colunas: buscar, ordenar pelo título da coluna e fechar na própria linha. */
export function OrderTable({ list, workOf, nameOf, fresh, acts }: { list: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (campo: string) => string; /** Número da que acabou de ser enviada. */ fresh?: string; /** Vazio: só consulta. */ acts?: Acts }) {
  const [find, setFind] = useState(''), [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'data', down: false });
  const rows = list.map((o) => { const state = stateOf(o, workOf(o)); return { o, state, cells: { numero: o.numero, talhao: nameOf(o.campo), tipo: o.tipo, pessoa: o.funcionario_nome, maquina: [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '), data: br(o.data), horimetro: o.hor_inicial === null ? '' : num(o.hor_inicial, 1), situacao: state.text } as Record<Key, string> }; });
  const words = plain(find).split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => { const all = plain([...Object.values(r.cells), r.o.observacao].join(' ')); return words.every((w) => all.includes(w)); }).sort((a, b) => {
    const by = sort.key === 'data' ? a.o.data.localeCompare(b.o.data) : sort.key === 'horimetro' ? (a.o.hor_inicial ?? -1) - (b.o.hor_inicial ?? -1) : a.cells[sort.key].localeCompare(b.cells[sort.key], 'pt-BR', { numeric: true });
    return (sort.down ? -by : by) || a.o.numero.localeCompare(b.o.numero);
  });
  return <>
    {list.length > 1 && <label className="os-find">Buscar<input id="os-find" type="search" value={find} maxLength={60} placeholder="Talhão, funcionário, serviço, número da OS" onChange={(e) => setFind(e.target.value)} /></label>}
    {!shown.length ? <p className="empty">Nenhuma ordem encontrada.</p> : (
      <div className="os-sheet"><table>
        <thead><tr>{COLUMNS.map((c) => <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}><button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key && !sort.down })}>{c.name}</button></th>)}{acts && <th scope="col">Ações</th>}</tr></thead>
        <tbody>{shown.map(({ o, state, cells }) => (
          <tr key={o.id} className={o.numero === fresh ? 'fresh' : undefined}>
            {COLUMNS.map((c) => <td key={c.key} data-name={c.name}>{c.key === 'numero' ? <b>{o.numero}</b> : c.key === 'situacao' ? <><span className={`state ${state.tone}`}>{state.text}</span>{o.ordens_custos && <small>{money(sumCosts([o]).total)} até agora</small>}{state.tone === 'none' && acts?.send && <button type="button" disabled={acts.busy} onClick={() => acts.send!(o)}>Enviar</button>}</> : c.key === 'tipo' ? <>{o.tipo}{o.observacao && <small title={o.observacao}>{o.observacao}</small>}</> : cells[c.key] || <span className="solo-soft">Sem</span>}</td>)}
            {acts && <td className="do">{acts.close && <button type="button" className="primary" disabled={acts.busy} onClick={() => acts.close!(o)}>Fechar</button>}<button type="button" disabled={acts.busy} onClick={() => acts.edit(o)}>Corrigir</button><button type="button" className="danger" disabled={acts.busy} onClick={() => acts.remove(o)}>Excluir</button></td>}
          </tr>))}</tbody>
      </table></div>)}
  </>;
}
