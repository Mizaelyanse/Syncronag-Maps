import { plantingAt } from './planting';
import { plantingKey, type Data, type Field, type Planting } from './types';

type Seasons = Pick<Data, 'plantings' | 'seasons'>;

/** O talhão faz parte desta safra? Vale a última marca feita nela ou antes dela; sem marca, faz. */
export function isHere(d: Seasons, fieldId: string, seasonId: string): boolean {
  for (let i = d.seasons.findIndex((s) => s.id === seasonId); i >= 0; i--) {
    const { fora } = d.plantings[plantingKey(fieldId, d.seasons[i].id)] ?? {};
    if (fora !== undefined) return !fora;
  }
  return true;
}
/** Safra de uma análise ou de uma ordem de serviço. Sem marca, ou de safra que não existe mais, é da primeira: nada fica escondido. */
export const seasonOf = (d: Pick<Data, 'seasons'>, x: { safra?: string | null }) => (d.seasons.some((s) => s.id === x.safra) ? x.safra! : d.seasons[0].id);
const mark = (d: Data, fieldId: string, seasonId: string, here: boolean): Data => {
  const key = plantingKey(fieldId, seasonId);
  return { ...d, plantings: { ...d.plantings, [key]: { ...d.plantings[key], fora: !here } } };
};

/** Ativa ou desativa o talhão só nesta safra: as que já existem ficam como estão, e as criadas depois seguem a última. */
export function setPresent(d: Data, fieldId: string, seasonId: string, here: boolean): Data {
  const next = d.seasons[d.seasons.findIndex((s) => s.id === seasonId) + 1], was = next && isHere(d, fieldId, next.id);
  const out = mark(d, fieldId, seasonId, here);
  return next && isHere(out, fieldId, next.id) !== was ? mark(out, fieldId, next.id, was) : out;
}

/** Talhão novo começa na safra aberta: não aparece nas que passaram. */
export function startHere(d: Data, ids: string[], seasonId: string): Data {
  if (d.seasons.findIndex((s) => s.id === seasonId) < 1) return d;
  return ids.reduce((x, id) => mark(mark(x, id, d.seasons[0].id, false), id, seasonId, true), d);
}

/** Troca um talhão pelas suas partes, desta safra em diante. As anteriores ficam com o talhão inteiro. */
export function splitHere(d: Data, base: Field, made: Field[]): Data {
  const at = d.seasons.findIndex((s) => s.id === d.seasonId), keep = d.seasons.slice(0, at).some((s) => isHere(d, base.id, s.id));
  const plantings: Record<string, Planting> = { ...d.plantings }, own = d.rows?.find((r) => r.id === base.id);
  // as linhas de plantio seguem com as partes: cada uma mostra só o que cai dentro dela
  if (own) d = { ...d, rows: [...d.rows!, ...made.map((f) => ({ ...own, id: f.id }))] };
  d.seasons.slice(at).forEach((s, i) => {
    const key = plantingKey(base.id, s.id), own = d.plantings[key];
    // na primeira, a perene que vinha da safra anterior precisa ir junto
    const { herdada: _, ...p } = i ? { ...own } as Planting & { herdada?: string } : plantingAt(d, base.id, s.id);
    if (own || Object.values(p).some(Boolean)) for (const f of made) plantings[plantingKey(f.id, s.id)] = { ...p };
    delete plantings[key];
  });
  if (!keep) for (const s of d.seasons) delete plantings[plantingKey(base.id, s.id)];
  const out = startHere({ ...d, plantings, fields: [...d.fields.filter((f) => keep || f.id !== base.id), ...made] }, made.map((f) => f.id), d.seasonId);
  return keep ? mark(out, base.id, d.seasonId, false) : out;
}

/** Tira uma safra sem mudar quem está nas outras. */
export function withoutSeason(d: Data, id: string): Data {
  const next = d.seasons[d.seasons.findIndex((s) => s.id === id) + 1], seasons = d.seasons.filter((s) => s.id !== id);
  const out: Data = { ...d, seasons, seasonId: d.seasonId === id ? seasons[0].id : d.seasonId, plantings: Object.fromEntries(Object.entries(d.plantings).filter(([k]) => k.split('|')[1] !== id)) };
  return next ? d.fields.reduce((x, f) => { const was = isHere(d, f.id, next.id); return isHere(x, f.id, next.id) === was ? x : mark(x, f.id, next.id, was); }, out) : out;
}
