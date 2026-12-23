import type { Feature, LineString, MultiPolygon, Polygon, Position } from 'geojson';
import { area, bbox, booleanPointInPolygon, centerOfMass, cleanCoords, difference, featureCollection, intersect, kinks, pointOnFeature, polygon, truncate } from '@turf/turf';
import type { Data, Field } from './types';

const round = <T extends Polygon>(g: T): T => truncate(g, { precision: 7, coordinates: 2 });

export const hectares = (g: Polygon) => area(g) / 10000;
export const formatHa = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' ha';

export function labelPoint(g: Polygon): Position {
  const c = centerOfMass(g);
  return (booleanPointInPolygon(c, g) ? c : pointOnFeature(g)).geometry.coordinates;
}

export function boundsOf(fields: Field[]): [number, number, number, number] | null {
  if (!fields.length) return null;
  return bbox(featureCollection(fields.map((f) => ({ type: 'Feature' as const, properties: {}, geometry: f.geometry })))) as [number, number, number, number];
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

export function toKml(d: Data, fields: Field[], colorOf: (f: Field) => string, cropOf: (f: Field) => string): string {
  const coords = (r: Position[]) => `<LinearRing><coordinates>${r.map((p) => `${p[0]},${p[1]},0`).join(' ')}</coordinates></LinearRing>`;
  const marks = fields.map((f) => {
    const c = colorOf(f).slice(1);
    const abgr = `cc${c.slice(4, 6)}${c.slice(2, 4)}${c.slice(0, 2)}`;
    const [outer, ...holes] = f.geometry.coordinates;
    return `<Placemark><name>${xml(f.number)}</name><description>${xml(`${cropOf(f)} - ${formatHa(hectares(f.geometry))}`)}</description><Style><LineStyle><color>ffffffff</color><width>2</width></LineStyle><PolyStyle><color>${abgr}</color></PolyStyle></Style><Polygon><outerBoundaryIs>${coords(outer)}</outerBoundaryIs>${holes.map((h) => `<innerBoundaryIs>${coords(h)}</innerBoundaryIs>`).join('')}</Polygon></Placemark>`;
  });
  const farm = d.farms.find((f) => f.id === d.farmId)?.name ?? 'Fazenda';
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(farm)}</name>${marks.join('')}</Document></kml>`;
}
