import type { Occurrence } from '../ocorrencia/store';
import { useState, useSyncExternalStore } from 'react';
import { More } from '../More';
import { COMPACT } from '../native';
import { plain } from '../find';
import { br, num } from '../solo/store';
import type { Service } from '../servico/store';
import { LevelTag } from './Level';
import { jobName, money, stateOf, sumCosts, teamOf, beforeOf, type Order } from './store';

type Key = 'numero' | 'prioridade' | 'talhao' | 'tipo' | 'pessoa' | 'maquina' | 'data' | 'horimetro' | 'situacao';
const COLUMNS: { key: Key; name: string }[] = [{ key: 'prioridade', name: 'Prioridade' }, { key: 'tipo', name: 'Serviço' }, { key: 'talhao', name: 'Talhão' }, { key: 'pessoa', name: 'Funcionário' }, { key: 'maquina', name: 'Máquina' }, { key: 'horimetro', name: 'Horímetro' }, { key: 'data', name: 'Início' }, { key: 'situacao', name: 'Situação' }, { key: 'numero', name: 'OS' }];
export const useCompact = () => useSyncExternalStore((on) => { const q = matchMedia(COMPACT); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, () => matchMedia(COMPACT).matches);
export type Acts = { busy: boolean; close?: (o: Order) => void; /** Mudar a ordem de dia, inteira. */ pass?: (o: Order) => void; edit: (o: Order) => void; /** Passar para outro operador, com a pintura. */ hand?: (o: Order) => void; remove: (o: Order) => void; /** Só quando a missão não está no celular de ninguém. */ send?: (o: Order) => void };

/** As ordens em aberto em linhas e colunas: buscar, ordenar pelo título da coluna e fechar na própria linha. */
export function OrderTable({ daily = false, list, workOf, nameOf, fresh, acts }: { /** Na Lista: sem data nem horímetro. */ daily?: boolean; list: Order[]; workOf: (o: Order) => Service | undefined; nameOf: (o: Order) => string; /** Número da que acabou de ser enviada. */ fresh?: string; /** Vazio: só consulta. */ acts?: Acts }) {
  const [find, setFind] = useState(''), [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: 'data', down: false });
  const rows = list.map((o) => { const state = stateOf(o, workOf(o)); return { o, state, cells: { numero: o.numero, prioridade: o.prioridade ? String(o.prioridade) : '', talhao: nameOf(o), tipo: jobName(o), pessoa: `${teamOf(o).join(', ')}${beforeOf(o).length ? ` (antes ${beforeOf(o).join(', ')})` : ''}`, maquina: o.bracal ? 'Braçal' : [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '), data: br(o.data), horimetro: o.hor_inicial === null ? '' : num(o.hor_inicial, 1), situacao: `${state.text} ${state.note}` } as Record<Key, string> }; });
  const cols = daily ? COLUMNS.filter((c) => c.key !== 'horimetro' && c.key !== 'data').map((c) => (c.key === 'talhao' ? { ...c, name: 'Onde' } : c)) : COLUMNS;
  const small = useCompact(), words = plain(find).split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => { const all = plain([...Object.values(r.cells), r.o.observacao].join(' ')); return words.every((w) => all.includes(w)); }).sort((a, b) => {
    const by = sort.key === 'data' ? a.o.data.localeCompare(b.o.data) : sort.key === 'horimetro' ? (a.o.hor_inicial ?? -1) - (b.o.hor_inicial ?? -1) : sort.key === 'prioridade' ? (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) : a.cells[sort.key].localeCompare(b.cells[sort.key], 'pt-BR', { numeric: true });
    const up = +(b.state.tone === 'conferir') - +(a.state.tone === 'conferir'); // os que esperam conferência vêm primeiro
    return up || (sort.down ? -by : by) || (a.o.prioridade ?? 9) - (b.o.prioridade ?? 9) || a.o.numero.localeCompare(b.o.numero);
  });
  const unsent = (r: (typeof rows)[number]) => !workOf(r.o) && !!acts?.send;
  const buttons = (r: (typeof rows)[number], wide = false) => { if (!acts) return null; const send = unsent(r) && { label: 'Enviar ao celular', run: () => acts.send!(r.o) }, rest = [acts.pass && !r.o.por_dia && { label: 'Passar de data', run: () => acts.pass!(r.o) }, { label: 'Corrigir', run: () => acts.edit(r.o) }, acts.hand && { label: 'Transferir', run: () => acts.hand!(r.o) }, { label: 'Excluir', danger: true, run: () => acts.remove(r.o) }]; /* com quatro a linha não cabe na tela do notebook, e Excluir sumia */ const fold = wide && rest.filter(Boolean).length > (send ? 2 : 3); return <>{acts.close && <button type="button" className="close-os" disabled={acts.busy} onClick={() => acts.close!(r.o)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l5 5L19.500 7" /></svg>Finalizar</button>}<More of={`OS ${r.o.numero}`} disabled={acts.busy} items={fold ? [send, !send && { label: 'Transferir', run: () => acts.hand!(r.o) }] : [send, ...rest]} />{fold && <More label="Mais" of={`mais da OS ${r.o.numero}`} disabled={acts.busy} items={rest.filter((x) => send || !x || x.label !== 'Transferir')} />}</>; };
  const state = (r: (typeof rows)[number]) => <><span className={`state ${r.state.tone}`}>{r.state.text}</span>{r.state.note && <small>{r.state.note}</small>}{r.o.ordens_custos && <small>{money(sumCosts([r.o]).total)} até agora</small>}</>;
  return <>
    {list.length > 1 && <label className="os-find">Buscar<input id="os-find" type="search" value={find} maxLength={60} placeholder="Talhão, funcionário, serviço, número da OS" onChange={(e) => setFind(e.target.value)} /></label>}
    {!shown.length ? <p className="empty">Nenhuma ordem encontrada.</p> : small ? (
      <ul className="os-rows">{shown.map((r) => { const { o, cells } = r; return <li key={o.id} className={o.numero === fresh ? 'fresh' : undefined}>
        <b>{jobName(o)}</b><div className="top">{o.prioridade ? <LevelTag n={o.prioridade} /> : null}</div>
        <div><span>{o.local ? cells.talhao : `Talhão ${cells.talhao}`}{!daily && `, ${cells.data.slice(0, 5)}`}</span><span>{[cells.pessoa, cells.maquina, cells.horimetro && `horímetro ${cells.horimetro}`].filter(Boolean).join(', ')}</span>{o.observacao && jobName(o) === o.tipo && <span>{o.observacao}</span>}<span>OS {o.numero}</span>{state(r)}</div><div className="acts">{buttons(r)}</div></li>; })}</ul>
    ) : (
      <div className="os-sheet"><table>
        <thead><tr>{cols.map((c) => <th key={c.key} scope="col" className={c.key === 'horimetro' ? 'r' : undefined} aria-sort={sort.key === c.key ? (sort.down ? 'descending' : 'ascending') : undefined}><button type="button" onClick={() => setSort({ key: c.key, down: sort.key === c.key && !sort.down })}>{c.name}</button></th>)}{acts && <th scope="col" aria-label="Ações" />}</tr></thead>
        <tbody>{shown.map((r) => { const { o, cells } = r; return (
          <tr key={o.id} className={o.numero === fresh ? 'fresh' : undefined}>
            {cols.map((c) => <td key={c.key} data-name={c.name} className={c.key === 'horimetro' ? 'r' : c.key === 'maquina' || c.key === 'numero' ? 's' : undefined}>{c.key === 'prioridade' ? o.prioridade && <LevelTag n={o.prioridade} /> : c.key === 'situacao' ? state(r) : c.key === 'tipo' ? <><b>{jobName(o)}</b>{o.observacao && jobName(o) === o.tipo && <small title={o.observacao}>{o.observacao}</small>}</> : cells[c.key]}</td>)}
            {acts && <td className="do">{buttons(r, true)}</td>}
          </tr>); })}</tbody>
      </table></div>)}
  </>;
}

/** O que o dono da tela pode fazer com uma ordem fechada. */
export type PastActs = { busy: boolean; /** Abre a ordem, com o mapa do que foi feito. */ open: (o: Order) => void; /** Escritório: pedir para apagar, ou desistir. */ ask?: (o: Order) => void; drop?: (o: Order) => void; /** Chefia: responder ao pedido. */ decide?: (o: Order, yes: boolean) => void; see: (s: Service) => void; /** O relatório em duas folhas. */ report?: (s: Service) => void; /** Imprime a ordem inteira. */ print?: (o: Order, w?: Service) => void; troublesOf?: (o: Order) => Occurrence[] };
