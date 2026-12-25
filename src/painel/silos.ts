import { hectares } from '../geo';
import { plantingAt } from '../planting';
import type { Service } from '../servico/store';
import type { Crop, Data, Field } from '../types';

/** Uma entrada de colheita: o que saiu do talhão e quantos hectares ela representa. */
export type Load = { id: string; campo: string; safra: string; cultura: string; quantidade: number; unidade: string; area: number; data: string; ordem: string | null; por_nome: string; criado_em: string };

/** "sc/ha" vira "sc": o silo guarda o total. */
export const unitOf = (c?: Crop) => (c?.unit || 'sc/ha').split('/')[0].trim().slice(0, 12) || 'sc';

/** Quanto do talhão já foi colhido, em hectares: pela situação, pelas entradas ou pela pintura, o que for maior. */
export function reapedIn(data: Data, f: Field, loads: Load[], services: Pick<Service, 'campo' | 'safra' | 'tipo' | 'feito' | 'status'>[]): number {
  const ha = hectares(f.geometry), mine = (x: { campo: string; safra: string }) => x.campo === f.id && x.safra === data.seasonId;
  if (plantingAt(data, f.id, data.seasonId).status === 'Colhido') return ha;
  const entered = loads.filter(mine).reduce((s, l) => s + Number(l.area), 0), painted = Math.max(0, ...services.filter((s) => mine(s) && s.tipo === 'colheita').map((s) => (s.feito / 100) * ha));
  return Math.min(ha, Math.max(entered, painted));
}

export type Silo = { crop: Crop; planted: number; reaped: number; /** 0 a 1. */ level: number; amount: number; unit: string; /** Tem colheitadeira trabalhando agora. */ filling: boolean };
/** Um silo por cultura que existe nos talhões mostrados. Cheio quando toda a área dela foi colhida. */
export function silosOf(data: Data, fields: Field[], loads: Load[], services: Pick<Service, 'campo' | 'safra' | 'tipo' | 'feito' | 'status'>[]): Silo[] {
  const cropIn = new Map(fields.map((f) => [f.id, plantingAt(data, f.id, data.seasonId).cropId]));
  return data.crops.map((crop) => {
    const own = fields.filter((f) => cropIn.get(f.id) === crop.id), planted = own.reduce((s, f) => s + hectares(f.geometry), 0), reaped = own.reduce((s, f) => s + reapedIn(data, f, loads, services), 0), unit = unitOf(crop);
    const mine = loads.filter((l) => l.cultura === crop.id && l.safra === data.seasonId && cropIn.has(l.campo) && l.unidade === unit);
    return { crop, planted, reaped, level: planted ? Math.min(1, reaped / planted) : 0, amount: mine.reduce((s, l) => s + Number(l.quantidade), 0), unit, filling: services.some((s) => s.tipo === 'colheita' && s.status === 'andando' && s.safra === data.seasonId && own.some((f) => f.id === s.campo)) };
  }).filter((s) => s.planted > 0 || s.amount > 0).sort((a, b) => Number(b.filling) - Number(a.filling) || Number(b.reaped > 0) - Number(a.reaped > 0) || b.planted - a.planted);
}
