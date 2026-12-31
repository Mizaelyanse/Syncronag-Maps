import type { Polygon } from 'geojson';
import { area, difference, featureCollection, intersect, polygon } from '@turf/turf';
import { cleanPolygon } from './geo';
import type { Field } from './types';

/** Metros quadrados que ficam nos dois desenhos. */
export function shared(a: Polygon, b: Polygon): number {
  try { const x = intersect(featureCollection([polygon(a.coordinates), polygon(b.coordinates)])); return x ? area(x) : 0; } catch { return 0; }
}
/** Talhões por baixo do desenho novo. Encostar na cerca do vizinho não conta: só mais de 200 m² e mais de 2% do menor dos dois. */
export const under = (g: Polygon, fields: Field[]) => fields.map((f) => ({ f, m2: shared(g, f.geometry) })).filter((x) => x.m2 > 200 && x.m2 > 0.02 * Math.min(area(g), area(x.f.geometry))).sort((a, b) => b.m2 - a.m2);
/** O desenho sem a parte repetida. Vazio quando não sobra um talhão inteiro. */
export function trimmed(g: Polygon, fields: Field[]): Polygon | null {
  let now: Polygon = g;
  for (const f of fields) {
    try {
      const d = difference(featureCollection([polygon(now.coordinates), polygon(f.geometry.coordinates)])); if (!d) return null;
      if (d.geometry.type === 'Polygon') now = d.geometry;
      else { const parts = d.geometry.coordinates.map((c): Polygon => ({ type: 'Polygon', coordinates: c })).sort((a, b) => area(b) - area(a)); if (area(parts[1]) > 0.02 * area(parts[0])) return null; now = parts[0]; }
    } catch { return null; }
  }
  const ok = cleanPolygon(now);
  return ok && area(ok) > 200 ? ok : null;
}
