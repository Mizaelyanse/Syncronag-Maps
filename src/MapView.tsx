import { useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Feature, FeatureCollection, Polygon, Position } from 'geojson';
import type { Field, Path, Place, Tool } from './types';
import { machineSvg } from './servico/Kinds';
import { KINDS } from './servico/store';
import { forestCutter, isForest } from './forest';
import { fitLabel, numberSize } from './label';
import { EDGE, placeFeatures, placeImages, placeType } from './placeTypes';
import { boundsOf } from './geo';
import { Icon } from './Icon';
import { COMPACT } from './native';
import { blocked, nearest } from './route';
import { walkers } from './pecuaria/walk';
import { onSatellite, refreshSatellite, satelliteKey, satelliteSources } from './satellite';
import { report } from './errors';
import { wireOf } from './power';
import { endsOf } from './linhas/book';
import { Sketch } from './sketch';

maplibregl.setWorkerUrl(workerUrl);

export type MapField = { field: Field; color: string; title: string; dim: boolean; /** Talhão fechado depois de pulverizar: "Fechado até 04/01, 10:20". */ shut?: string };
/** O que fica embaixo dos talhões. */
export type Ground = 'satelite' | 'branco';
const PAINT = {
  satelite: { bg: '#10130f', line: '#fffdf7', next: '#fff', text: '#fff', halo: 'rgba(25,18,12,.9)' },
  // o satélite não chegou: sem internet ou com a cota no fim
  falha: { bg: '#ddd6c9', line: '#4a4038', next: '#fff', text: '#fff', halo: 'rgba(25,18,12,.9)' },
  branco: { bg: '#ffffff', line: '#3a322c', next: '#3a322c', text: '#1d1712', halo: '#ffffff' },
};
export type Snapshot = { url: string; metersPerPixel: number };
export type MapHandle = {
  fit: (fields: Field[], route?: Path[], places?: Place[], duration?: number, /** Até onde aproxima. */ near?: number) => void;
  goTo: (center: [number, number], zoom: number) => void;
  undoPoint: () => void;
  redoPoint: () => void;
  /** Apaga o ponto tocado, onde não há botão direito. */
  removePoint: () => void;
  /** Move o mapa se o talhão ficar atrás do painel de informações. */
  reveal: (at: Position) => void;
  /** Foto da fazenda inteira, com o norte para cima, no tamanho pedido. */
  snapshot: (w: number, h: number, fields: Field[], route: Path[], places: Place[]) => Promise<Snapshot>;
  /** Liga a bolinha azul e passa a acompanhar a posição. */
  locate: () => void;
  /** O mapa por dentro, para quem edita as linhas de plantio. */
  raw: () => maplibregl.Map | null;
};

const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
const RED = '#ff1a1a', YELLOW = '#e0a800';
/** Preenchimento dos talhões vizinhos enquanto se desenha outro. O contorno e o número continuam fortes. */
const SHADE = 0.2;
const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
const wide = (a: number, b: number): any => ['interpolate', ['linear'], ['zoom'], 11, a, 17, b];
/** Metros viram pontos de tela conforme a aproximação. `more`: metros a mais, para a beirada. */
const roadWidth = (lat: number, more = 0): any => { const px = (z: number) => ['*', ['+', ['get', 'w'], more], (512 * 2 ** z) / (40075016.686 * Math.cos((lat * Math.PI) / 180))]; // de longe, 4 metros somem debaixo da linha vermelha: a estrada nunca fica mais fina que o necessário para aparecer
  return ['interpolate', ['exponential', 2], ['zoom'], ...[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].flatMap((z) => [z, ['max', px(z), Math.min(4 + (z - 12) * 0.9, 8) + more * 3]])]; };
/** A copa da planta, 1,3 m, na escala do mapa. De longe, um risco fino. */
const rowWidth = (lat: number): any => ['interpolate', ['exponential', 2], ['zoom'], ...[14, 15, 16, 17, 18, 19, 20, 21, 22].flatMap((z) => [z, Math.max(z < 16 ? 0.7 : 1.1, (1.3 * 512 * 2 ** z) / (40075016.686 * Math.cos((lat * Math.PI) / 180)))])];
/** Distância, em pontos de tela, para grudar no trajeto. O dedo precisa de mais folga que o mouse. */
const REACH = matchMedia('(pointer: coarse)').matches ? 26 : 14;
/** Tocar na linha do trajeto: mais justo, para não roubar o toque do talhão. */
const LINE_REACH = REACH > 20 ? 12 : 7;
/** As dicas que aparecem ao parar o mouse. */
const PT = { 'NavigationControl.ZoomIn': 'Aproximar', 'NavigationControl.ZoomOut': 'Afastar', 'NavigationControl.ResetBearing': 'Voltar o norte para cima', 'GeolocateControl.FindMyLocation': 'Mostrar onde eu estou', 'GeolocateControl.LocationNotAvailable': 'Sem localização', 'AttributionControl.ToggleAttribution': 'Mostrar os créditos do mapa', 'Map.Title': 'Mapa', 'Popup.Close': 'Fechar' };
/** Estrada desenhada por inteiro. */
const FULL: any = ['!=', ['get', 'only'], true];
const role = (r: string): any => ['==', ['get', 'role'], r];

/** Áreas especiais: transparentes e por baixo dos talhões, para não disputar com as culturas. Por cima, só a mata e a que fica dentro de um talhão. */
const areaLayers = (over: boolean): any[] => {
  const id = (n: string) => (over ? `${n}-over` : n), base = { source: 'areas', filter: ['==', ['get', 'over'], over] };
  return [
    { ...base, id: id('area'), type: 'fill', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', over ? 'above' : 'strength'] } },
    { ...base, id: id('area-texture'), type: 'fill', paint: { 'fill-pattern': ['image', ['get', 'texture']], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 14, 0.8] } },
    { ...base, id: id('area-edge'), type: 'line', layout: round, paint: { 'line-color': ['case', ['get', 'selected'], '#ff7a00', '#fffdf8'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 15, ['case', ['get', 'selected'], 5, 3.6]] } },
    { ...base, id: id('area-line'), type: 'line', paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 15, 1.8], 'line-dasharray': [3, 2] } },
    // cerca: os mourões, vistos de perto
    { ...base, id: id('area-posts'), type: 'line', minzoom: 14.5, filter: ['all', base.filter, ['==', ['get', 'fence'], true]], paint: { 'line-color': '#fffdf8', 'line-width': ['interpolate', ['linear'], ['zoom'], 14.5, 4, 18, 9], 'line-dasharray': [0.5, 3.5] } },
  ];
};

/** Símbolo de um local. Os que se encostam dão lugar ao mais importante e voltam ao aproximar; o nome só aparece de perto. */
const icon = (id: string, size: any, layout: object): any => ({
  id, type: 'symbol', source: 'icons', filter: ['==', ['get', 'area'], false],
  layout: {
    'icon-image': ['get', 'icon'], 'icon-size': size, 'symbol-sort-key': ['get', 'order'], 'icon-padding': 1,
    'text-field': ['step', ['zoom'], '', 13.5, ['get', 'name']], 'text-font': ['Arial Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13.5, 11, 17, 15], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true,
    ...layout,
  },
  paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(25,18,12,.9)', 'text-halo-width': 1.7 },
});

/** Desenha as figuras dos locais em alta definição e entrega ao mapa. */
async function loadImages(m: maplibregl.Map) {
  const ratio = 3;
  await Promise.all([...placeImages(), ...KINDS.map((k) => ({ id: `machine-${k.id}`, svg: machineSvg(k.id, k.color), w: 56, h: 56 }))].map(async ({ id, svg, w, h }) => {
    const img = new Image(w * ratio, h * ratio);
    img.src = `data:image/svg+xml,${encodeURIComponent(svg.replace(`width="${w}" height="${h}"`, `width="${w * ratio}" height="${h * ratio}"`))}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = w * ratio;
    c.height = h * ratio;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    if (!m.hasImage(id)) m.addImage(id, g.getImageData(0, 0, c.width, c.height), { pixelRatio: ratio });
  }));
}

/** Camadas de imagem, da de baixo para a de cima, e a camada que fica logo acima de cada uma. */
const RASTERS = [['sat', 'area'], ['names', 'selected']] as const;

const BASE: maplibregl.StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sources: {
    fields: { type: 'geojson', data: empty },
    work: { type: 'geojson', data: empty },
    crew: { type: 'geojson', data: empty },
    herd: { type: 'geojson', data: empty },
    areas: { type: 'geojson', data: empty },
    icons: { type: 'geojson', data: empty },
    labels: { type: 'geojson', data: empty },
    edges: { type: 'geojson', data: empty },
    route: { type: 'geojson', data: empty },
    rows: { type: 'geojson', data: empty },
    'row-ends': { type: 'geojson', data: empty },
    plants: { type: 'geojson', data: empty },
    'rows-edit': { type: 'geojson', data: empty },
    power: { type: 'geojson', data: empty },
    guide: { type: 'geojson', data: empty },
    track: { type: 'geojson', data: empty },
    erase: { type: 'geojson', data: empty },
    sketch: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#10130f' } },
    ...areaLayers(false),
    { id: 'fill', type: 'fill', source: 'fields', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.8 } },
    { id: 'shut', type: 'fill', source: 'fields', filter: ['has', 'shut'], paint: { 'fill-color': '#d3261c', 'fill-opacity': 0.7 } },
    { id: 'work', type: 'fill', source: 'work', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['has', 'faint'], 0.45, 1] } },
    { id: 'line', type: 'line', source: 'fields', layout: round, paint: { 'line-color': '#fffdf7', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 2.2], 'line-opacity': ['case', ['get', 'dim'], 0.35, 0.95] } },
    { id: 'shut-line', type: 'line', source: 'fields', filter: ['has', 'shut'], layout: round, paint: { 'line-color': '#d3261c', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 15, 4.5] } },
    // linhas de plantio: de longe, o risco; de perto, a planta na largura dela
    { id: 'rows', type: 'line', source: 'rows', minzoom: 14, layout: round, paint: { 'line-color': '#2f6b2a', 'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 16, 0.95], 'line-width': rowWidth(-20) } },
    { id: 'plants', type: 'circle', source: 'plants', minzoom: 18, paint: { 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 18, 1.6, 21, 12.8], 'circle-color': ['match', ['get', 'c'], 0, '#2f7a2c', 1, '#3b8d35', '#27692a'], 'circle-stroke-color': '#1f5a22', 'circle-stroke-width': 0.5 } },
    ...areaLayers(true),
    { id: 'selected', type: 'line', source: 'fields', filter: ['==', ['get', 'id'], ''], layout: round, paint: { 'line-color': '#ff7a00', 'line-width': 5 } },
    // a estrada na largura de verdade: onde passa por um talhão, é o carreador
    { id: 'road-edge', type: 'line', source: 'route', filter: FULL, minzoom: 12, layout: round, paint: { 'line-color': '#a98b62', 'line-width': roadWidth(-20, 0.5) } },
    { id: 'road', type: 'line', source: 'route', filter: FULL, minzoom: 12, layout: round, paint: { 'line-color': '#dcc6a2', 'line-width': roadWidth(-20) } },
    { id: 'route-edge', type: 'line', source: 'route', filter: FULL, maxzoom: 12, layout: round, paint: { 'line-color': '#8a7047', 'line-width': wide(2.6, 5) } },
    { id: 'route', type: 'line', source: 'route', filter: FULL, maxzoom: 12, layout: round, paint: { 'line-color': '#dcc6a2', 'line-width': wide(1.5, 3) } },
    // no meio da estrada, um risco vermelho fino, só para ela aparecer bem na foto
    { id: 'route-thin', type: 'line', source: 'route', filter: FULL, layout: round, paint: { 'line-color': RED, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 1, 17, 1.4, 20, 1.8], 'line-opacity': 0.9 } },
    // quem escolheu só a linha: vermelho mais forte, com uma borda clara para não sumir na terra
    { id: 'route-only-edge', type: 'line', source: 'route', filter: ['==', ['get', 'only'], true], layout: round, paint: { 'line-color': '#fff', 'line-width': wide(2.2, 4.2), 'line-opacity': 0.75 } },
    { id: 'route-only', type: 'line', source: 'route', filter: ['==', ['get', 'only'], true], layout: round, paint: { 'line-color': RED, 'line-width': wide(1.3, 2.4) } },
    // ao desenhar ou apagar o trajeto, ele engrossa, para mirar
    { id: 'route-axis', type: 'line', source: 'route', layout: { ...round, visibility: 'none' }, paint: { 'line-color': RED, 'line-width': wide(1.5, 2.8) } },
    { id: 'route-on', type: 'line', source: 'route', filter: ['==', ['get', 'n'], -1], layout: round, paint: { 'line-color': '#2f7fd6', 'line-width': wide(4, 7), 'line-opacity': 0.8 } },
    { id: 'edge-on', type: 'line', source: 'edges', filter: ['==', ['get', 'selected'], true], layout: round, paint: { 'line-color': '#ff7a00', 'line-width': 8, 'line-opacity': 0.75 } },
    { id: 'edge', type: 'line', source: 'edges', layout: { 'line-join': 'round' }, paint: { 'line-pattern': 'edge-dash', 'line-width': 5 } },
    // rede de energia: por cima da mata, dos talhões e das estradas
    { id: 'power-on', type: 'line', source: 'power', filter: ['==', ['get', 'selected'], true], layout: round, paint: { 'line-color': '#ff7a00', 'line-width': 8, 'line-opacity': 0.7 } },
    { id: 'power-fill', type: 'fill', source: 'power', filter: ['==', ['get', 'area'], true], paint: { 'fill-color': '#ffd21f', 'fill-opacity': 0.4 } },
    { id: 'power-area', type: 'line', source: 'power', filter: ['==', ['get', 'area'], true], layout: round, paint: { 'line-color': '#ffd21f', 'line-width': 2 } },
    { id: 'power', type: 'line', source: 'power', filter: ['==', ['get', 'area'], false], layout: { 'line-join': 'round' }, paint: { 'line-pattern': 'power-dash', 'line-width': 3 } },
    { id: 'guide-edge', type: 'line', source: 'guide', layout: round, paint: { 'line-color': '#fff', 'line-width': wide(4.6, 9) } },
    { id: 'guide', type: 'line', source: 'guide', layout: round, paint: { 'line-color': RED, 'line-width': wide(3.2, 6.4) } },
    { id: 'track-edge', type: 'line', source: 'track', layout: round, paint: { 'line-color': '#fff', 'line-width': wide(4, 7) } },
    { id: 'track', type: 'line', source: 'track', layout: round, paint: { 'line-color': RED, 'line-width': wide(2.6, 4.4) } },
    { id: 'erase', type: 'line', source: 'erase', layout: round, paint: { 'line-color': '#ffd400', 'line-width': wide(6, 11) } },
    { id: 're-line', type: 'line', source: 'rows-edit', filter: role('line'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'w'] } },
    { id: 're-next', type: 'line', source: 'rows-edit', filter: role('next'), paint: { 'line-color': '#2f7fd6', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } },
    { id: 're-gap', type: 'circle', source: 'rows-edit', filter: role('gap'), paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 18, 6.5], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 18, 2.2] } },
    { id: 're-num', type: 'symbol', source: 'rows-edit', filter: role('num'), layout: { 'text-field': ['get', 't'], 'text-font': ['Arial Bold'], 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': '#1f1206', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
    { id: 're-point', type: 'symbol', source: 'rows-edit', filter: role('point'), layout: { 'text-field': '■', 'text-font': ['Arial Bold'], 'text-size': 15, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff', 'text-halo-color': ['get', 'color'], 'text-halo-width': 2.4 } },
    { id: 'row-five', type: 'symbol', source: 'row-ends', minzoom: 15.5, maxzoom: 18.5, filter: ['==', ['get', 'five'], true], layout: { 'text-field': ['get', 't'], 'text-font': ['Arial Bold'], 'text-size': 11, 'text-allow-overlap': true }, paint: { 'text-color': '#1f1206', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } },
    { id: 'row-all', type: 'symbol', source: 'row-ends', minzoom: 18.5, layout: { 'text-field': ['get', 't'], 'text-font': ['Arial Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#1f1206', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
    {
      id: 'number', type: 'symbol', source: 'labels', minzoom: 9.5,
      layout: { 'text-field': ['get', 'number'], 'text-font': ['Arial Bold'], 'text-size': numberSize(12, 24), 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(25,18,12,.85)', 'text-halo-width': 1.8, 'text-opacity': ['case', ['get', 'dim'], 0.4, 1] },
    },
    { id: 'shut-label', type: 'symbol', source: 'labels', filter: ['has', 'shut'], minzoom: 14, layout: { 'text-field': ['get', 'shut'], 'text-font': ['Arial Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 17, 14], 'text-anchor': 'top', 'text-offset': [0, 1.3], 'text-max-width': 9 }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#9d1a12', 'text-halo-width': 1.8 } },
    // área especial: só o nome, e só quando cabe nela. O desenho e a textura já dizem o que é
    { id: 'icon-area', type: 'symbol', source: 'icons', minzoom: 12, filter: ['all', ['==', ['get', 'area'], true], ['>=', ['zoom'], ['get', 'room']]],
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Arial Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 15], 'text-max-width': 6 },
      paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(25,18,12,.9)', 'text-halo-width': 1.7 } },
    icon('icon-pin', ['interpolate', ['linear'], ['zoom'], 10, 0.42, 13, 0.64, 16, ['case', ['get', 'selected'], 1.12, 0.92]], { 'icon-anchor': 'bottom', 'icon-offset': [0, 5], 'text-offset': [0, 0.35] }),
    { id: 'crew', type: 'symbol', source: 'crew', layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 15, 0.86], 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
    { id: 'crew-name', type: 'symbol', source: 'crew', minzoom: 11, layout: { 'text-field': ['get', 'name'], 'text-font': ['Arial Bold'], 'text-size': 13, 'text-offset': [0, 2], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(25,18,12,.9)', 'text-halo-width': 1.8 } },
    // animais mudando de área: branco com contorno escuro, para aparecer na foto e no fundo branco
    { id: 'herd', type: 'circle', source: 'herd', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.4, 15, 4, 18, 6.5], 'circle-color': '#fff', 'circle-stroke-color': '#1f1206', 'circle-stroke-width': 1.6, 'circle-opacity': ['get', 'o'], 'circle-stroke-opacity': ['get', 'o'] } },
    { id: 'sk-fill', type: 'fill', source: 'sketch', filter: role('fill'), paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.3 } },
    { id: 'sk-edge', type: 'line', source: 'sketch', filter: role('line'), layout: round, paint: { 'line-color': '#fff', 'line-width': 5 } },
    { id: 'sk-line', type: 'line', source: 'sketch', filter: role('line'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } },
    { id: 'sk-next', type: 'line', source: 'sketch', filter: role('next'), paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 2] } },
    { id: 'sk-middle', type: 'circle', source: 'sketch', filter: role('middle'), paint: { 'circle-radius': 4.5, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } },
    { id: 'sk-pin', type: 'symbol', source: 'sketch', filter: role('pin'), layout: { 'icon-image': ['get', 'icon'], 'icon-size': 1.1, 'icon-anchor': 'bottom', 'icon-offset': [0, 5], 'icon-allow-overlap': true } },
    { id: 'sk-point', type: 'circle', source: 'sketch', filter: role('point'), paint: { 'circle-radius': ['case', ['==', ['get', 'picked'], true], 11, 6.5], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
  ],
};

export type Walk = { id: string; from: Polygon; to: Polygon; n: number };
type Props = {
  ref: Ref<MapHandle>;
  items: MapField[];
  route: Path[];
  /** Largura de cada linha do trajeto, em metros. Sem valor, 4. */
  widths?: number[];
  /** Energia desenhada como área, e não como rede. */
  powerArea?: boolean;
  /** Linhas de plantio já salvas, e o número nas pontas. */
  rows?: { lines: Feature[]; ends: Feature[] };
  /** Talhão com painel ou serviço aberto: mostra o número das linhas, como o escolhido. */
  numbered?: string | null;
  /** Estradas que aparecem só como linha vermelha. */
  thins?: boolean[];
  /** Linha escolhida para mudar a largura. */
  lineOn?: number | null;
  onLine?: (line: number) => void;
  /** O desenho tem o que desfazer, e o que refazer. */
  onTrail?: (undo: boolean, redo: boolean) => void;
  /** Pedaços já feitos dos serviços em andamento, com a cor de cada um. */
  work?: Feature[];
  /** Quem está trabalhando agora. */
  crew?: Feature[];
  /** Giro: animais indo devagar de uma área para outra. */
  walk?: Walk | null;
  /** Percurso sendo gravado agora. */
  track: Path;
  guide: Path | null;
  selectedId: string | null;
  tool: Tool;
  opacity: number;
  /** Estradas e nomes de lugares da Esri. */
  names: boolean;
  places: Place[];
  ground: Ground;
  /** Fundo branco sempre, até com o mapa vazio: nenhuma imagem de satélite é baixada. */
  plain?: boolean;
  /** Modo sol: satélite mais claro e cores mais vivas. */
  sun: boolean;
  /** Outra safra, à direita da divisória. */
  compare: { items: MapField[]; left: string; right: string } | null;
  /** Símbolo do local sendo marcado. */
  placing: string | null;
  onSelect: (id: string | null) => void;
  /** Pontos do desenho em andamento, que só é salvo pelo botão. */
  onPoints: (points: Position[]) => void;
  /** Um ponto do desenho foi tocado e pode ser apagado. */
  onPicked: (picked: boolean) => void;
  onErase: (line: number, seg: number) => void;
  onPosition: (p: Position | null) => void;
  onNotice: (text: string) => void;
};

/** O desenho do mapa com as imagens da chave atual. */
function styleNow(shown: boolean): maplibregl.StyleSpecification {
  const rasters = satelliteSources(satelliteKey()), layers = [...BASE.layers];
  for (const [id, above] of RASTERS) if (rasters[id]) layers.splice(layers.findIndex((l) => l.id === above), 0, { id, type: 'raster', source: id, layout: { visibility: shown && id === 'sat' ? 'visible' : 'none' } }); // os nomes só entram quando pedidos
  return { ...BASE, sources: { ...rasters, ...BASE.sources }, layers };
}
/** Troca as imagens de um mapa já aberto, quando a chave muda. */
function swapRasters(m: maplibregl.Map) {
  const rasters = satelliteSources(satelliteKey());
  for (const [id, above] of RASTERS) {
    if (m.getLayer(id)) m.removeLayer(id);
    if (m.getSource(id)) m.removeSource(id);
    if (!rasters[id]) continue;
    m.addSource(id, rasters[id]);
    m.addLayer({ id, type: 'raster', source: id }, above);
  }
}

export function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map>(null);
  const gps = useRef<maplibregl.GeolocateControl>(null);
  const following = useRef(false);
  const sketch = useRef<Sketch>(null);
  const other = useRef<{ map: maplibregl.Map; host: HTMLDivElement } | null>(null);
  const [cut, setCut] = useState(50);
  const live = useRef(props);
  live.current = props;
  /** As imagens de satélite estão falhando. */
  const bare = useRef(false);

  /** Quem desenha precisa da foto, e uma fazenda vazia num fundo liso não mostraria nada: nesses casos o satélite volta. */
  function groundNow(): Ground {
    const { ground, tool, items, route, places, plain } = live.current;
    if (plain) return 'branco';
    return (tool === 'pan' || tool === 'erase' || tool === 'rows') && (items.length || route.length || places.length) ? ground : 'satelite';
  }
  function paintGround() {
    const ground = groundNow(), c = PAINT[ground === 'satelite' && bare.current ? 'falha' : ground];
    if (box.current) box.current.style.background = ground === 'satelite' ? '' : c.bg;
    for (const x of [map.current, other.current?.map]) {
      if (!x?.getLayer('bg')) continue;
      // escondido, o satélite não é nem baixado
      if (x.getLayer('sat')) x.setLayoutProperty('sat', 'visibility', ground === 'satelite' ? 'visible' : 'none');
      if (x.getLayer('names')) x.setLayoutProperty('names', 'visibility', live.current.names && ground === 'satelite' ? 'visible' : 'none');
      x.setPaintProperty('bg', 'background-color', c.bg);
      x.setPaintProperty('line', 'line-color', c.line);
      x.setPaintProperty('sk-next', 'line-color', c.next);
      // no fundo branco, a borda e os mourões brancos sumiam e deixavam a cerca falhada
      for (const o of ['', '-over']) { x.setPaintProperty(`area-posts${o}`, 'line-color', ground === 'branco' ? ['get', 'color'] : '#fffdf8'); x.setPaintProperty(`area-edge${o}`, 'line-color', ['case', ['get', 'selected'], '#ff7a00', ground === 'branco' ? ['get', 'color'] : '#fffdf8']); }
      for (const id of ['icon-pin', 'icon-area']) { x.setPaintProperty(id, 'text-color', c.text); x.setPaintProperty(id, 'text-halo-color', c.halo); }
    }
  }

  /** Parte do mapa coberta pelo painel do celular: embaixo com a tela em pé, à direita com ela deitada. */
  function covered() {
    const panel = document.querySelector('aside.open'), size = box.current!.getBoundingClientRect(), bar = (document.querySelector('.opbar') ?? document.querySelector('.op-nav'))?.getBoundingClientRect();
    const small = matchMedia(COMPACT).matches, head = small && document.querySelector('.phone-ui > header')?.getBoundingClientRect(), top = head ? Math.max(0, head.bottom - size.top) : 0;
    // deitado, ou no computador, a folha do operador fica do lado esquerdo
    const side = !!bar && bar.width < size.width * 0.9, left = side ? bar.right - size.left : 0;
    if (!panel || !small) return { top, left, bottom: bar && small && !side ? size.bottom - bar.top : 0, right: 0 };
    const p = panel.getBoundingClientRect();
    return p.width > size.width * 0.9 ? { top, left: 0, bottom: Math.min(p.height, size.height * 0.7), right: 0 } : { top, left, bottom: 0, right: p.width };
  }
  // espera a tela atualizar para medir o painel já aberto ou fechado
  const soon = (fn: () => void) => { setTimeout(() => { if (map.current && box.current) fn(); }, 60); };

  // os pontinhos do giro: um atrás do outro, em cerca de quinze segundos
  useEffect(() => {
    const w = props.walk;
    if (!w || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { at, time } = walkers(w.from, w.to, w.n);
    let frame = 0, last = 0, start = 0;
    const put = (f: Feature[]) => (map.current?.getSource('herd') as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: f });
    const step = (now: number) => {
      start ||= now;
      if (now - start > time) return put([]);
      if (now - last > 40) { last = now; put(at(now - start).map(([x, y, o]) => ({ type: 'Feature', properties: { o }, geometry: { type: 'Point', coordinates: [x, y] } }))); }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); put([]); };
  }, [props.walk?.id]);
  /** O navegador não consegue desenhar o mapa. */
  const [dark, setDark] = useState(false);
  const hadPlants = useRef(false);
  useImperativeHandle(props.ref, () => ({
    raw: () => map.current,
    fit: (fields, route = [], places = [], duration = 900, near = 16) => soon(() => {
      const b = boundsOf(fields, route, places), c = covered();
      const edge = c.top ? 20 : matchMedia(COMPACT).matches ? 34 : 56, bar = document.querySelector('.tools')?.getBoundingClientRect(), /** A barra de ferramentas fica por cima do mapa. */ tools = bar?.width ? bar.right - box.current!.getBoundingClientRect().left + 14 : 0;
      if (b) map.current!.fitBounds(b, { padding: { top: edge + c.top, left: Math.max(edge, tools) + c.left, bottom: edge + c.bottom, right: edge + c.right }, maxZoom: near, duration });
    }),
    reveal: (at) => soon(() => {
      const m = map.current!, c = covered(), size = box.current!.getBoundingClientRect();
      const p = m.project(at as [number, number]);
      const w = size.width - c.right, h = size.height - c.bottom;
      if (p.x > w - 40 || p.y > h - 40) m.panBy([c.right ? p.x - w / 2 : 0, c.bottom ? p.y - h / 2 : 0], { duration: 400 });
    }),
    snapshot: async (w, h, fields, route, places) => {
      const host = Object.assign(document.createElement('div'), { className: 'map-shot' });
      host.style.cssText = `width:${w}px;height:${h}px`;
      document.body.append(host);
      const now = map.current!.getStyle();
      // sem o efeito de surgir aos poucos: ele redesenharia a folha dezenas de vezes
      const style = { ...now, layers: now.layers.map((l) => (l.type === 'raster' ? { ...l, paint: { ...l.paint, 'raster-fade-duration': 0 } } : l)) };
      const m = new maplibregl.Map({
        container: host, style: { ...style, projection: { type: 'mercator' } }, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 0.5,
        canvasContextAttributes: { preserveDrawingBuffer: true }, bounds: boundsOf(fields, route, places)!, fitBoundsOptions: { padding: Math.round(w * 0.035) }, bearing: 0, pitch: 0,
      });
      try {
        await m.once('style.load');
        await loadImages(m);
        // a folha mostra a fazenda inteira, sem seleção nem destaque
        m.setFilter('selected', ['==', ['get', 'id'], '']);
        m.setPaintProperty('fill', 'fill-opacity', Math.max(live.current.opacity, 0.35));
        m.setPaintProperty('line', 'line-opacity', 0.95);
        m.setPaintProperty('number', 'text-opacity', 1);
        m.setLayoutProperty('number', 'text-size', numberSize(30, 30, 0, 15));
        // e nunca onde alguém está
        for (const id of ['guide', 'track', 'erase', 'sketch', 'crew']) (m.getSource(id) as maplibregl.GeoJSONSource).setData(empty);
        for (let i = 0; !(m.loaded() && m.areTilesLoaded()); i++) {
          if (i > 600) throw new Error('demorou');
          await new Promise((ok) => setTimeout(ok, 100));
        }
        // só a foto final é desenhada em alta definição
        const drawn = m.once('render');
        m.setPixelRatio(1.5);
        await drawn;
        const lat = (m.getCenter().lat * Math.PI) / 180;
        return { url: m.getCanvas().toDataURL('image/jpeg', 0.9), metersPerPixel: (40075016.686 * Math.cos(lat)) / (512 * 2 ** m.getZoom()) };
      } finally { m.remove(); host.remove(); }
    },
    goTo: (center, zoom) => map.current?.flyTo({ center, zoom }),
    undoPoint: () => sketch.current?.undo(),
    redoPoint: () => sketch.current?.redo(),
    removePoint: () => sketch.current?.removePicked(),
    // acionar de novo com o acompanhamento ligado o desligaria
    locate: () => { if (!following.current) gps.current?.trigger(); },
  }), []);

  const setData = (id: string, features: FeatureCollection['features']) => (map.current?.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  const lines = (paths: Path[]): FeatureCollection['features'] => paths.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }));

  /** O recorte da mata, refeito só quando alguma mata muda. */
  const cutter = useRef({ key: [] as Place[], wood: forestCutter([]) });
  function woodOf(list: Place[]) {
    const key = list.filter(isForest), old = cutter.current;
    if (key.length !== old.key.length || key.some((p, i) => p !== old.key[i])) cutter.current = { key, wood: forestCutter(key) };
    return cutter.current.wood;
  }

  function syncFields() {
    const m = map.current;
    if (!m?.getSource('fields')) return;
    const { items, tool, selectedId, opacity, places, route, guide } = live.current;
    // ao criar um talhão ou uma área, os talhões que já existem viram sombra, para ver a divisa sem cobrir a foto; ao ajustar, some só o que está em edição
    const alone = tool === 'draw' || tool === 'zone';
    const shown = items.filter((i) => !(tool === 'edit' && i.field.id === selectedId));
    const p = (i: MapField) => ({ id: i.field.id, number: i.field.number, color: i.color, dim: i.dim, ...(i.shut && { shut: i.shut }) });
    const around = alone ? [] : places.filter((p) => !((tool === 'edit' || tool === 'place') && p.id === selectedId)), wood = woodOf(around), seen = (i: MapField) => wood.cut(i.field.geometry) ?? i.field.geometry;
    setData('fields', shown.map((i) => ({ type: 'Feature', properties: p(i), geometry: seen(i) })));
    const tag = (i: MapField) => { const l = fitLabel(seen(i), i.field.number); return { type: 'Feature' as const, properties: { ...p(i), fit: l.fit }, geometry: { type: 'Point' as const, coordinates: l.at } }; };
    setData('labels', shown.map(tag));
    const roads = route.map((coordinates, n) => ({ type: 'Feature' as const, properties: { n, w: live.current.widths?.[n] ?? 4, only: !!live.current.thins?.[n] }, geometry: { type: 'LineString' as const, coordinates } }));
    setData('route', alone ? [] : roads);
    const { rows } = live.current; setData('rows', alone || !rows ? [] : rows.lines); setData('row-ends', alone || !rows ? [] : endsOf(rows.ends, [selectedId, live.current.numbered].filter(Boolean))); plantsNow();
    if (route.length) for (const [id, more] of [['road', 0], ['road-edge', 0.5]] as const) m.setPaintProperty(id, 'line-width', roadWidth(route[0][0][1], more));
    m.setLayoutProperty('route-axis', 'visibility', tool === 'route' || tool === 'erase' ? 'visible' : 'none');
    m.setFilter('route-on', ['==', ['get', 'n'], live.current.lineOn ?? -1]);
    const marked = placeFeatures(around, selectedId, shown.map((i) => i.field), wood);
    setData('areas', marked.areas);
    setData('icons', marked.icons);
    setData('edges', marked.edges);
    setData('power', marked.power);
    setData('guide', guide && guide.length > 1 ? lines([guide]) : []);
    if (tool !== 'erase') setData('erase', []);
    const strength = tool === 'route' || tool === 'erase' || tool === 'place' ? opacity * 0.35 : alone ? SHADE : opacity;
    m.setFilter('selected', ['==', ['get', 'id'], selectedId ?? '']);
    const fill: any = ['case', ['get', 'dim'], strength * 0.12, strength];
    m.setPaintProperty('fill', 'fill-opacity', fill);
    const { sun, compare } = live.current;
    for (const x of [m, other.current?.map]) {
      if (!x?.getLayer('bg')) continue;
      if (x.getLayer('sat')) {
        x.setPaintProperty('sat', 'raster-brightness-min', sun ? 0.16 : 0);
        x.setPaintProperty('sat', 'raster-contrast', sun ? 0.12 : 0);
        x.setPaintProperty('sat', 'raster-saturation', sun ? 0.25 : 0);
      }
      x.setLayoutProperty('number', 'text-size', numberSize(sun ? 16 : 12, sun ? 30 : 24));
    }
    const second = other.current?.map;
    if (compare && second?.getLayer('bg')) {
      second.setPaintProperty('fill', 'fill-opacity', fill);
      (second.getSource('labels') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: compare.items.map(tag) });
      const put = (id: string, of: (i: MapField) => any) => (second.getSource(id) as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: compare.items.map((i) => ({ type: 'Feature', properties: p(i), geometry: of(i) })) });
      put('fields', seen);
      for (const [id, features] of [['route', roads], ['areas', marked.areas], ['icons', marked.icons], ['edges', marked.edges], ['power', marked.power]] as const) (second.getSource(id) as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features });
    }
    paintGround();
  }

  /** De perto, as mudas uma a uma, só das que estão na tela. */
  function plantsNow() {
    const m = map.current, { rows } = live.current;
    if (!m?.getSource('plants')) return;
    if (!rows?.lines.length || m.getZoom() < 18) { if (hadPlants.current) { setData('plants', []); hadPlants.current = false; } return; }
    const b = m.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth(), kx = 111320 * Math.cos((((s + n) / 2) * Math.PI) / 180), ky = 110574, out: FeatureCollection['features'] = [];
    for (const f of rows.lines) for (const l of (f.geometry as { coordinates: Position[][] }).coordinates) {
      let left = 0, k = 0; const pes = Math.max(0.3, f.properties!.pes || 1);
      for (let i = 1; i < l.length && out.length < 6000; i++) {
        const a = l[i - 1], c = l[i], d = Math.hypot((c[0] - a[0]) * kx, (c[1] - a[1]) * ky);
        if (Math.max(a[0], c[0]) >= w && Math.min(a[0], c[0]) <= e && Math.max(a[1], c[1]) >= s && Math.min(a[1], c[1]) <= n) for (let x = left; x <= d && out.length < 6000; x += pes) { const p = [a[0] + ((c[0] - a[0]) * x) / d, a[1] + ((c[1] - a[1]) * x) / d]; if (p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n) out.push({ type: 'Feature', properties: { c: k++ % 3 }, geometry: { type: 'Point', coordinates: p } }); }
        left = (pes - ((d - left) % pes)) % pes;
      }
    }
    setData('plants', out); hadPlants.current = true;
  }
  const pixels = (a: Position, b: Position) => {
    const s = map.current!.project(a as [number, number]), t = map.current!.project(b as [number, number]);
    return Math.hypot(s.x - t.x, s.y - t.y);
  };

  /** Regras do trajeto: começa e se liga em cima da linha existente, sem cruzar nada. */
  function acceptRoute(p: Position, points: Position[]): Position | null {
    const { route, onNotice } = live.current;
    const n = nearest(route, p);
    const at = n && pixels(n.point, p) < REACH ? n.point : p;
    if (!points.length) {
      if (route.length && at === p) { onNotice('Comece em cima da linha vermelha, para o novo caminho ficar ligado ao trajeto.'); return null; }
      return at;
    }
    const why = blocked(route, points, at);
    if (why && why !== 'curto') onNotice(why);
    return why ? null : at;
  }

  function syncTool() {
    const m = map.current;
    if (!m?.getSource('sketch')) return;
    sketch.current?.stop();
    sketch.current = null;
    const { tool, items, selectedId, places, placing } = live.current;
    const place = places.find((p) => p.id === selectedId);
    live.current.onPoints([]);
    tip.current!.hidden = true;
    m.getCanvas().style.cursor = '';
    const onChange = (points: Position[]) => { live.current.onPoints(points); live.current.onTrail?.(!!sketch.current?.canUndo, !!sketch.current?.canRedo); };
    live.current.onTrail?.(false, false);
    const hollow = (place?.type ?? placing) === EDGE;
    live.current.onPicked(false);
    const onPick = (picked: boolean) => live.current.onPicked(picked);
    if (tool === 'draw') sketch.current = new Sketch(m, { shape: 'polygon', color: '#ff7a00', points: [], append: true, drag: true, onChange, onPick });
    if (tool === 'split') sketch.current = new Sketch(m, { shape: 'line', color: '#ff7a00', points: [], append: true, drag: true, onChange, onPick });
    if (tool === 'route') sketch.current = new Sketch(m, { shape: 'line', color: RED, points: [], append: true, drag: false, accept: acceptRoute, onChange, onPick });
    const wire = placing === 'energia' && tool === 'zone' && !live.current.powerArea;
    if (wire) sketch.current = new Sketch(m, { shape: 'line', color: YELLOW, points: [], append: true, drag: true, onChange, onPick });
    else if (tool === 'zone') sketch.current = new Sketch(m, { shape: 'polygon', color: hollow ? '#ff7a00' : placeType(placing ?? '').color, hollow, points: [], append: true, drag: true, onChange, onPick });
    if (tool === 'place') {
      const points = place?.geometry.type === 'Point' ? [place.geometry.coordinates] : [];
      sketch.current = new Sketch(m, { shape: 'point', color: '', icon: `pin-${place?.type ?? placing}`, points, append: true, drag: true, onChange, onPick });
      onChange(points);
    }
    if (tool === 'edit') {
      const shape = items.find((i) => i.field.id === selectedId)?.field.geometry ?? (place?.geometry.type === 'Polygon' ? place.geometry : null);
      if (!shape) return;
      const line = place ? wireOf(place) : null;
      if (line) { sketch.current = new Sketch(m, { shape: 'line', color: YELLOW, points: line, append: false, drag: true, onChange, onPick }); onChange(line); return; }
      const points = shape.coordinates[0].slice(0, -1);
      sketch.current = new Sketch(m, { shape: 'polygon', color: '#ff7a00', hollow, points, append: false, drag: true, onChange, onPick });
      onChange(points);
    }
  }

  useEffect(() => {
    const { items, route } = live.current;
    let m: maplibregl.Map;
    try { m = new maplibregl.Map({
      container: box.current!, locale: PT, style: styleNow(groundNow() === 'satelite'), maxZoom: 20, maxPitch: 70, attributionControl: false,
      bounds: boundsOf(items.map((i) => i.field), route, live.current.places) ?? [-61, -28, -44, -8], fitBoundsOptions: { padding: 56 },
    }); } catch (e) { report(e); setDark(true); return; } // sem aceleração de vídeo não há mapa, mas o resto do aplicativo continua
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    const g = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, maximumAge: 2000 }, trackUserLocation: true, showUserLocation: true, fitBoundsOptions: { maxZoom: 17 } });
    gps.current = g;
    m.addControl(g, 'bottom-right');
    g.on('trackuserlocationstart', () => { following.current = true; });
    g.on('trackuserlocationend', () => { following.current = false; });
    g.on('geolocate', (e: any) => live.current.onPosition([e.coords.longitude, e.coords.latitude]));
    g.on('error', (e: any) => live.current.onNotice(e.code === 1 ? 'Permita o acesso à localização para navegar.' : 'Sem sinal de GPS. Tente em local aberto.'));
    // no celular o crédito fica por extenso: um segundo "i" confundiria com o botão de informações
    const small = matchMedia(COMPACT).matches;
    m.addControl(new maplibregl.AttributionControl({ compact: !small }), small ? 'bottom-left' : 'bottom-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    // sem internet ou com a cota do satélite no fim, o fundo preto esconderia os talhões: fica claro até as imagens voltarem
    const lately: boolean[] = [];
    const ground = (ok: boolean) => {
      lately.push(ok);
      if (lately.length > 8) lately.shift();
      const now = lately.length >= 4 && lately.filter((x) => !x).length >= lately.length * 0.75;
      if (now === bare.current || !m.getLayer('bg')) return;
      bare.current = now;
      paintGround();
    };
    m.on('error', (e: any) => { if (e.sourceId === 'sat') ground(false); else if (!/fetch|network|abort/i.test(e.error?.message ?? '')) console.error(e.error); });
    m.on('sourcedata', (e: any) => { if (e.sourceId === 'sat' && e.tile?.state === 'loaded') ground(true); });

    const swap = () => {
      for (const x of [m, other.current?.map]) if (x?.getLayer('bg')) swapRasters(x);
      lately.length = 0;
      bare.current = false;
      paintGround();
      syncFields();
    };
    const stopSwap = onSatellite(() => (m.isStyleLoaded() || m.getLayer('bg') ? swap() : m.once('style.load', swap)));
    if (!live.current.plain) refreshSatellite();
    const again = () => { if (!live.current.plain) refreshSatellite(bare.current || !satelliteKey()); };
    const recheck = setInterval(again, 36e5);
    addEventListener('online', again);
    // aparelho novo e sem internet: a chave não chegou, e o fundo escuro esconderia os talhões
    const noKey = setTimeout(() => { if (!satelliteKey() && m.getLayer('bg')) { bare.current = true; paintGround(); } }, 3000);

    m.once('style.load', () => {
      loadImages(m).catch(() => {}); // o mapa coloca cada figura quando ela chega
      syncFields();
      syncWork();
      syncTool();
      const { track } = live.current;
      if (track.length > 1) setData('track', lines([track]));
    });

    const target = (e: maplibregl.MapMouseEvent) => {
      const p: Position = [e.lngLat.lng, e.lngLat.lat];
      const n = nearest(live.current.route, p);
      return n && pixels(n.point, p) < REACH ? n : null;
    };
    /** O que está debaixo do toque: local, depois talhão, depois área especial. */
    const pick = (p: maplibregl.Point): string | null => {
      if (!m.getLayer('icon-pin')) return null;
      const near: [maplibregl.PointLike, maplibregl.PointLike] = [[p.x - 5, p.y - 5], [p.x + 5, p.y + 5]];
      const hit = m.queryRenderedFeatures(near, { layers: ['icon-pin', 'icon-area'] })[0] ?? m.queryRenderedFeatures(near, { layers: ['power', 'power-fill'] })[0] ?? m.queryRenderedFeatures(p, { layers: ['area-over'] })[0] ?? m.queryRenderedFeatures(p, { layers: ['fill'] })[0] ?? m.queryRenderedFeatures(p, { layers: ['area'] })[0];
      return (hit?.properties.id as string) ?? null;
    };
    m.on('click', (e) => {
      const { tool } = live.current;
      if (tool === 'erase') {
        const n = target(e);
        if (n) { setData('erase', []); live.current.onErase(n.line, n.seg); }
      }
      if (tool !== 'pan' || live.current.compare) return;
      // a linha do trajeto, para mudar a largura. Símbolo em cima dela vale mais
      const near = live.current.onLine && nearest(live.current.route, [e.lngLat.lng, e.lngLat.lat]);
      if (near && pixels(near.point, [e.lngLat.lng, e.lngLat.lat]) < LINE_REACH && !m.queryRenderedFeatures(e.point, { layers: ['icon-pin'] }).length) return live.current.onLine!(near.line);
      live.current.onSelect(pick(e.point));
    });
    m.on('mousemove', (e) => {
      const t = tip.current!, { tool, route, items } = live.current;
      if (tool === 'erase') {
        const n = target(e);
        m.getCanvas().style.cursor = n ? 'pointer' : '';
        setData('erase', n ? lines([[route[n.line][n.seg], route[n.line][n.seg + 1]]]) : []);
      }
      if (tool !== 'pan') return;
      const id = pick(e.point);
      const place = live.current.places.find((p) => p.id === id);
      const side = other.current;
      const seen = side && live.current.compare && e.originalEvent.clientX > cutAt.current ? live.current.compare.items : items;
      const title = place ? [place.name, placeType(place.type).name].filter(Boolean).join(' · ') : seen.find((i) => i.field.id === id)?.title;
      m.getCanvas().style.cursor = title ? 'pointer' : '';
      t.hidden = !title;
      if (title) {
        t.textContent = title;
        t.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
      }
    });
    m.on('mouseout', () => { tip.current!.hidden = true; });
    m.on('moveend', plantsNow);

    return () => { stopSwap(); clearInterval(recheck); clearTimeout(noKey); removeEventListener('online', again); sketch.current?.stop(); sketch.current = null; m.remove(); map.current = null; };
  }, []);

  /** As máquinas deslizam até a posição nova, em vez de pular. */
  const crewAt = useRef(new Map<string, Position>()), sliding = useRef(0);
  function glide(next: Feature[]) {
    cancelAnimationFrame(sliding.current);
    const from = new Map(crewAt.current), start = performance.now(), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const draw = (t: number) => {
      const at = new Map<string, Position>();
      setData('crew', next.map((f) => {
        const id = String(f.properties?.id), to = (f.geometry as { coordinates: Position }).coordinates, a = from.get(id) ?? to, p = [a[0] + (to[0] - a[0]) * t, a[1] + (to[1] - a[1]) * t];
        at.set(id, p);
        return { ...f, geometry: { type: 'Point' as const, coordinates: p } };
      }));
      crewAt.current = at;
    };
    const moves = !still && next.some((f) => { const a = from.get(String(f.properties?.id)), to = (f.geometry as { coordinates: Position }).coordinates; return a && (a[0] !== to[0] || a[1] !== to[1]); });
    if (!moves) return draw(1);
    const turn = (now: number) => { const t = Math.min(1, (now - start) / 2500); draw(t); if (t < 1) sliding.current = requestAnimationFrame(turn); };
    sliding.current = requestAnimationFrame(turn);
  }

  function syncWork() {
    const { tool, work } = live.current;
    // a pintura do serviço cobriria a foto de quem está desenhando
    setData('work', (tool === 'draw' || tool === 'zone' ? [] : work ?? []).map(cutter.current.wood.paint));
    glide(live.current.crew ?? []);
  }
  useEffect(syncWork, [props.work, props.crew, props.places, props.tool, props.selectedId]);
  useEffect(syncFields, [props.items, props.selectedId, props.tool, props.opacity, props.names, props.places, props.route, props.widths, props.thins, props.lineOn, props.guide, props.sun, props.compare, props.ground, props.rows, props.numbered]);
  // segundo mapa, preso ao primeiro, para comparar duas safras
  const comparing = !!props.compare;
  useEffect(() => {
    const m = map.current;
    if (!comparing || !m?.getSource('fields')) return;
    const host = Object.assign(document.createElement('div'), { className: 'map-other' });
    box.current!.insertBefore(host, box.current!.querySelector('.maplibregl-control-container'));
    const view = () => ({ center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() });
    const second = new maplibregl.Map({ container: host, style: m.getStyle(), interactive: false, attributionControl: false, maxZoom: 20, maxPitch: 70, ...view() });
    other.current = { map: second, host };
    host.style.clipPath = `inset(0 0 0 ${cut}%)`;
    second.once('style.load', () => { loadImages(second).catch(() => {}); second.setFilter('selected', ['==', ['get', 'id'], '']); syncFields(); });
    const follow = () => second.jumpTo(view());
    m.on('move', follow);
    return () => { m.off('move', follow); other.current = null; second.remove(); host.remove(); };
  }, [comparing]);
  const cutAt = useRef(0);
  useEffect(() => {
    const r = box.current!.getBoundingClientRect();
    cutAt.current = r.left + (r.width * cut) / 100;
    if (other.current) other.current.host.style.clipPath = `inset(0 0 0 ${cut}%)`;
  }, [cut, comparing]);
  const slide = (e: PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    setCut(Math.min(96, Math.max(4, ((e.clientX - r.left) / r.width) * 100)));
  };
  const nudge = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -4 : e.key === 'ArrowRight' ? 4 : 0;
    if (by) { e.preventDefault(); setCut((c) => Math.min(96, Math.max(4, c + by))); }
  };
  useEffect(() => { setData('track', props.track.length > 1 ? lines([props.track]) : []); }, [props.track]);
  useEffect(syncTool, [props.tool, props.placing, props.tool === 'edit' ? props.selectedId : null]);

  return (
    <div className="map">
      <div ref={box} className="map-canvas" />
      {dark && <NoMap />}
      {props.compare && <>
        <span className="cut-name">{props.compare.left}</span><span className="cut-name right">{props.compare.right}</span>
        <div className="cut" style={{ left: `${cut}%` }} role="slider" tabIndex={0} aria-label="Divisória entre as safras" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cut)}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={slide} onKeyDown={nudge}><i><Icon name="back" /><Icon name="next" /></i></div>
      </>}
      <div ref={tip} className="tip" hidden />
    </div>
  );
}

/** Navegador com a aceleração de vídeo desligada: explica como ligar, e o resto do aplicativo segue funcionando. */
function NoMap() {
  const ua = navigator.userAgent, name = /OPR\//.test(ua) ? 'Opera' : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : 'navegador', phone = /Android|iPhone|iPad/.test(ua);
  return <div className="no-map" role="alert"><div>
    <h2>O mapa não abre neste {phone ? 'aparelho' : 'navegador'}</h2>
    {phone ? <p>Atualize o Android System WebView e o Chrome na loja de aplicativos, e abra de novo.</p> : <><p>A aceleração de vídeo do {name} está desligada, ou parou de funcionar. Para ligar:</p>
      <ol><li>Abra as <b>Configurações</b> do {name}{name === 'Opera' ? ' (Alt+P)' : ''}.</li><li>Procure por <b>aceleração</b>.</li><li>Ligue <b>{name === 'Firefox' ? 'Usar aceleração de hardware quando disponível' : 'Usar aceleração gráfica quando disponível'}</b>.</li><li>Feche o {name} inteiro e abra de novo.</li></ol>
      <p>Se já estava ligada, reinicie o computador ou abra em outro navegador.</p></>}
    <p>Enquanto isso, ordens, pastas, custos e relatórios continuam funcionando no menu.</p>
    <button className="primary" onClick={() => location.reload()}>Tentar de novo</button>
  </div></div>;
}
