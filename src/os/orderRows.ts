import { motiveName, type Occurrence } from '../ocorrencia/store';
import { covers, pct, type Service } from '../servico/store';
import { br, num } from '../solo/store';
import { batchRows, type Batch } from './batch';
import { beforeOf, hours, jobName, LEVELS, money, span, stateOf, sumCosts, teamOf, type Order } from './store';

const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''), low = (t?: string | null) => (t ? t[0].toLowerCase() + t.slice(1) : '');
export type OrderPart = { title: string; rows: [string, string][] };
/** Quem estava com a ordem antes, até quando e quanto fez. Uma linha por transferência. */
export const beforeText = (o: Order) => (o.transferencias ?? []).filter((t) => beforeOf(o).includes(t.de)).map((t) => `${t.de}, até ${when(t.em)}${t.feito ? `, com ${pct(t.feito)} feito` : ''}. Passou para ${t.para}${t.motivo ? `. Motivo: ${low(t.motivo)}` : ''}${t.por ? `. Transferida por ${t.por}` : ''}.`);
export const troubleText = (x: Occurrence) => [`${when(x.inicio_em)}, com ${x.pessoa_nome}${x.maquina_nome ? `, ${x.maquina_nome}` : ''}.`, x.texto && `${x.texto}.`, ...x.notas.map((n) => `${n.por}: ${n.texto}.`), x.fim_em ? `Encerrada em ${when(x.fim_em)}${x.fim_por ? ` por ${x.fim_por}` : ''}.` : 'Ainda aberta.'].filter(Boolean).join(' ').replace(/\s*\.(\s*\.)+/g, '.').replace(/\s+\./g, '.');
/** O EPI e o aviso que não impediu o envio. */
export const defenseRows = (o: Order, s?: Service): [string, string][] => [
  ...(s?.epi ?? []).map((e): [string, string] => (e.falta ? ['Faltou EPI', `${e.por}, ${when(e.em)}: ${e.falta}`] : ['EPI confirmado', `${e.por}, ${when(e.em)}`])),
  ...(o.ciente ? [['Enviada com aviso', `${o.ciente.avisos.join('\n')}\nMotivo: ${o.ciente.motivo}. Por ${o.ciente.por}, ${when(o.ciente.em)}`] as [string, string]] : []),
];
/** A ordem inteira em palavras, para a folha impressa: o que fazer, quem, como andou, o que aconteceu e o que mudou. */
export function orderParts(o: Order, place: string, s: Service | undefined, troubles: Occurrence[], costs: boolean, /** Os lotes que ela usou. */ lots: Batch[] = []): OrderPart[] {
  const job = jobName(o), note = o.observacao?.trim(), recado = s?.recado ?? (o.missao as { recado?: string } | null)?.recado, state = stateOf(o, s), fuel = o.diesel_gasto ?? o.abastecido, c = costs && o.ordens_custos, before = beforeText(o);
  const part = (title: string, rows: [string, string | false | null | undefined][]): OrderPart => ({ title, rows: rows.filter((r): r is [string, string] => !!r[1]) });
  return [
    part('O que fazer', [['Serviço', job], ['Onde', place], ['Data', `${br(o.data)}${o.data_final && o.data_final !== o.data ? ` até ${br(o.data_final)}` : ''}`], ['Prioridade', LEVELS.find((l) => l.id === o.prioridade)?.name], ['Área', o.area != null && `${num(Number(o.area), 1)} ha`], ['Recado para o operador', recado], ['Observação', note !== job && note], ['Produtos', o.ordens_produtos.map((p) => `${p.nome}: ${num(Number(p.quantidade), 3)} ${p.unidade}`).join('\n')]]),
    part('Defensivo aplicado', [...batchRows(o.ordens_produtos, lots), ...defenseRows(o, s)]),
    part('Quem e com o quê', [[teamOf(o).length > 1 ? 'Equipe' : 'Funcionário', teamOf(o).join(', ')], [before.length > 1 ? 'Operadores anteriores' : 'Operador anterior', before.join('\n')], ['Máquina', o.bracal ? 'Braçal, sem máquina' : o.maquina_nome], ['Implemento', !o.bracal && o.implemento_nome], ['Largura de trabalho', !!s && !s.bracal && Number(s.largura) > 0 && `${num(Number(s.largura), 1)} metros`], ['Horímetro', o.hor_inicial !== null && (o.aberta ? num(Number(o.hor_inicial), 1) : `${num(Number(o.hor_inicial), 1)} a ${num(Number(o.hor_final ?? o.hor_inicial), 1)}`)]]),
    part('Andamento', [['Situação', [state.text, state.note].filter(Boolean).join(', ')], ['Começou', when(s?.inicio_em)], ['Feito', !!s && !s.bracal && !!s.inicio_em && covers(s) && (s.feito || o.aberta ? pct(s.feito) : 'Sem pintura gravada')], ['Terminou', !!(s?.terminou_em ?? o.terminou_em) && `${when(s?.terminou_em ?? o.terminou_em)}${s?.terminou_por ? `, disse ${s.terminou_por}` : ''}`], ['Horas', hours(o) > 0 && span(hours(o))], ['Diesel', !!fuel && `${num(Number(fuel), 1)} L`]]),
    part(troubles.length > 1 ? 'Ocorrências' : 'Ocorrência', troubles.map((x) => [`${motiveName(x.motivo)}${x.gravidade === 'seria' ? ', séria' : ''}`, troubleText(x)])),
    part('Custo', c ? [['Mão de obra', c.mao_obra != null && money(Number(c.mao_obra))], ['Diesel', c.diesel != null && money(Number(c.diesel))], ['Produtos', money(Number(c.produtos ?? 0))], [o.aberta ? 'Total até agora' : 'Total', money(sumCosts([o]).total)]] : []),
    part('Histórico da ordem', [['Aberta por', o.por_nome], ['Enviada ao celular', when(o.enviada_em)], ['Mudou de dia', (o.mudancas ?? []).map((m) => `De ${br(m.de)} para ${br(m.para)}${m.motivo ? `, ${low(m.motivo)}` : ''}${m.por ? `, por ${m.por}` : ''}`).join('\n')], ['Ficou para depois', (s?.paradas ?? []).filter((x) => x.motivo).map((x) => `${when(x.em)}, ${low(x.motivo)}`).join('\n')], ['Finalizada', !o.aberta && [when(o.conferida_em), o.conferida_por && `por ${o.conferida_por}`].filter(Boolean).join(', ')]]),
  ].filter((p) => p.rows.length);
}
