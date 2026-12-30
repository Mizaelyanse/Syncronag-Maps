import type { Data, Farm, Field, Planting } from './types';
import { plantingKey } from './types';

/** Está no mapa? O arquivado continua guardado, com tudo o que foi feito nele, mas não aparece para trabalhar. */
export const alive = (f: Field) => !f.arquivado;
export const farmAlive = (f: Farm) => !f.arquivada;
/** O que já foi feito em um talhão. Com qualquer coisa aqui, ele não pode ser apagado, só arquivado. */
export type Past = { orders: number; works: number; soil: number; planted: number };
export const hasPast = (p: Past) => p.orders + p.works + p.soil + p.planted > 0;
/** Plantio de verdade tem data, colheita ou anotação. Só a cor da cultura não prende o desenho. */
export const isPlanted = (p?: Planting) => !!p && !!(p.planted || p.harvest || p.yield || p.notes || p.variety);
export const plantedIn = (d: Pick<Data, 'plantings'>, id: string) => Object.entries(d.plantings).filter(([k, p]) => k.startsWith(`${id}|`) && isPlanted(p)).length;

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const setArchived = (d: Data, id: string, yes: boolean): Data => ({ ...d, fields: d.fields.map((f) => { if (f.id !== id) return f; const { arquivado: _, ...rest } = f; return yes ? { ...rest, arquivado: today() } : rest; }) });
export const setFarmArchived = (d: Data, id: string, yes: boolean): Data => ({ ...d, farms: d.farms.map((f) => { if (f.id !== id) return f; const { arquivada: _, ...rest } = f; return yes ? { ...rest, arquivada: today() } : rest; }) });

/** Mesmo número, escrito de qualquer jeito: "ca 20", "Talhão CA20" e "CA20". */
export const sameNumber = (a: string, b: string) => { const n = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\s*(talhao|quadra|gleba|lote)\s+(?=\S)/, '').replace(/[\s._-]+/g, '').replace(/^0+(?=\d)/, ''); return !!n(a) && n(a) === n(b); };
/** O talhão arquivado da mesma fazenda com este número. */
export const oldOne = (d: Data, f: Field) => d.fields.find((x) => x.id !== f.id && x.farmId === f.farmId && !!x.arquivado && sameNumber(x.number, f.number));

/** É o mesmo talhão: o antigo volta, com o desenho e a cultura do novo, e o histórico continua. */
export function continueWith(d: Data, oldId: string, freshId: string): Data {
  const fresh = d.fields.find((f) => f.id === freshId)!, plantings = { ...d.plantings };
  for (const s of d.seasons) {
    const mine = plantings[plantingKey(freshId, s.id)], key = plantingKey(oldId, s.id);
    if (!mine) continue;
    const { fora: _, ...rest } = mine, filled = Object.fromEntries(Object.entries(rest).filter(([, v]) => v)), before = plantings[key] ?? {};
    // a marca de fora do novo é só porque ele nasceu nesta safra
    if (s.id === d.seasonId) plantings[key] = { ...before, ...filled, fora: false };
    delete plantings[plantingKey(freshId, s.id)];
  }
  return { ...d, plantings, fields: d.fields.filter((f) => f.id !== freshId).map((f) => { if (f.id !== oldId) return f; const { arquivado: _, ...rest } = f; return { ...rest, name: fresh.name || rest.name, geometry: fresh.geometry }; }) };
}

/** A fazenda do contrato: a primeira que a empresa teve. */
export const mainFarm = (d: Pick<Data, 'farms'>) => (d.farms.find((f) => f.id === 'principal') ?? d.farms.find((f) => f.tipo !== 'curral') ?? d.farms[0])?.id;
