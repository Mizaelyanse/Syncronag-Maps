import { isPower, powerLine } from './power';
import type { Feature, LineString, MultiPolygon, Polygon, Position } from 'geojson';
import { area, bbox, booleanPointInPolygon, centerOfMass, cleanCoords, difference, featureCollection, intersect, kinks, pointOnFeature, polygon, truncate } from '@turf/turf';
import type { Data, Field, Path, Place } from './types';

const round = <T extends Polygon>(g: T): T => truncate(g, { precision: 7, coordinates: 2 });

export const hectares = (g: Polygon) => area(g) / 10000;
export const formatHa = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' ha';

export function labelPoint(g: Polygon): Position {
  const c = centerOfMass(g);
  return (booleanPointInPolygon(c, g) ? c : pointOnFeature(g)).geometry.coordinates;
}

export function boundsOf(fields: Field[], route: Path[] = [], places: Place[] = []): [number, number, number, number] | null {
  if (!fields.length && !route.length && !places.length) return null;
  const all: Feature[] = [
    ...fields.map((f) => ({ type: 'Feature' as const, properties: {}, geometry: f.geometry })),
    ...places.map((p) => ({ type: 'Feature' as const, properties: {}, geometry: p.geometry })),
    ...route.map((coordinates) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } })),
  ];
  return bbox(featureCollection(all)) as [number, number, number, number];
}

/** Devolve o polígono limpo, ou null se o contorno cruza a si mesmo ou não tem área. */
export function cleanPolygon(g: Polygon): Polygon | null {
  try {
    const p = round(cleanCoords(g) as Polygon);
    if (p.coordinates[0].length < 4 || area(p) < 1 || kinks(p).features.length) return null;
    return p;
  } catch {
    return null;
  }
}

export function toPolygons(g: Polygon | MultiPolygon): Polygon[] {
  return g.type === 'Polygon' ? [g] : g.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
}

/** Divide um talhão por uma linha. As pontas da linha são prolongadas até sair do talhão. */
export function splitPolygon(g: Polygon, line: LineString): Polygon[] {
  const pts = line.coordinates;
  if (pts.length < 2) return [g];
  const [w, s, e, n] = bbox(g);
  const far = (e - w + n - s) * 3;
  const push = (from: Position, to: Position): Position => {
    const dx = to[0] - from[0], dy = to[1] - from[1], len = Math.hypot(dx, dy) || 1;
    return [to[0] + (dx / len) * far, to[1] + (dy / len) * far];
  };
  const start = push(pts[1], pts[0]);
  const end = push(pts[pts.length - 2], pts[pts.length - 1]);
  const dx = end[0] - start[0], dy = end[1] - start[1], len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * far * 2, ny = (dx / len) * far * 2;
  const side = polygon([[start, ...pts, end, [end[0] + nx, end[1] + ny], [start[0] + nx, start[1] + ny], start]]);
  const both = featureCollection([polygon(g.coordinates), side]);
  return [intersect(both), difference(both)]
    .flatMap((f: Feature<Polygon | MultiPolygon> | null) => (f ? toPolygons(f.geometry) : []))
    .map(round)
    .filter((p) => area(p) > 50);
}

export type Imported = { name: string; geometry: Polygon };

export function parseKml(text: string): Imported[] {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('KML inválido');
  const ring = (el: Element | null): Position[] => {
    const pts = (el?.textContent ?? '').trim().split(/\s+/).map((t) => t.split(',').slice(0, 2).map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
    if (pts.length && pts[0].join() !== pts[pts.length - 1].join()) pts.push(pts[0]);
    return pts;
  };
  return [...doc.getElementsByTagNameNS('*', 'Polygon')].flatMap((poly) => {
    const at = (tag: string) => [...poly.getElementsByTagNameNS('*', tag)].map((b) => ring(b.getElementsByTagNameNS('*', 'coordinates')[0] ?? null)).filter((r) => r.length >= 4);
    const outer = at('outerBoundaryIs')[0];
    if (!outer) return [];
    let mark: Element | null = poly;
    while (mark && mark.localName !== 'Placemark') mark = mark.parentElement;
    const name = [...(mark?.children ?? [])].find((c) => c.localName === 'name')?.textContent?.trim() ?? '';
    return [{ name, geometry: round({ type: 'Polygon', coordinates: [outer, ...at('innerBoundaryIs')] }) }];
  });
}

const isPoint = (p: Position) => p.length === 2 && p.every(Number.isFinite);

/** Linhas de um KML ou GPX, para o trajeto. */
export function parseLines(text: string): Path[] {
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('arquivo inválido');
  const all = (el: Document | Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)];
  const kml = all(doc, 'LineString').map((l) => (all(l, 'coordinates')[0]?.textContent ?? '').trim().split(/\s+/).map((t) => t.split(',').slice(0, 2).map(Number)));
  const tracks = all(doc, 'Track').map((t) => all(t, 'coord').map((c) => (c.textContent ?? '').trim().split(/\s+/).slice(0, 2).map(Number)));
  const at = (p: Element) => [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))];
  const gpx = [...all(doc, 'trkseg').map((s) => all(s, 'trkpt').map(at)), ...all(doc, 'rte').map((s) => all(s, 'rtept').map(at))];
  return [...kml, ...tracks, ...gpx].map((l) => l.filter(isPoint)).filter((l) => l.length > 1);
}

export function geoJsonLines(json: any): Path[] {
  const features: any[] = json?.type === 'FeatureCollection' ? json.features : json?.type === 'Feature' ? [json] : [];
  return features.flatMap((f) => (f?.geometry?.type === 'LineString' ? [f.geometry.coordinates] : f?.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : []))
    .map((l: Position[]) => l.map((p) => p.slice(0, 2)).filter(isPoint)).filter((l: Path) => l.length > 1);
}

export function parseGeoJson(json: any): Imported[] {
  const features: any[] = json?.type === 'FeatureCollection' ? json.features : json?.type === 'Feature' ? [json] : [];
  return features.flatMap((f) => {
    if (!['Polygon', 'MultiPolygon'].includes(f?.geometry?.type)) return [];
    const p = f.properties ?? {};
    const name = String(p.name ?? p.Name ?? p.nome ?? p.talhao ?? '').trim();
    return toPolygons(f.geometry).map((g) => ({ name, geometry: round(g) }));
  });
}

const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function toKml(d: Data, fields: Field[], colorOf: (f: Field) => string, cropOf: (f: Field) => string, places: { name: string; type: string; color: string; geometry: Place['geometry'] }[]): string {
  const coords = (r: Position[]) => `<LinearRing><coordinates>${r.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates></LinearRing>`;
  const marks = fields.map((f) => {
    const c = colorOf(f).slice(1);
    const abgr = `cc${c.slice(4, 6)}${c.slice(2, 4)}${c.slice(0, 2)}`;
    const [outer, ...holes] = f.geometry.coordinates;
    return `<Placemark><name>${xml(f.number)}</name><description>${xml(`${cropOf(f)} - ${formatHa(hectares(f.geometry))}`)}</description><Style><LineStyle><color>ffffffff</color><width>2</width></LineStyle><PolyStyle><color>${abgr}</color></PolyStyle></Style><Polygon><outerBoundaryIs>${coords(outer)}</outerBoundaryIs>${holes.map((h) => `<innerBoundaryIs>${coords(h)}</innerBoundaryIs>`).join('')}</Polygon></Placemark>`;
  });
  const spots = places.map((p) => {
    const c = p.color.slice(1), bgr = c.slice(4, 6) + c.slice(2, 4) + c.slice(0, 2);
    const wire = isPower(p) ? powerLine(p.geometry as Polygon) : null, shape = wire ? `<LineString><tessellate>1</tessellate><coordinates>${coords(wire)}</coordinates></LineString>` : p.geometry.type === 'Polygon' ? `<Polygon><outerBoundaryIs>${coords(p.geometry.coordinates[0])}</outerBoundaryIs></Polygon>` : `<Point><coordinates>${p.geometry.coordinates[0]},${p.geometry.coordinates[1]},0</coordinates></Point>`;
    return `<Placemark><name>${xml(p.name)}</name><description>${xml(p.type)}</description><Style><IconStyle><color>ff${bgr}</color></IconStyle><LineStyle><color>ffffffff</color><width>2</width></LineStyle><PolyStyle>${p.type === 'Divisa da propriedade' ? '<fill>0</fill>' : `<color>66${bgr}</color>`}</PolyStyle></Style>${shape}</Placemark>`;
  });
  const farm = d.farms.find((f) => f.id === d.farmId);
  const route = (farm?.route ?? []).map((l) => `<Placemark><name>Trajeto</name><Style><LineStyle><color>ff1a1aff</color><width>4</width></LineStyle></Style><LineString><tessellate>1</tessellate>${`<coordinates>${l.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates>`}</LineString></Placemark>`);
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(farm?.name ?? 'Fazenda')}</name>${marks.join('')}${route.join('')}${spots.join('')}</Document></kml>`;
}
