import { motiveName, type Occurrence } from '../ocorrencia/store';
import { pct } from '../servico/store';
import { beforeOf, type Order } from './store';

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
/** Quem estava com a ordem antes da transferência, e até onde fez. */
export function Before({ order: o }: { order: Order }) {
  const list = (o.transferencias ?? []).filter((t) => beforeOf(o).includes(t.de));
  return <ul className="os-past">{list.map((t) => <li key={t.em}><b>{t.de}</b>, até {when(t.em)}{t.feito ? `, com ${pct(t.feito)} feito` : ''}. Passou para {t.para}{t.motivo && `. Motivo: ${t.motivo.toLowerCase()}`}{t.por && `. Transferida por ${t.por}`}.</li>)}</ul>;
}
/** O que aconteceu durante o serviço: fica junto da ordem, também depois de fechada. */
export const Troubles = ({ list }: { list: Occurrence[] }) => <ul className="os-past">{list.map((x) => <li key={x.id}><b>{motiveName(x.motivo)}{x.gravidade === 'seria' && ', séria'}</b>, {when(x.inicio_em)}, com {x.pessoa_nome}{x.maquina_nome && `, ${x.maquina_nome}`}.{x.texto && ` ${x.texto}.`}{x.notas.map((n, i) => <span key={i}> {n.por}: {n.texto}.</span>)} {x.fim_em ? `Encerrada em ${when(x.fim_em)}${x.fim_por ? ` por ${x.fim_por}` : ''}.` : 'Ainda aberta.'}</li>)}</ul>;
