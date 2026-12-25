import type { Feature, Polygon } from 'geojson';
import { forestCutter, isForest } from './forest';
import type { Field, Place } from './types';
import { labelPoint } from './geo';
import { inRing } from './route';

export type Texture = 'lines' | 'waves' | 'trees' | 'leaves';
/** `art` usa branco, e a letra @ no lugar da cor do próprio símbolo, para os recortes. */
export type PlaceType = { id: string; name: string; color: string; texture: Texture; art: string };

const W = 'fill="#fff"', C = 'fill="@"';
const stroke = (w: number, d: string) => `<path fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;

/** Em ordem de importância: quando dois símbolos se encostam, aparece o primeiro. */
export const PLACE_TYPES: PlaceType[] = [
  { id: 'sede', name: 'Sede', color: '#e8801a', texture: 'lines', art: `<path ${W} d="M16.300 4h2.500v5l-2.500-2.200z"/><path ${W} d="M12 2.800 1.900 11.600l1.400 1.600 1.600-1.400V20.500h14.200v-8.700l1.600 1.400 1.400-1.600z"/><path ${C} d="M10 20.500v-5.300a2 2 0 0 1 4 0v5.300z M6.800 12.300h2.300v2.300H6.800z M14.900 12.300h2.300v2.300h-2.300z"/>` },
  { id: 'bombeiro', name: 'Posto de bombeiro', color: '#d42a1e', texture: 'lines', art: `<path ${W} d="M12.700 1.800c.5 3.700 6.300 6 6.300 12a7 7 0 0 1-14 0c0-3.100 1.600-5 2.900-6.600.2 1.900.9 2.900 2.100 3.400-.4-3.200.5-6.500 2.700-8.800z"/><path ${C} d="M12.200 11.800c.2 1.800 2.900 2.800 2.900 5.500a3 3 0 0 1-6 0c0-2.300 2.200-3.300 3.100-5.500z"/>` },
  { id: 'saude', name: 'Primeiros socorros', color: '#159a6c', texture: 'lines', art: `<path ${W} d="M9.200 3.300h5.600v5.900h5.900v5.600h-5.900v5.900H9.200v-5.900H3.300V9.200h5.900z"/>` },
  { id: 'usina', name: 'Usina', color: '#4f5d73', texture: 'lines', art: `<path ${W} d="M2.500 20.500v-9l5 3.200v-3.200l5 3.200v-3.200l3 1.900V6.500h4l1.500 14z"/><path ${C} d="M5 16h2.200v2.200H5z M9.300 16h2.200v2.200H9.300z M13.600 16h2.200v2.200h-2.200z"/><path ${W} opacity=".8" d="M15.800 5c-.4-1.500 1.200-1.600 1.700-2.600.9-.9 3-.6 3.800.4-.3 1.500-1.900 1.100-2.700 1.500-.5.500-1.500.8-2.800.7z"/>` },
  { id: 'silo', name: 'Silo e armazém', color: '#b98a1f', texture: 'lines', art: `<path ${W} d="M2.500 11.500c0-2 1.900-3.700 4.500-4.300 2.600.6 4.500 2.300 4.500 4.300v9h-9z M12.500 8c0-2.100 1.900-4 4.500-4.700C19.600 4 21.500 5.900 21.500 8v12.500h-9z"/><path ${C} d="M2.500 12.400h9v1.200h-9z M2.500 16.200h9v1.200h-9z M12.500 9h9v1.200h-9z M12.500 12.800h9V14h-9z M12.500 16.600h9v1.200h-9z"/>` },
  { id: 'oficina', name: 'Oficina', color: '#5b6470', texture: 'lines', art: `<path ${W} d="M21 7.200 17.600 10.500 13.900 10.200 13.500 6.400 16.800 3A5.700 5.700 0 0 0 9.500 10.300L3.300 16.500a2.950 2.950 0 0 0 4.200 4.200l6.200-6.200A5.700 5.700 0 0 0 21 7.200z"/><circle ${C} cx="5.500" cy="18.500" r="1.100"/>` },
  { id: 'combustivel', name: 'Combustível', color: '#7a4bb0', texture: 'lines', art: `<path ${W} d="M4 20.800V5.200A2.200 2.200 0 0 1 6.200 3h6.100a2.200 2.200 0 0 1 2.200 2.200v15.600z"/><path ${C} d="M6.400 5.600h5.700v4.600H6.400z"/>${stroke(1.8, 'M14.500 12.300h1.300a1.700 1.700 0 0 1 1.700 1.700v2.600a1.700 1.700 0 0 0 3.400 0V8.800l-3-3.300')}` },
  { id: 'agua', name: 'Poço e captação', color: '#1f7fcf', texture: 'waves', art: `<path ${W} d="M12 1.900c3.900 4.900 7 8.300 7 12.500a7 7 0 0 1-14 0c0-4.200 3.100-7.600 7-12.500z"/><path fill="none" stroke="@" stroke-width="1.700" stroke-linecap="round" d="M8.200 14.700a3.900 3.900 0 0 0 3.500 3.700"/>` },
  { id: 'represa', name: 'Represa e lago', color: '#2a93c9', texture: 'waves', art: ['M2.800 7.500', 'M2.800 12.500', 'M2.800 17.500'].map((m) => stroke(2.4, `${m}c1.500-1.900 3.100-1.900 4.600 0s3.100 1.900 4.600 0 3.100-1.900 4.600 0 3.100 1.900 4.600 0`)).join('') },
  { id: 'app', name: 'APP, preservação', color: '#0f8068', texture: 'leaves', art: `<path ${W} d="M21 2.700C9.400 2 3.300 7.200 3.700 14.300c.1 1.300.5 2.500 1.100 3.500l-2.300 2.600 1.600 1.500 2.300-2.600c1.200.7 2.600 1 4.200.9C18.200 19.700 21.900 12.900 21 2.700z"/><path fill="none" stroke="@" stroke-width="1.600" stroke-linecap="round" d="M7.200 16.700 16 7.900 M10.400 13.500V9.300 M10.400 13.500h4.300"/>` },
  { id: 'mata', name: 'Mata e floresta', color: '#2c7a3d', texture: 'trees', art: `<path ${W} d="M8.600 2 3.700 8.900h2L2 14.800h5.300v5.900h2.600v-5.900h5.300l-3.700-5.900h2z"/><path ${W} d="m17.300 8.300-2.600 3.700 1.900 3-1.100 1.200h.7v.700h.2v3.800h2v-3.800h4l-2.700-4.300h1.500z"/>` },
  { id: 'curral', name: 'Curral', color: '#8a5530', texture: 'lines', art: `<path ${W} d="M7.500 6.300C5.600 6.300 4.200 5.300 3.800 3.400 2.200 5.200 2.900 7.700 5 8.600c-1.200.5-2.600.5-3.800 0 .2 2.200 2.100 3.500 4.300 3.400l.9 4.900C7 19.800 9.200 21.500 12 21.500s5-1.700 5.600-4.600l.9-4.900c2.200.1 4.100-1.200 4.300-3.400-1.200.5-2.600.5-3.800 0 2.100-.9 2.800-3.400 1.200-5.200-.4 1.900-1.800 2.900-3.700 2.900z"/><circle ${C} cx="8.900" cy="11.300" r="1.150"/><circle ${C} cx="15.100" cy="11.300" r="1.150"/><ellipse ${C} cx="12" cy="17.500" rx="3.500" ry="2.200"/><circle ${W} cx="10.700" cy="17.500" r=".7"/><circle ${W} cx="13.300" cy="17.500" r=".7"/>` },
  { id: 'alojamento', name: 'Alojamento e casas', color: '#c25f33', texture: 'lines', art: `<path ${W} d="M2 5.500h2.300v8.300H22v5.700h-2.300v-2.400H4.300v2.400H2z"/><path ${W} d="M10 8h7.500a4.500 4.500 0 0 1 4.500 4.500v.200H10z"/><circle ${W} cx="7.200" cy="10.400" r="2.100"/>` },
  { id: 'portaria', name: 'Porteira e entrada', color: '#4d8a35', texture: 'lines', art: `<path ${W} d="M2.500 4.500h2.800v16H2.500z M18.700 4.500h2.800v16h-2.800z M5 7.500h14v2H5z M5 16.500h14v2H5z"/>${stroke(1.7, 'M5.600 9.500 18.400 16.500 M5.600 16.500 18.400 9.500')}` },
  { id: 'balanca', name: 'Balança e carga', color: '#3f7480', texture: 'lines', art: `<path ${W} d="M1.500 6h12.300v9.700H1.500z M14.800 8.700h3.900l3.800 3.900v3.100h-7.700z"/><circle ${W} cx="6.200" cy="16.300" r="2.700"/><circle ${W} cx="17.600" cy="16.300" r="2.700"/><circle ${C} cx="6.200" cy="16.300" r="1.200"/><circle ${C} cx="17.600" cy="16.300" r="1.200"/><path ${C} d="M16.300 10.200h1.900l1.900 2.100h-3.800z"/>` },
  { id: 'defensivos', name: 'Depósito de defensivos', color: '#7d8a22', texture: 'lines', art: `<path ${W} d="M4.500 3h15v2.300h-1.300v4.300h1.300v2.200h-1.300v4.400h1.300v2.200h-1.300v2.600H5.800v-2.600H4.500v-2.200h1.300v-4.400H4.500V9.600h1.300V5.300H4.500z"/><path ${C} d="M12 7.300c1.900 2.400 3.400 4.100 3.400 6.100a3.400 3.400 0 0 1-6.800 0c0-2 1.500-3.700 3.400-6.100z"/>` },
  { id: 'energia', name: 'Energia elétrica', color: '#d99a00', texture: 'lines', art: `<path ${W} d="M14 1.500 4 13.700h6.300L8.700 22.500 20 9.500h-7z"/>` },
  { id: 'pista', name: 'Pista de pouso', color: '#3f63ad', texture: 'lines', art: `<path ${W} d="M22 15.700v-2.300l-8.300-5.200V3.700a1.700 1.700 0 0 0-3.400 0v4.500L2 13.400v2.300l8.300-2.600v4.700L8 19.500v1.900l4-1.100 4 1.100v-1.900l-2.300-1.700v-4.700z"/>` },
  { id: 'perigo', name: 'Área de risco', color: '#c9471d', texture: 'lines', art: `<path ${W} d="M10.600 3.300a1.600 1.600 0 0 1 2.800 0l8.700 15.200a1.600 1.600 0 0 1-1.400 2.400H3.300a1.600 1.600 0 0 1-1.400-2.400z"/><path ${C} d="M10.800 8.800h2.400l-.4 6h-1.600z"/><circle ${C} cx="12" cy="17.300" r="1.350"/>` },
  { id: 'outro', name: 'Outro local', color: '#75695f', texture: 'lines', art: `<path ${W} d="M5 2.500h2.300v19H5z"/><path ${W} d="M8.300 3.600H20l-3.100 4.200L20 12H8.300z"/>` },
];

/** O que pode ser desenhado como área. O resto se marca com um ponto; áreas antigas de outros tipos continuam no mapa. */
const AREAS = ['mata', 'represa', 'curral', 'perigo', 'energia'];
export const typesFor = (area: boolean) => (area ? AREAS.map((id) => PLACE_TYPES.find((t) => t.id === id)!) : PLACE_TYPES);
/** Quanto cobrem quando ficam por cima dos talhões. */
const ABOVE: Record<Texture, number> = { waves: 0.85, trees: 0.78, leaves: 0.78, lines: 0.85 };
/** Água e mata cobrem mais, para o azul e o verde se destacarem; as outras deixam ver o terreno. */
const STRENGTH: Record<Texture, number> = { waves: 0.62, trees: 0.55, leaves: 0.55, lines: 0.36 };

export const placeType = (id: string) => PLACE_TYPES.find((t) => t.id === id) ?? PLACE_TYPES[PLACE_TYPES.length - 1];
export const isArea = (p: Place) => p.geometry.type === 'Polygon';
export const placeTitle = (p: Place) => p.name || placeType(p.type).name;
export const placeCenter = (p: Place) => (p.geometry.type === 'Polygon' ? labelPoint(p.geometry) : p.geometry.coordinates);

const lighter = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.72 + 255 * 0.28).toString(16).padStart(2, '0')).join('')}`;
const face = (t: PlaceType, cx: number, cy: number, r: number) =>
  `<defs><linearGradient id="g-${t.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lighter(t.color)}"/><stop offset="1" stop-color="${t.color}"/></linearGradient></defs>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#g-${t.id})"/><g transform="translate(${cx - r * 0.66} ${cy - r * 0.66}) scale(${(r * 1.32) / 24})">${t.art.replaceAll('@', t.color)}</g>`;

/** Alfinete, para um ponto. */
export const pinSvg = (t: PlaceType) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 66" width="52" height="66">
  <ellipse cx="26" cy="61" rx="9" ry="3.200" fill="#000" opacity=".32"/>
  <path d="M26 61.500C23.600 54.300 16.500 49.800 11.600 45.100A22.500 22.500 0 1 1 40.400 45.100C35.500 49.800 28.400 54.300 26 61.500z" fill="#fffdf8"/>
  ${face(t, 26, 27.500, 18.700)}</svg>`;

/** Medalhão, para as listas e a ficha. No mapa a área não leva símbolo: ele cobriria o desenho. */
export const badgeSvg = (t: PlaceType) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 50" width="48" height="50">
  <circle cx="24" cy="26.500" r="21.500" fill="#000" opacity=".28"/><circle cx="24" cy="24" r="21.500" fill="#fffdf8"/>${face(t, 24, 24, 18)}</svg>`;

const TEXTURES: Record<Texture, string> = {
  lines: '<path d="M-6 6 6-6 M0 24 24 0 M18 30 30 18" stroke="#fff" stroke-width="1.500" opacity=".5"/>',
  waves: '<path d="M0 8c4-4 8-4 12 0s8 4 12 0 M-12 20c4-4 8-4 12 0s8 4 12 0 8-4 12 0 8 4 12 0" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round" opacity=".55"/>',
  leaves: '<g fill="#fff" opacity=".5"><path d="M9.500 2.500C5 2.300 2.600 4.400 2.700 7.200c0 .6.200 1 .4 1.400l-.9 1 .6.600.9-1c.5.3 1 .4 1.600.4C8.300 9.300 9.800 6.600 9.500 2.500z"/><path d="M21.500 14.500c-4.500-.2-6.900 1.900-6.800 4.700 0 .6.200 1 .4 1.400l-.9 1 .6.600.9-1c.5.3 1 .4 1.600.4 3-.3 4.500-3 4.200-7.100z"/></g>',
  trees: '<g fill="#fff" opacity=".5"><path d="M6 2 2.500 8h7z M5.400 8h1.200v2.200H5.400z"/><path d="M18 13l-3.500 6h7z M17.400 19h1.200v2.200h-1.200z"/></g>',
};
const textureSvg = (t: Texture) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24">${TEXTURES[t]}</svg>`;

/** Todas as figuras usadas pelo mapa, com nome, desenho e tamanho. */
export const placeImages = (): { id: string; svg: string; w: number; h: number }[] => [
  ...PLACE_TYPES.map((t) => ({ id: `pin-${t.id}`, svg: pinSvg(t), w: 52, h: 66 })),
  ...(Object.keys(TEXTURES) as Texture[]).map((t) => ({ id: `texture-${t}`, svg: textureSvg(t), w: 24, h: 24 })),
];

/** A partir de qual zoom o nome cabe dentro da área. */
function roomFor(p: Place): number {
  if (p.geometry.type !== 'Polygon') return 0;
  const xs = p.geometry.coordinates[0].map((c) => c[0]), longest = Math.max(...placeTitle(p).split(/\s+/).map((w) => w.length), 5);
  return Math.log2(((longest + 3) * 9 * 360) / (512 * Math.max(Math.max(...xs) - Math.min(...xs), 1e-6)));
}

export function placeFeatures(places: Place[], selectedId: string | null, fields: Field[], wood = forestCutter(places)): { areas: Feature[]; icons: Feature[] } {
  const props = (p: Place) => {
    const t = placeType(p.type), selected = p.id === selectedId;
    return { id: p.id, name: placeTitle(p), color: t.color, texture: `texture-${t.texture}`, strength: STRENGTH[t.texture], above: ABOVE[t.texture], selected, order: selected ? -1 : PLACE_TYPES.indexOf(t), icon: `pin-${t.id}`, area: isArea(p), room: roomFor(p) };
  };
  return {
    // a mata por último, por cima de tudo. O que ela cobre sai do desenho, menos o que está inteiro dentro dela
    areas: places.filter(isArea).map((p) => {
      const forest = isForest(p), left = forest ? (p.geometry as Polygon) : wood.cut(p.geometry as Polygon), inside = fields.some((f) => inRing(placeCenter(p), f.geometry.coordinates[0]));
      return { rank: !left ? 2 : forest ? 1 : 0, at: { type: 'Feature' as const, properties: { ...props(p), over: forest || !left || inside }, geometry: left ?? p.geometry } };
    }).sort((a, b) => a.rank - b.rank).map((x) => x.at),
    icons: places.map((p) => ({ type: 'Feature', properties: props(p), geometry: { type: 'Point', coordinates: placeCenter(p) } })),
  };
}
