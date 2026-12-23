import type { Polygon } from 'geojson';

export type Farm = { id: string; name: string };
export type Season = { id: string; name: string };
export type Crop = { id: string; name: string; color: string; unit: string };
export type Field = { id: string; farmId: string; number: string; name: string; soil: string; geometry: Polygon };

/** O que foi plantado em um talhão em uma safra. A cor do mapa vem daqui. */
export type Planting = {
  cropId?: string;
  variety?: string;
  planted?: string;
  harvest?: string;
  yield?: string;
  status?: string;
  notes?: string;
};

export type Data = {
  version: 1;
  farms: Farm[];
  seasons: Season[];
  crops: Crop[];
  fields: Field[];
  /** chave: `${fieldId}|${seasonId}` */
  plantings: Record<string, Planting>;
  farmId: string;
  seasonId: string;
};

export type Tool = 'pan' | 'draw' | 'edit' | 'split';

export const STATUS = ['Planejado', 'Plantado', 'Em desenvolvimento', 'Pronto para colher', 'Colhido'];
export const NO_CROP = 'none';
export const NO_CROP_COLOR = '#8b8178';
export const plantingKey = (fieldId: string, seasonId: string) => `${fieldId}|${seasonId}`;
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
