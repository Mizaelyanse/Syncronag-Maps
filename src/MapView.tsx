import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { TerraDraw, TerraDrawLineStringMode, TerraDrawPolygonMode, TerraDrawSelectMode, type SnapToCustom } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import type { FeatureCollection, LineString, Polygon, Position } from 'geojson';
import type { Field, Tool } from './types';
import { boundsOf, labelPoint } from './geo';

maplibregl.setWorkerUrl(workerUrl);

export type MapField = { field: Field; color: string; title: string; dim: boolean };
export type MapHandle = {
  fit: (fields: Field[]) => void;
  goTo: (center: [number, number], zoom: number) => void;
  /** Contorno atual durante a edição. */
  edited: () => Polygon | null;
};

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const tiles = (service: string) => `${ESRI}/${service}/MapServer/tile/{z}/{y}/{x}?blankTile=false`;
const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };

const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  projection: { type: 'globe' },
  sources: {
    sat: { type: 'raster', tiles: [tiles('World_Imagery')], tileSize: 256, maxzoom: 19, attribution: 'Imagens: Esri, Maxar, Earthstar Geographics' },
    roads: { type: 'raster', tiles: [tiles('Reference/World_Transportation')], tileSize: 256, maxzoom: 19 },
    places: { type: 'raster', tiles: [tiles('Reference/World_Boundaries_and_Places')], tileSize: 256, maxzoom: 19 },
    fields: { type: 'geojson', data: empty },
    labels: { type: 'geojson', data: empty },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#10130f' } },
    { id: 'sat', type: 'raster', source: 'sat' },
    { id: 'fill', type: 'fill', source: 'fields', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.8 } },
    { id: 'line', type: 'line', source: 'fields', layout: { 'line-join': 'round' }, paint: { 'line-color': '#fffdf7', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 2.2], 'line-opacity': ['case', ['get', 'dim'], 0.35, 0.95] } },
    { id: 'roads', type: 'raster', source: 'roads' },
    { id: 'places', type: 'raster', source: 'places' },
    { id: 'selected', type: 'line', source: 'fields', filter: ['==', ['get', 'id'], ''], layout: { 'line-join': 'round' }, paint: { 'line-color': '#ff7a00', 'line-width': 5 } },
    {
      id: 'number', type: 'symbol', source: 'labels', minzoom: 9.5,
      layout: { 'text-field': ['get', 'number'], 'text-font': ['Arial Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12, 15, 24], 'text-allow-overlap': true },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(25,18,12,.85)', 'text-halo-width': 1.8, 'text-opacity': ['case', ['get', 'dim'], 0.4, 1] },
    },
  ],
};

type Props = {
  ref: Ref<MapHandle>;
  items: MapField[];
  selectedId: string | null;
  tool: Tool;
  opacity: number;
  places: boolean;
  onSelect: (id: string | null) => void;
  onDraw: (g: Polygon) => void;
  onSplit: (l: LineString) => void;
  onCancel: () => void;
};

export function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map>(null);
  const draw = useRef<TerraDraw>(null);
  const live = useRef(props);
  live.current = props;

  const editedPolygon = () => (draw.current?.getSnapshot().find((f) => f.geometry.type === 'Polygon')?.geometry as Polygon) ?? null;

  useImperativeHandle(props.ref, () => ({
    fit: (fields) => {
      const b = boundsOf(fields);
      if (b) map.current?.fitBounds(b, { padding: 56, maxZoom: 16, duration: 900 });
    },
    goTo: (center, zoom) => map.current?.flyTo({ center, zoom }),
    edited: editedPolygon,
  }), []);

  function syncFields() {
    const m = map.current;
    if (!m?.getSource('fields')) return;
    const { items, tool, selectedId, opacity, places } = live.current;
    // durante a edição o talhão é desenhado pelo Terra Draw
    const shown = items.filter((i) => !(tool === 'edit' && i.field.id === selectedId));
    const props = (i: MapField) => ({ id: i.field.id, number: i.field.number, color: i.color, dim: i.dim });
    (m.getSource('fields') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: shown.map((i) => ({ type: 'Feature', properties: props(i), geometry: i.field.geometry })) });
    (m.getSource('labels') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: shown.map((i) => ({ type: 'Feature', properties: props(i), geometry: { type: 'Point', coordinates: labelPoint(i.field.geometry) } })) });
    m.setFilter('selected', ['==', ['get', 'id'], selectedId ?? '']);
    m.setPaintProperty('fill', 'fill-opacity', ['case', ['get', 'dim'], opacity * 0.12, opacity]);
    for (const id of ['roads', 'places']) m.setLayoutProperty(id, 'visibility', places ? 'visible' : 'none');
  }

  function syncTool() {
    const d = draw.current;
    if (!d?.enabled) return;
    const { tool, items, selectedId } = live.current;
    d.setMode('static');
    d.clear();
    if (tool === 'draw') d.setMode('polygon');
    if (tool === 'split') d.setMode('linestring');
    if (tool === 'edit') {
      const field = items.find((i) => i.field.id === selectedId)?.field;
      if (!field) return;
      const [res] = d.addFeatures([{ type: 'Feature', properties: { mode: 'polygon' }, geometry: { type: 'Polygon', coordinates: [field.geometry.coordinates[0]] } }]);
      if (!res?.valid || res.id === undefined) return live.current.onCancel();
      d.setMode('select');
      d.selectFeature(res.id);
    }
  }

  useEffect(() => {
    const m = new maplibregl.Map({
      container: box.current!, style: STYLE, maxZoom: 20, maxPitch: 70, attributionControl: { compact: true },
      bounds: boundsOf(live.current.items.map((i) => i.field)) ?? [-61, -28, -44, -8], fitBoundsOptions: { padding: 56 },
    });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'bottom-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    // gruda nos vértices dos talhões vizinhos, para divisas sem fresta
    const toCustom: SnapToCustom = (e, ctx) => {
      let best: Position | undefined, min = 14;
      for (const { field } of live.current.items) {
        if (live.current.tool === 'edit' && field.id === live.current.selectedId) continue;
        for (const p of field.geometry.coordinates[0]) {
          const s = ctx.project(p[0], p[1]);
          const dist = Math.hypot(s.x - e.containerX, s.y - e.containerY);
          if (dist < min) { min = dist; best = p; }
        }
      }
      return best;
    };

    m.once('style.load', () => {
      const d = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map: m }),
        modes: [
          new TerraDrawPolygonMode({
            snapping: { toCustom },
            styles: { fillColor: '#ff7a00', fillOpacity: 0.35, outlineColor: '#ffffff', outlineWidth: 3, closingPointColor: '#ff7a00', closingPointWidth: 7, closingPointOutlineColor: '#ffffff', closingPointOutlineWidth: 2 },
          }),
          new TerraDrawLineStringMode({ styles: { lineStringColor: '#ffffff', lineStringWidth: 4, closingPointColor: '#ff7a00', closingPointWidth: 7 } }),
          new TerraDrawSelectMode({
            flags: { polygon: { feature: { draggable: false, coordinates: { midpoints: true, draggable: true, deletable: true, snappable: { toCustom } } } } },
            allowManualDeselection: false,
            styles: { selectedPolygonColor: '#ff7a00', selectedPolygonFillOpacity: 0.35, selectedPolygonOutlineColor: '#ffffff', selectedPolygonOutlineWidth: 3, selectionPointColor: '#ff7a00', selectionPointWidth: 7, selectionPointOutlineColor: '#ffffff', selectionPointOutlineWidth: 2, midPointColor: '#ffffff', midPointWidth: 5, midPointOutlineColor: '#ff7a00', midPointOutlineWidth: 2 },
          }),
        ],
      });
      d.start();
      d.on('finish', (id, ctx) => {
        if (ctx.action !== 'draw') return;
        const g = d.getSnapshotFeature(id)?.geometry;
        // o Terra Draw ainda está encerrando o desenho neste ponto
        setTimeout(() => {
          if (g?.type === 'Polygon') live.current.onDraw(g);
          if (g?.type === 'LineString') live.current.onSplit(g);
        });
      });
      draw.current = d;
      syncFields();
      syncTool();
    });

    m.on('click', (e) => {
      if (live.current.tool !== 'pan') return;
      const hit = m.queryRenderedFeatures(e.point, { layers: ['fill'] })[0];
      live.current.onSelect((hit?.properties.id as string) ?? null);
    });
    m.on('mousemove', (e) => {
      const t = tip.current!;
      const hit = live.current.tool === 'pan' && m.getLayer('fill') ? m.queryRenderedFeatures(e.point, { layers: ['fill'] })[0] : undefined;
      const item = hit && live.current.items.find((i) => i.field.id === hit.properties.id);
      if (live.current.tool === 'pan') m.getCanvas().style.cursor = item ? 'pointer' : '';
      t.hidden = !item;
      if (item) {
        t.textContent = item.title;
        t.style.transform = `translate(${e.point.x + 14}px, ${e.point.y + 14}px)`;
      }
    });
    m.on('mouseout', () => { tip.current!.hidden = true; });

    return () => { draw.current?.stop(); draw.current = null; m.remove(); };
  }, []);

  useEffect(syncFields, [props.items, props.selectedId, props.tool, props.opacity, props.places]);
  useEffect(syncTool, [props.tool, props.tool === 'edit' ? props.selectedId : null]);

  return (
    <div className="map">
      <div ref={box} className="map-canvas" />
      <div ref={tip} className="tip" hidden />
    </div>
  );
}
