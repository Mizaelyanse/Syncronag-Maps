import { typed, type Order } from './store';

/** Posto ou outro lugar: sem tanque cadastrado. */
export const OUT = 'fora';
export type Fuel = { /** Vazio de propósito é ''. Nulo é o que ninguém mexeu, e mostra o calculado. */ gasto: string | null; refuel: boolean; litros: string | null; tanque: string; preco: string };
export const fuelOf = (o?: Order): Fuel => ({ gasto: o && !o.aberta ? typed(o.diesel_gasto) : null, refuel: !!o?.abastecido, litros: o?.abastecido ? typed(o.abastecido) : null, tanque: o && !o.aberta ? o.tanque ?? OUT : '', preco: typed(o?.diesel_preco) });
