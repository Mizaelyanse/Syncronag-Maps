import type { ReactNode } from 'react';
import { Modal } from '../Access';
import { LevelTag } from '../os/Level';
import { beforeOf, teamOf, type Order } from '../os/store';
import { br, num } from '../solo/store';
import { covers, titleOf, type Service } from './store';

/** A ordem como o operador precisa ver: tudo que o Escritório preencheu para o trabalho. Preço e custo não entram. */
export function TaskOrder({ s, order: o, where, crop, onReport, onClose }: { s: Service; /** Vazio quando o serviço foi programado sem ordem, ou ela ainda não chegou. */ order?: Order; where: string; crop?: string; /** Já tem pintura: o relatório do próprio serviço. */ onReport?: () => void; onClose: () => void }) {
  const team = o ? teamOf(o) : (s.equipe ?? []).map((e) => e.nome), note = o?.observacao.trim(), used = o?.ordens_produtos ?? [], week = new Date(`${s.dia}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long' });
  const rows: [string, ReactNode][] = [
    ['Tarefa', titleOf(s)], ['Onde', where], ['Dia', <i key="d" className="when">{br(s.dia)}, {week}</i>], ['Prioridade', s.prioridade && <LevelTag n={s.prioridade} name />], [team.length > 1 ? 'Equipe' : 'Quem faz', team.join(', ')], ['Antes estava com', o && beforeOf(o).join(', ')],
    ...(s.bracal ? [] : [['Trator ou máquina', o && (o.maquina_nome || 'Não informado')], ['Implemento', o?.implemento_nome], ['Horímetro no início', o?.hor_inicial != null && num(Number(o.hor_inicial), 1)], ['Largura de trabalho', `${num(Number(s.largura), 1)} metros`]] as [string, ReactNode][]),
    ['Área', o?.area != null && covers(s) && `${num(Number(o.area), 1)} ha`], ['Cultura', crop],
    ['Produtos', used.length > 0 && <ul>{used.map((p) => <li key={p.item}>{p.nome}: <b>{num(Number(p.quantidade), 3)} {p.unidade}</b></li>)}</ul>],
    // em "Outro serviço" a observação já é o nome da tarefa
    ['Observação', note && note !== titleOf(s) && note], ['Recado do Escritório', s.recado], ['Devolvido pelo Escritório', s.feito < 100 && s.devolvido], ['Programada por', o?.por_nome],
  ];
  return (
    <Modal title={o ? `OS ${o.numero}` : 'Detalhes da tarefa'} onClose={onClose}>
      <dl className="task-os">{rows.map(([k, v]) => (v ? <div key={k}><dt>{k}</dt><dd>{v}</dd></div> : null))}</dl>
      <div className="row">{onReport && <button onClick={onReport}>Ver o relatório</button>}<button className="primary" onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
