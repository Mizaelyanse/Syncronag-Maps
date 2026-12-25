import type * as maplibregl from 'maplibre-gl';
import { cloud } from './cloud';
import { read, write } from './storage';

const SAVED = 'syncronag-maps:satelite';
/** Endereços que a própria Esri informa no estilo oficial `arcgis/imagery`. */
const PHOTO = 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/labels/static/tile/{z}/{y}/{x}';
const OLD = 'https://server.arcgisonline.com/ArcGIS/rest/services';
export const CREDIT = 'Powered by Esri. Imagens: Esri, Vantor, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN e GIS User Community';

/** Imagem e nomes de lugares. Sem chave cadastrada, o endereço antigo continua valendo. */
export function satelliteSources(key: string | null): { sat: maplibregl.RasterSourceSpecification; names: maplibregl.RasterSourceSpecification; roads?: maplibregl.RasterSourceSpecification } {
  if (key) {
    const token = `token=${encodeURIComponent(key)}`;
    return {
      sat: { type: 'raster', tiles: [`${PHOTO}?blankTile=false&${token}`], tileSize: 256, maxzoom: 19, attribution: CREDIT },
      // os nomes oficiais já trazem as estradas
      names: { type: 'raster', tiles: [`${LABELS}?${token}`], tileSize: 512, maxzoom: 18 },
    };
  }
  const of = (service: string) => [`${OLD}/${service}/MapServer/tile/{z}/{y}/{x}?blankTile=false`], base = { type: 'raster', tileSize: 256, maxzoom: 19 } as const;
  return { sat: { ...base, tiles: of('World_Imagery'), attribution: CREDIT }, roads: { ...base, tiles: of('Reference/World_Transportation') }, names: { ...base, tiles: of('Reference/World_Boundaries_and_Places') } };
}

let current: string | null = null;
try { const v = read(SAVED); if (typeof v === 'string') current = v; } catch { /* sem armazenamento */ }
export const satelliteKey = () => current;

const waiting = new Set<() => void>();
/** Avisa quando a chave guardada no servidor for outra. */
export const onSatellite = (fn: () => void) => { waiting.add(fn); return () => { waiting.delete(fn); }; };

let asked = 0;
/** Pergunta a chave ao servidor, no máximo a cada dez minutos. Sem internet, vale a última. */
export async function refreshSatellite(force = false) {
  if (!cloud || (!force && Date.now() - asked < 6e5)) return;
  asked = Date.now();
  const { data, error } = await cloud.rpc('satelite_atual');
  if (error) { asked = 0; return; }
  const key = (data as string | null) || null;
  if (key === current) return;
  current = key;
  write(SAVED, key);
  waiting.forEach((fn) => fn());
}

/** Dias até vencer. Negativo já venceu. */
export function daysLeft(vence: string, now = new Date()) {
  const [y, m, d] = vence.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}
