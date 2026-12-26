import { holdsAnimals, placeTitle } from '../placeTypes';
import type { Place } from '../types';
import { countHeads, heads, type Animal, type Lot } from './heads';

export const countText = (n: number, cap?: number) => (cap ? `${n} de ${cap}${n > cap ? ', acima do que cabe' : ''}` : heads(n));
/** O nome da área no mapa leva quantos animais há nela. */
export const withHeads = (herd: { on: boolean; animals: Animal[]; lots: Lot[] }, id: string, places: Place[]): Place[] => { const n = countHeads(id, herd.animals, herd.lots); return places.map((p) => (holdsAnimals(p) && herd.on ? { ...p, name: `${placeTitle(p)}\n${countText(n.area.get(p.id) ?? 0, p.cabe).replace(', acima do que cabe', ' (cheio)')}` } : p)); };
