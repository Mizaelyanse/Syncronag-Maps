import { plantingKey, type Crop, type Data, type Planting } from './types';

const PERENNIAL = /cafe|citros|laranja|limao|limoeiro|tangerina|mexerica|abacate|manga|uva|maca\b|pessego|goiaba|acerola|caju|coco|cacau|banana|mamao|macadamia|noz|oliveira|azeitona|pitaia|seringueira|eucalipto|pinus|mogno|teca|erva.?mate|cha\b|dende|acai|pupunha|cana|pasto|pastagem|capim/;
/** Não é replantada todo ano. Vale o que foi marcado em Propriedades; sem marca, o nome diz. */
export const isPerennial = (c: Crop) => c.perene ?? PERENNIAL.test(c.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

/** Perene plantada em linhas, com ruas onde o trator passa. A cana e o pasto duram anos, mas não têm rua para acertar. */
export const inRows = (c: Crop) => isPerennial(c) && !/cana|capim|pasto|pastagem|braquiaria|grama/.test(c.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());

/** `herdada` é a safra de onde a cultura perene veio. Nunca é gravada. */
export type Effective = Planting & { herdada?: string };

/**
 * O que está plantado num talhão numa safra. Sem cultura escolhida ali, a perene da safra anterior continua.
 * `cropId` vazio ('') quer dizer que foi tirada de propósito, e corta a sequência.
 */
export function plantingAt(d: Pick<Data, 'plantings' | 'seasons' | 'crops'>, fieldId: string, seasonId: string): Effective {
  const own = d.plantings[plantingKey(fieldId, seasonId)] ?? {};
  if (own.cropId !== undefined) return own;
  for (let i = d.seasons.findIndex((s) => s.id === seasonId) - 1; i >= 0; i--) {
    const past = d.plantings[plantingKey(fieldId, d.seasons[i].id)];
    if (past?.cropId === undefined) continue;
    const crop = d.crops.find((c) => c.id === past.cropId);
    if (!crop || !isPerennial(crop)) return own;
    // a planta é a mesma: variedade e plantio seguem. Colheita, produtividade e observações são de cada safra
    return { variety: past.variety, planted: past.planted, ...own, cropId: crop.id, herdada: d.seasons[i].name };
  }
  return own;
}

/** Tirar a cultura que veio da safra anterior precisa ficar escrito, senão ela voltaria. */
export function patched(d: Data, fieldId: string, patch: Partial<Planting>): Data {
  const key = plantingKey(fieldId, d.seasonId), next = { ...d.plantings[key], ...patch };
  if ('cropId' in patch && !patch.cropId) {
    delete next.cropId;
    if (plantingAt({ ...d, plantings: { ...d.plantings, [key]: next } }, fieldId, d.seasonId).herdada) next.cropId = '';
  }
  return { ...d, plantings: { ...d.plantings, [key]: next } };
}
