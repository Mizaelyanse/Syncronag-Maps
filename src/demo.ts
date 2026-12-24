import type { Crop, Data, Field, Place, Planting } from './types';
import { plantingKey } from './types';

export const CROPS: Crop[] = [
  { id: 'soja', name: 'Soja', color: '#7f9a1f', unit: 'sc/ha' },
  { id: 'milho', name: 'Milho', color: '#e8921c', unit: 'sc/ha' },
  { id: 'algodao', name: 'Algodão', color: '#f1ebe4', unit: '@/ha' },
  { id: 'trigo', name: 'Trigo', color: '#cfae48', unit: 'sc/ha' },
  { id: 'girassol', name: 'Girassol', color: '#ecd816', unit: 'sc/ha' },
  { id: 'canola', name: 'Canola', color: '#8fdc3c', unit: 'sc/ha' },
  { id: 'sorgo', name: 'Sorgo', color: '#b9531f', unit: 'sc/ha' },
  { id: 'feijao', name: 'Feijão', color: '#8c5a45', unit: 'sc/ha' },
  { id: 'arroz', name: 'Arroz', color: '#e6a69a', unit: 'sc/ha' },
  { id: 'aveia', name: 'Aveia', color: '#a98a5b', unit: 'sc/ha' },
  { id: 'cana', name: 'Cana-de-açúcar', color: '#46c08a', unit: 't/ha' },
  { id: 'cafe', name: 'Café', color: '#6b3a2a', unit: 'sc/ha' },
  { id: 'pastagem', name: 'Pastagem', color: '#3f8f5b', unit: 't/ha' },
  { id: 'eucalipto', name: 'Eucalipto', color: '#2f6f73', unit: 'm³/ha' },
];

// Contornos traçados sobre a imagem de satélite. Unidade: pixel de um recorte de referência.
const OUTLINES: number[][][] = [
  [[884, 0], [1115, 0], [1118, 30], [1128, 87], [943, 136]],
  [[945, 142], [1129, 92], [1145, 160], [1159, 206], [1001, 250]],
  [[1004, 256], [1161, 211], [1188, 265], [1192, 315], [1200, 343], [1060, 385]],
  [[1063, 391], [1168, 358], [1175, 383], [1225, 375], [1245, 433], [1102, 473]],
  [[1105, 480], [1250, 438], [1250, 531], [1140, 561]],
  [[1143, 567], [1250, 537], [1250, 689], [1203, 701]],
  [[862, 65], [915, 148], [958, 238], [798, 292], [780, 268], [742, 238], [760, 195], [795, 165], [805, 130]],
  [[638, 350], [768, 312], [805, 384], [684, 429]],
  [[776, 310], [960, 243], [1000, 324], [905, 368], [810, 384]],
  [[882, 442], [1050, 393], [1093, 476], [948, 520], [942, 497], [974, 487], [970, 464], [935, 474], [880, 456]],
  [[960, 520], [1096, 482], [1134, 563], [1045, 592], [1020, 608], [999, 584], [998, 548], [965, 535]],
  [[1047, 598], [1137, 569], [1197, 704], [953, 774], [985, 643], [1010, 636]],
  [[892, 641], [980, 642], [948, 768], [904, 744], [908, 688]],
  [[800, 691], [853, 656], [900, 690], [901, 742], [850, 808], [655, 866], [608, 820], [622, 792], [665, 782], [715, 742], [782, 740], [790, 722], [752, 717]],
  [[630, 640], [700, 625], [705, 600], [748, 588], [788, 625], [818, 662], [752, 700], [592, 763], [574, 748], [600, 715], [678, 696], [675, 678], [632, 660]],
  [[957, 778], [1200, 708], [1250, 812], [1250, 890], [980, 960], [976, 880], [992, 858], [1077, 828], [1055, 808], [1000, 795]],
  [[525, 795], [545, 773], [588, 783], [582, 868], [530, 875], [522, 830]],
];
const SUMMER = 'soja soja algodao milho soja algodao milho soja girassol sorgo soja milho feijao soja arroz algodao trigo'.split(' ');
const SECOND = 'milho milho algodao sorgo milho algodao feijao milho canola - milho girassol trigo milho aveia algodao -'.split(' ');

// Locais do exemplo, no mesmo recorte de referência.
const SPOTS: [string, string, number[][]][] = [
  ['sede', 'Sede', [[868, 655]]],
  ['bombeiro', 'Brigada de incêndio', [[958, 537]]],
  ['silo', 'Silos', [[782, 596]]],
  ['portaria', 'Porteira principal', [[1096, 478]]],
  ['usina', 'Usina', [[457, 484], [528, 455], [555, 470], [540, 520], [512, 556], [492, 552]]],
  ['represa', 'Represa', [[797, 612], [812, 607], [836, 622], [862, 630], [850, 646], [826, 652], [806, 640]]],
  ['mata', 'Reserva', [[585, 478], [690, 510], [815, 488], [905, 525], [985, 548], [985, 575], [880, 536], [790, 565], [700, 598], [632, 640], [628, 672], [570, 745], [535, 735], [520, 640], [505, 565], [556, 520]]],
];

export function demoData(): Data {
  const at = ([x, y]: number[]) => [+(-55.8 + x * 8e-5).toFixed(6), +(-12.64 - y * 8e-5).toFixed(6)];
  const places: Place[] = SPOTS.map(([type, name, ring], i) => ({
    id: `local${i + 1}`, farmId: 'demo', type, name, phone: '', notes: '',
    geometry: ring.length > 1 ? { type: 'Polygon', coordinates: [[...ring, ring[0]].map(at)] } : { type: 'Point', coordinates: at(ring[0]) },
  }));
  const fields: Field[] = OUTLINES.map((ring, i) => ({
    id: `demo${i + 1}`,
    farmId: 'demo',
    number: String(i + 1),
    name: '',
    soil: '',
    geometry: {
      type: 'Polygon',
      coordinates: [[...ring, ring[0]].map(at)],
    },
  }));
  const plantings: Record<string, Planting> = {};
  fields.forEach((f, i) => {
    plantings[plantingKey(f.id, 's1')] = { cropId: SUMMER[i], status: i % 5 === 3 ? 'Plantado' : 'Em desenvolvimento', planted: `2026-10-${10 + i}` };
    if (SECOND[i] !== '-') plantings[plantingKey(f.id, 's2')] = { cropId: SECOND[i], status: 'Planejado' };
  });
  return {
    version: 1,
    farms: [{ id: 'demo', name: 'Fazenda Exemplo' }],
    seasons: [{ id: 's1', name: 'Safra 2026/27' }, { id: 's2', name: 'Safrinha 2027' }],
    crops: CROPS,
    fields,
    places,
    plantings,
    farmId: 'demo',
    seasonId: 's1',
  };
}
