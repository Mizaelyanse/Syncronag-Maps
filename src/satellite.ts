import type * as maplibregl from 'maplibre-gl';
import { cloud } from './cloud';
import { read, write } from './storage';

const SAVED = 'syncronag-maps:satelite';
const OFFICIAL = 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery';
const OLD = 'https://server.arcgisonline.com/ArcGIS/rest/services';
export const CREDIT = 'Powered by Esri. Imagens: Esri, Maxar, Earthstar Geographics';

/** Imagem e nomes de lugares. Sem chave cadastrada, o endereço antigo continua valendo. */
export function satelliteSources(key: string | null): { sat: maplibregl.RasterSourceSpecification; names: maplibregl.RasterSourceSpecification; roads?: maplibregl.RasterSourceSpecification } {
  if (key) {
    const of = (path: string) => [`${OFFICIAL}${path}/static/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`];
    // os nomes oficiais já trazem as estradas
    return { sat: { type: 'raster', tiles: of(''), tileSize: 512, maxzoom: 18, attribution: CREDIT }, names: { type: 'raster', tiles: of('/labels'), tileSize: 512, maxzoom: 18 } };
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
  const { data, error } = await cloud.rpc('satelite_chave');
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
