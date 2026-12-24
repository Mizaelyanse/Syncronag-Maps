import { cloud } from '../cloud';
import type { SoilRow } from '../solo/store';
import type { Effective } from '../planting';
import { STATUS, type Data, type Field, type Planting } from '../types';

export const SCENES = [['mapa', 'Mapa da fazenda'], ['talhoes', 'Passeio pelos talhões'], ['safra', 'Andamento da safra'], ['solo', 'Análise de solo'], ['novidades', 'Novidades na faixa de baixo, com o nome de quem fez']] as const;
export type SceneId = (typeof SCENES)[number][0];
export type Settings = { fazenda: string; safra: string; cenas: SceneId[]; fundo: 'satelite' | 'branco'; tempo: number };
export type News = { id: number; em: string; quem: string; tipo: string; alvo: string };
export type Screen = { versao: string; empresa: string; ajustes: Partial<Settings>; itens: { k: string; d: any }[]; solo: SoilRow[]; novidades: News[] };
export type Reply = { estado: 'espera' | 'fim' | 'parada' | 'igual' } | ({ estado: 'ok' } & Screen);

/** O que a TV guarda no navegador dela. Quem tem o segredo só lê o que o administrador escolheu mostrar. */
export const TV_KEY = 'syncronag-maps:tv';
export type Key = { segredo: string; codigo: string };

const FAIL: Record<string, string> = {
  TV_CODIGO: 'Código não encontrado. Confira as letras na TV: ele troca a cada 30 minutos.', TV_LIMITE: 'A empresa já tem 5 TVs. Desligue uma antes.', TV_ACESSO: 'Só o administrador, com o plugin ativo, pode fazer isto.', TV_ESPERE: 'Muitos pedidos agora. Espere um pouco.',
};
export async function call<T>(name: string, body: object): Promise<T> {
  const { data, error } = await cloud!.rpc(name, body);
  if (error) throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui conectar. Verifique a internet e tente de novo.');
  return data as T;
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const VERB: Record<string, string> = { criou: 'criou', alterou: 'alterou', excluiu: 'excluiu' };
export function newsText(n: News, now = new Date()) {
  const at = new Date(n.em), today = day(at) === day(now);
  return `${n.quem} ${VERB[n.tipo] ?? n.tipo} ${n.alvo}, ${today ? `às ${at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : `em ${at.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`}`;
}

/** Plantios e colheitas marcados para os próximos 30 dias, os mais perto primeiro. */
export function upcoming(fields: Field[], plantingOf: (f: Field) => Planting, now = new Date()): string[] {
  const from = day(now), to = day(new Date(now.getTime() + 30 * 864e5)), out: [string, string][] = [];
  for (const f of fields) {
    const p = plantingOf(f), br = (d: string) => d.split('-').slice(1).reverse().join('/');
    if (p.harvest && p.harvest >= from && p.harvest <= to && p.status !== 'Colhido') out.push([p.harvest, `Colheita do talhão ${f.number} prevista para ${br(p.harvest)}`]);
    if (p.planted && p.planted >= from && p.planted <= to && (!p.status || p.status === 'Planejado')) out.push([p.planted, `Plantio do talhão ${f.number} previsto para ${br(p.planted)}`]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0])).map(([, t]) => t);
}

/** Quanto da área com cultura já foi plantado e colhido. */
export function progress(fields: Field[], plantingOf: (f: Field) => Effective, area: (f: Field) => number) {
  const own = fields.filter((f) => plantingOf(f).cropId), stage = (f: Field) => { const p = plantingOf(f); return !p.status && p.herdada ? 1 : STATUS.indexOf(p.status ?? ''); }; // a perene já está na terra
  const sum = (list: Field[]) => list.reduce((s, f) => s + area(f), 0), total = sum(own);
  return { total, planted: sum(own.filter((f) => stage(f) >= 1)), ready: sum(own.filter((f) => stage(f) === 3)), harvested: sum(own.filter((f) => stage(f) === 4)), unknown: sum(own.filter((f) => stage(f) < 0)) };
}
export const defaults = (d: Data): Settings => ({ fazenda: d.farmId, safra: d.seasonId, cenas: SCENES.map(([id]) => id), fundo: 'satelite', tempo: 20 });
