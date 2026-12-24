import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { FeatureCollection, Position } from 'geojson';
import type { Field, Path, Tool } from './types';
import { boundsOf, labelPoint } from './geo';
import { COMPACT } from './native';
import { blocked, nearest } from './route';
import { Sketch } from './sketch';

maplibregl.setWorkerUrl(workerUrl);

export type MapField = { field: Field; color: string; title: string; dim: boolean };
export type MapHandle = {
  fit: (fields: Field[], route?: Path[]) => void;
  goTo: (center: [number, number], zoom: number) => void;
  undoPoint: () => void;
  /** Move o mapa se o talhão ficar atrás do painel de informações. */
  reveal: (field: Field) => void;
  /** Liga a bolinha azul e passa a acompanhar a posição. */
  locate: () => void;
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const tiles = (service: string) => `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
const RED = '#ff1a1a';
const round = { 'line-join': 'round', 'line-cap': 'round' } as const;
const wide = (a: number, b: number): any => ['interpolate', ['linear'], ['zoom'], 11, a, 17, b];
const role = (r: string): any => ['==', ['get', 'role'], r];

const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sources: {
    sat: { type: 'raster', tiles: [tiles('World_Imagery')], tileSize: 256, maxzoom: 19, attribution: 'Imagens: Esri, Maxar, Earthstar Geographics' },
    roads: { type: 'raster', tiles: [tiles('Reference/World_Transportation')], tileSize: 256, maxzoom: 19 },
    places: { type: 'raster', tiles: [tiles('Reference/World_Boundaries_and_Places')], tileSize: 256, maxzoom: 19 },
    fields: { type: 'geojson', data: empty },
    labels: { type: 'geojson', data: empty },
    route: { type: 'geojson', data: empty },
    guide: { type: 'geojson', data: empty },
    track: { type: 'geojson', data: empty },
    erase: { type: 'geojson', data: empty },
    sketch: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#10130f' } },
    { id: 'sat', type: 'raster', source: 'sat' },
    { id: 'fill', type: 'fill', source: 'fields', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.8 } },
    { id: 'line', type: 'line', source: 'fields', layout: round, paint: { 'line-color': '#fffdf7', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 2.2], 'line-opacity': ['case', ['get', 'dim'], 0.35, 0.95] } },
    { id: 'roads', type: 'raster', source: 'roads' },
    { id: 'places', type: 'raster', source: 'places' },
    { id: 'selected', type: 'line', source: 'fields', filter: ['==', ['get', 'id'], ''], layout: round, paint: { 'line-color': '#ff7a00', 'line-width': 5 } },
    // borda clara fina: o vermelho se perde sobre terra vermelha
    { id: 'route-edge', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#fff', 'line-width': wide(3, 8), 'line-opacity': 0.75 } },
    { id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': RED, 'line-width': wide(2, 5) } },
    { id: 'guide-edge', type: 'line', source: 'guide', layout: round, paint: { 'line-color': '#fff', 'line-width': wide(7, 14) } },
    { id: 'guide', type: 'line', source: 'guide', layout: round, paint: { 'line-color': RED, 'line-width': wide(5, 10) } },
    { id: 'track-edge', type: 'line', source: 'track', layout: round, paint: { 'line-color': '#fff', 'line-width': wide(6, 10) } },
    { id: 'track', type: 'line', source: 'track', layout: round, paint: { 'line-color': RED, 'line-width': wide(4, 6) } },
    { id: 'erase', type: 'line', source: 'erase', layout: round, paint: { 'line-color': '#ffd400', 'line-width': wide(6, 11) } },
    {
      id: 'number', type: 'symbol', source: 'labels', minzoom: 9.5,
      layout: { 'text-field': ['get', 'number'], 'text-font': ['Arial Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12, 15, 24], 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(25,18,12,.85)', 'text-halo-width': 1.8, 'text-opacity': ['case', ['get', 'dim'], 0.4, 1] },
    },
    { id: 'sk-fill', type: 'fill', source: 'sketch', filter: role('fill'), paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.3 } },
    { id: 'sk-edge', type: 'line', source: 'sketch', filter: role('line'), layout: round, paint: { 'line-color': '#fff', 'line-width': 5 } },
    { id: 'sk-line', type: 'line', source: 'sketch', filter: role('line'), layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } },
    { id: 'sk-next', type: 'line', source: 'sketch', filter: role('next'), paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [2, 2] } },
    { id: 'sk-middle', type: 'circle', source: 'sketch', filter: role('middle'), paint: { 'circle-radius': 4.5, 'circle-color': '#fff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 2 } },
    { id: 'sk-point', type: 'circle', source: 'sketch', filter: role('point'), paint: { 'circle-radius': 6.5, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
  ],
};

type Props = {
  ref: Ref<MapHandle>;
  items: MapField[];
  route: Path[];
  /** Percurso sendo gravado agora. */
  track: Path;
  guide: Path | null;
  selectedId: string | null;
  tool: Tool;
  opacity: number;
  places: boolean;
  onSelect: (id: string | null) => void;
  /** Pontos do desenho em andamento, que só é salvo pelo botão. */
  onPoints: (points: Position[]) => void;
  onErase: (line: number, seg: number) => void;
  onPosition: (p: Position | null) => void;
  onNotice: (text: string) => void;
};

export function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map>(null);
  const gps = useRef<maplibregl.GeolocateControl>(null);
  const following = useRef(false);
  const sketch = useRef<Sketch>(null);
  const live = useRef(props);
  live.current = props;

  /** Parte do mapa coberta pelo painel do celular: embaixo com a tela em pé, à direita com ela deitada. */
  function covered() {
    const panel = document.querySelector('aside.open'), size = box.current!.getBoundingClientRect();
    if (!panel || !matchMedia(COMPACT).matches) return { bottom: 0, right: 0 };
    const p = panel.getBoundingClientRect();
    return p.width > size.width * 0.9 ? { bottom: Math.min(p.height, size.height * 0.7), right: 0 } : { bottom: 0, right: p.width };
  }
  // espera a tela atualizar para medir o painel já aberto ou fechado
  const soon = (fn: () => void) => { setTimeout(() => { if (map.current) fn(); }, 60); };

  useImperativeHandle(props.ref, () => ({
    fit: (fields, route = []) => soon(() => {
      const b = boundsOf(fields, route), c = covered();
      const edge = matchMedia(COMPACT).matches ? 34 : 56;
      if (b) map.current!.fitBounds(b, { padding: { top: edge, left: edge, bottom: edge + c.bottom, right: edge + c.right }, maxZoom: 16, duration: 900 });
    }),
    reveal: (field) => soon(() => {
      const m = map.current!, c = covered(), size = box.current!.getBoundingClientRect();
      const p = m.project(labelPoint(field.geometry) as [number, number]);
      const w = size.width - c.right, h = size.height - c.bottom;
      if (p.x > w - 40 || p.y > h - 40) m.panBy([c.right ? p.x - w / 2 : 0, c.bottom ? p.y - h / 2 : 0], { duration: 400 });
    }),
    goTo: (center, zoom) => map.current?.flyTo({ center, zoom }),
    undoPoint: () => sketch.current?.undo(),
    // acionar de novo com o acompanhamento ligado o desligaria
    locate: () => { if (!following.current) gps.current?.trigger(); },
  }), []);

  const setData = (id: string, features: FeatureCollection['features']) => (map.current?.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features });
  const lines = (paths: Path[]): FeatureCollection['features'] => paths.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } }));

  function syncFields() {
    const m = map.current;
    if (!m?.getSource('fields')) return;
    const { items, tool, selectedId, opacity, places, route, guide } = live.current;
    // ao criar um talhão some tudo o que já existe; ao ajustar, some só o que está em edição
    const shown = tool === 'draw' ? [] : items.filter((i) => !(tool === 'edit' && i.field.id === selectedId));
    const p = (i: MapField) => ({ id: i.field.id, number: i.field.number, color: i.color, dim: i.dim });
    setData('fields', shown.map((i) => ({ type: 'Feature', properties: p(i), geometry: i.field.geometry })));
    setData('labels', shown.map((i) => ({ type: 'Feature', properties: p(i), geometry: { type: 'Point', coordinates: labelPoint(i.field.geometry) } })));
    setData('route', tool === 'draw' ? [] : lines(route));
    setData('guide', guide && guide.length > 1 ? lines([guide]) : []);
    if (tool !== 'erase') setData('erase', []);
    const strength = tool === 'route' || tool === 'erase' ? opacity * 0.35 : opacity;
    m.setFilter('selected', ['==', ['get', 'id'], selectedId ?? '']);
    m.setPaintProperty('fill', 'fill-opacity', ['case', ['get', 'dim'], strength * 0.12, strength]);
    for (const id of ['roads', 'places']) m.setLayoutProperty(id, 'visibility', places ? 'visible' : 'none');
  }

  const pixels = (a: Position, b: Position) => {
    const s = map.current!.project(a as [number, number]), t = map.current!.project(b as [number, number]);
    return Math.hypot(s.x - t.x, s.y - t.y);
  };

  /** Regras do trajeto: começa e se liga em cima da linha existente, sem cruzar nada. */
  function acceptRoute(p: Position, points: Position[]): Position | null {
    const { route, onNotice } = live.current;
    const n = nearest(route, p);
    const at = n && pixels(n.point, p) < 14 ? n.point : p;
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
    const { tool, items, selectedId } = live.current;
    live.current.onPoints([]);
    tip.current!.hidden = true;
    m.getCanvas().style.cursor = '';
    const onChange = (points: Position[]) => live.current.onPoints(points);
    if (tool === 'draw') sketch.current = new Sketch(m, { shape: 'polygon', color: '#ff7a00', points: [], append: true, drag: true, onChange });
    if (tool === 'split') sketch.current = new Sketch(m, { shape: 'line', color: '#ff7a00', points: [], append: true, drag: true, onChange });
    if (tool === 'route') sketch.current = new Sketch(m, { shape: 'line', color: RED, points: [], append: true, drag: false, accept: acceptRoute, onChange });
    if (tool === 'edit') {
      const field = items.find((i) => i.field.id === selectedId)?.field;
      if (!field) return;
      const points = field.geometry.coordinates[0].slice(0, -1);
      sketch.current = new Sketch(m, { shape: 'polygon', color: '#ff7a00', points, append: false, drag: true, onChange });
      onChange(points);
    }
  }

  useEffect(() => {
    const { items, route } = live.current;
    const m = new maplibregl.Map({
      container: box.current!, style: STYLE, maxZoom: 20, maxPitch: 70, attributionControl: false,
      bounds: boundsOf(items.map((i) => i.field), route) ?? [-61, -28, -44, -8], fitBoundsOptions: { padding: 56 },
    });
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

    m.once('style.load', () => {
      syncFields();
      syncTool();
      const { track } = live.current;
      if (track.length > 1) setData('track', lines([track]));
    });

    const target = (e: maplibregl.MapMouseEvent) => {
      const p: Position = [e.lngLat.lng, e.lngLat.lat];
      const n = nearest(live.current.route, p);
      return n && pixels(n.point, p) < 14 ? n : null;
    };
    m.on('click', (e) => {
      const { tool } = live.current;
      if (tool === 'erase') {
        const n = target(e);
        if (n) { setData('erase', []); live.current.onErase(n.line, n.seg); }
      }
      if (tool !== 'pan') return;
      const hit = m.queryRenderedFeatures(e.point, { layers: ['fill'] })[0];
      live.current.onSelect((hit?.properties.id as string) ?? null);
    });
    m.on('mousemove', (e) => {
      const t = tip.current!, { tool, route, items } = live.current;
      if (tool === 'erase') {
        const n = target(e);
        m.getCanvas().style.cursor = n ? 'pointer' : '';
        setData('erase', n ? lines([[route[n.line][n.seg], route[n.line][n.seg + 1]]]) : []);
      }
      if (tool !== 'pan') return;
      const hit = m.getLayer('fill') ? m.queryRenderedFeatures(e.point, { layers: ['fill'] })[0] : undefined;
      const item = hit && items.find((i) => i.field.id === hit.properties.id);
      m.getCanvas().style.cursor = item ? 'pointer' : '';
      t.hidden = !item;
      if (item) {
        t.textContent = item.title;
        t.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
      }
    });
    m.on('mouseout', () => { tip.current!.hidden = true; });

    return () => { sketch.current?.stop(); sketch.current = null; m.remove(); };
  }, []);

  useEffect(syncFields, [props.items, props.selectedId, props.tool, props.opacity, props.places, props.route, props.guide]);
  useEffect(() => { setData('track', props.track.length > 1 ? lines([props.track]) : []); }, [props.track]);
  useEffect(syncTool, [props.tool, props.tool === 'edit' ? props.selectedId : null]);

  return (
    <div className="map">
      <div ref={box} className="map-canvas" />
      <div ref={tip} className="tip" hidden />
    </div>
  );
}

