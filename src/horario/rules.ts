import type { Service } from '../servico/store';
import { situationOf } from '../servico/situation';

/** Horário de uma propriedade. Só no Cronograma; sem ele, nenhum aviso aparece. */
export type Hours = { fazenda: string; /** 0 é domingo. */ dias: number[]; inicio: string; almoco: string | null; volta: string | null; saida: string; tolerancia: number; mudancas: boolean };
export const minutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const short = (t: string | null) => (t ?? '').slice(0, 5);
/** Hora e dia da fazenda, em qualquer fuso do aparelho. */
export const farmNow = (d = new Date()) => { const x = new Date(d.getTime() - 3 * 36e5); return { day: x.toISOString().slice(0, 10), dow: x.getUTCDay(), min: x.getUTCHours() * 60 + x.getUTCMinutes() }; };
export const at = (day: string, t: string) => new Date(`${day}T${short(t)}:00-03:00`);
/** Começar agora é fora do horário? Avisa, e nunca impede. */
export function outside(h: Hours | undefined, d = new Date()): boolean {
  if (!h) return false;
  const n = farmNow(d);
  return !h.dias.includes(n.dow) || n.min < minutes(h.inicio) || n.min >= minutes(h.saida) || (!!h.almoco && !!h.volta && n.min >= minutes(h.almoco) && n.min < minutes(h.volta));
}
/** Passou do início e da tolerância, há serviço para hoje, e ninguém iniciou. No almoço e depois da saída, não pergunta. */
export function notStarted(h: Hours | undefined, mine: Service[], d = new Date()): boolean {
  if (!h) return false;
  const n = farmNow(d);
  return h.dias.includes(n.dow) && n.min >= minutes(h.inicio) + h.tolerancia && !outside(h, d) && mine.some((s) => s.dia <= n.day && situationOf(s) === 'esperando') && !mine.some((s) => s.status === 'andando' || (!!s.mudou_em && farmNow(new Date(s.mudou_em)).day === n.day && situationOf(s) !== 'esperando'));
}
/** O trator ainda anda na hora da saída: pergunta, e não fecha. */
export const pastEnd = (h: Hours | undefined, d = new Date()) => { if (!h) return false; const n = farmNow(d); return h.dias.includes(n.dow) && n.min >= minutes(h.saida); };
export type Reminder = { id: string; em: number; titulo: string; texto: string };
/** O que o próprio celular vai tocar, mesmo sem internet: os próximos dias de trabalho com serviço marcado. Nunca à noite nem na folga. */
export function reminders(hoursOf: (campo: string) => Hours | undefined, mine: Service[], old: Service | undefined, d = new Date(), answered: string[] = []): Reminder[] {
  const out: Reminder[] = [], today = farmNow(d).day;
  for (let k = 0; k < 7; k++) {
    const day = new Date(Date.parse(`${today}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10), dow = new Date(`${day}T12:00:00Z`).getUTCDay();
    const s = mine.find((x) => situationOf(x) === 'esperando' && (x.dia === day || (k === 0 && x.dia < day))), h = s && hoursOf(s.campo);
    if (h && h.dias.includes(dow) && !answered.includes(day) && !(k === 0 && mine.some((x) => x.status === 'andando'))) out.push({ id: `inicio:${day}`, em: at(day, h.inicio).getTime() + h.tolerancia * 6e4, titulo: 'Você ainda não iniciou', texto: 'Aconteceu alguma coisa? Toque para responder.' });
  }
  const h = old && hoursOf(old.campo);
  if (h) for (let k = 0; k < 7; k++) { const day = new Date(Date.parse(`${today}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10), t = at(day, h.inicio).getTime() - 30 * 6e4; if (h.dias.includes(new Date(`${day}T12:00:00Z`).getUTCDay()) && t > d.getTime()) { out.push({ id: `ontem:${day}`, em: t, titulo: 'Você terminou ontem?', texto: 'Toque para dizer se terminou e a que horas parou.' }); break; } }
  return out.filter((x) => x.em > d.getTime()).sort((a, b) => a.em - b.em).slice(0, 8);
}
