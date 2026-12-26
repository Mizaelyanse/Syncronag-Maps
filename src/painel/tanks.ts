import type { Data } from '../types';
import type { Load, Silo } from './silos';

export type TankKind = 'colheita' | 'combustivel' | 'leite' | 'beneficiamento';
/** Silo ou tonel que o administrador criou. Tudo em quilos. */
export type Tank = { id: string; nome: string; tipo: TankKind; capacidade: number | null; /** Digitado, das entradas de uma cultura ou do saldo de um produto. */ origem: 'manual' | 'cultura' | 'estoque'; ref: string | null; quantidade: number; /** Silo automático que ele tirou do painel. */ oculto: boolean; criado_em: string };
export type Stocked = { id: string; nome: string; categoria: string; unidade: string; saldo: number };
export const TANKS: { id: TankKind; name: string; hint: string; color: string }[] = [
  { id: 'colheita', name: 'Silo de colheita', hint: 'Grãos, café', color: '#d9a92b' },
  { id: 'combustivel', name: 'Tonel de combustível', hint: 'Diesel, gasolina', color: '#c9761a' },
  { id: 'leite', name: 'Tonel de leite', hint: 'Leite', color: '#fbf8ef' },
  { id: 'beneficiamento', name: 'Beneficiamento', hint: 'Grão limpo, ração, mistura', color: '#c08a4a' },
];

/** Quantos quilos vale uma unidade. Nulo quando não dá para saber, como "un". A saca é a de 60 kg. */
export function kiloOf(unit: string, fuel = false): number | null {
  const u = unit.trim().toLowerCase();
  return ({ kg: 1, g: 0.001, t: 1000, ton: 1000, sc: 60, saca: 60, sacas: 60, saco: 60, '@': 15, l: fuel ? 0.84 : 1, ml: fuel ? 0.00084 : 0.001 } as Record<string, number>)[u] ?? null;
}

export type Filled = { tank: Tank; amount: number; level: number; /** Passou do que cabe. */ over: boolean; color: string; filling: boolean; /** O que está ligado a ele não existe mais, ou não dá para pesar. */ lost: boolean };
/** Quanto tem em cada um. Dois silos da mesma cultura enchem em sequência: o segundo recebe o que não coube no primeiro. */
export function fillTanks(tanks: Tank[], data: Data, loads: Load[], stock: Stocked[], silos: Silo[]): Filled[] {
  const left = new Map<string, number>(), mine = tanks.filter((t) => !t.oculto).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  return mine.map((tank, i) => {
    const kind = TANKS.find((k) => k.id === tank.tipo) ?? TANKS[0], cap = Number(tank.capacidade) || 1, key = `${tank.origem}:${tank.ref}`, crop = tank.origem === 'cultura' ? data.crops.find((c) => c.id === tank.ref) : undefined;
    let color = kind.color, lost = false, amount = Number(tank.quantidade);
    if (tank.origem !== 'manual') {
      if (!left.has(key)) {
        const item = stock.find((s) => s.id === tank.ref), k = item && kiloOf(item.unidade, item.categoria === 'Combustível');
        left.set(key, tank.origem === 'estoque' ? (item && k ? Number(item.saldo) * k : NaN) : crop ? loads.filter((l) => l.cultura === crop.id && l.safra === data.seasonId).reduce((s, l) => s + Number(l.quantidade) * (kiloOf(l.unidade) ?? 0), 0) : NaN);
      }
      const have = left.get(key)!, last = !mine.slice(i + 1).some((t) => `${t.origem}:${t.ref}` === key);
      lost = Number.isNaN(have);
      amount = lost ? 0 : last ? have : Math.min(have, cap);
      left.set(key, lost ? NaN : have - amount);
      if (crop && /^#[0-9a-f]{6}$/i.test(crop.color)) color = crop.color;
    }
    return { tank, amount, level: Math.min(1, amount / cap), over: amount > cap * 1.001, color, filling: !!crop && silos.some((s) => s.crop.id === crop.id && s.filling), lost };
  });
}
/** Silos automáticos que ainda aparecem: saem os que ele tirou e os das culturas que já têm silo próprio. */
export const autoSilos = (silos: Silo[], tanks: Tank[]) => silos.filter((s) => !tanks.some((t) => t.origem === 'cultura' && t.ref === s.crop.id));
export const kilos = (n: number) => `${Math.round(n).toLocaleString('pt-BR')} kg`;
