import type { Point, Polygon, Position } from 'geojson';
import type { RowSet } from './linhas/rows';

export type Path = Position[];
/** `route` é o trajeto da fazenda: uma única rede de linhas, que se ligam mas não se cruzam. */
export type Farm = { id: string; name: string; route?: Path[]; /** Largura das estradas, em metros. Sem valor, 4. */ largura?: number; /** Todas as estradas aparecem só como linha vermelha. */ soLinha?: boolean; /** Só as que fogem da regra acima. */ soLinhas?: Record<string, boolean>; /** Só as linhas com largura própria: src/width.ts. */ larguras?: Record<string, number>; /** Dia em que foi arquivada. */ arquivada?: string; /** Mapa de animais, do plugin Pecuária. Sem valor, é fazenda agrícola. */ tipo?: 'curral' };
export type Season = { id: string; name: string };
export type Crop = { id: string; name: string; color: string; unit: string; /** Acompanha as safras. Sem valor, decide o nome: src/planting.ts. */ perene?: boolean };
export type Field = { id: string; farmId: string; number: string; name: string; soil: string; geometry: Polygon; /** Dia em que saiu do mapa. O histórico continua: src/archive.ts. */ arquivado?: string };

/** Local ou área especial da fazenda, do plugin Locais. `type` é um id de PLACE_TYPES. */
export type Place = { id: string; farmId: string; type: string; name: string; phone: string; notes: string; /** Quantos animais cabem, nas áreas do curral. */ cabe?: number; /** Energia desenhada como área: painel, transformador. Sem valor, é a rede, em linha. */ forma?: 'area'; geometry: Point | Polygon };

/** Lugar do curral só com o nome, sem desenho: o giro de animais funciona igual. */
export type Spot = { id: string; farmId: string; type: string; name: string; cabe?: number };

/** O que foi plantado em um talhão em uma safra. A cor do mapa vem daqui. */
export type Planting = {
  cropId?: string;
  variety?: string;
  planted?: string;
  harvest?: string;
  yield?: string;
  status?: string;
  notes?: string;
  /** O talhão não faz parte desta safra. Ler sempre por src/presence.ts. */
  fora?: boolean;
};

export type Data = {
  version: 1;
  farms: Farm[];
  seasons: Season[];
  crops: Crop[];
  fields: Field[];
  places: Place[];
  spots?: Spot[];
  /** Linhas de plantio, uma por talhão de cultura perene. */
  rows?: RowSet[];
  /** chave: `${fieldId}|${seasonId}` */
  plantings: Record<string, Planting>;
  farmId: string;
  seasonId: string;
};

export type Tool = 'pan' | 'draw' | 'edit' | 'split' | 'route' | 'erase' | 'place' | 'zone' | 'rows';

export const STATUS = ['Planejado', 'Plantado', 'Em desenvolvimento', 'Pronto para colher', 'Colhido'];
export const NO_CROP = 'none';
export const NO_CROP_COLOR = '#8b8178';
export const plantingKey = (fieldId: string, seasonId: string) => `${fieldId}|${seasonId}`;
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
