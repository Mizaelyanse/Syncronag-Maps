import type { Order } from '../os/store';
import { handsOn } from './hands';
import type { Service } from './store';

/** A situação de um serviço: as mesmas cinco palavras no celular, no computador e na TV. A mesma conta está em supabase/062, servico_situacao. */
export type Situation = 'esperando' | 'andando' | 'parado' | 'conferir' | 'feito';
export const SITUATION: Record<Situation, { name: string; color: string }> = {
  esperando: { name: 'Esperando iniciar', color: '#8b8178' }, andando: { name: 'Em andamento', color: '#2f8fe0' }, parado: { name: 'Parado', color: '#f08a1a' }, conferir: { name: 'Aguardando conferência', color: '#9a6bd0' }, feito: { name: 'Finalizado', color: '#3fa634' },
};
type Work = Pick<Service, 'status' | 'feito' | 'bracal' | 'fazendo' | 'terminou_em' | 'comecou_em'>;
export function situationOf(s: Work | undefined, o?: Pick<Order, 'aberta'>): Situation {
  if ((o && !o.aberta) || s?.status === 'feito') return 'feito';
  if (!s) return 'esperando';
  if (s.terminou_em || (s.bracal && s.feito >= 100)) return 'conferir';
  if (s.status === 'andando') return 'andando';
  // parado não é terminado: só vai para a conferência quando a pessoa diz que terminou
  return s.status === 'parado' || s.comecou_em ? 'parado' : 'esperando';
}
/** Por que um serviço ficou para depois. */
export const REASONS = ['Chuva', 'Quebrou', 'Faltou produto', 'Faltou tempo', 'Outro serviço na frente'];

const dayOf = (iso: string) => new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(0, 10);
/** Ficou aberto de um dia para o outro, e a pessoa não disse se terminou. */
export function unanswered(s: Service, me: string, today: string): boolean {
  if (s.bracal) { const mine = handsOn(s).find((x) => x.id === me) as { em?: string } | undefined; return !!mine && dayOf(mine.em ?? s.mudou_em) < today; }
  if (!s.inicio_em || situationOf(s) === 'conferir' || !['parado', 'andando'].includes(s.status) || dayOf(s.mudou_em) >= today || s.devolvido) return false;
  const last = s.paradas?.at(-1)?.em;
  return !last || Date.parse(last) < Date.parse(s.mudou_em) - 6e5;
}
