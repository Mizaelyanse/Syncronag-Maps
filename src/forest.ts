import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import { difference, featureCollection, polygon } from '@turf/turf';
import { labelPoint } from './geo';
import type { Place } from './types';

type Shape = Polygon | MultiPolygon;
type Box = [number, number, number, number];
/** Árvore é mais alta que lavoura e que água: fica por cima, e o que passa por baixo dela não é desenhado. */
export const isForest = (p: Place) => p.geometry.type === 'Polygon' && (p.type === 'mata' || p.type === 'app');

const boxOf = (ring: Position[]): Box => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of ring) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); } return [w, s, e, n]; };
const touch = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Recorta pela mata. Só o desenho muda: a área do talhão e a porcentagem do serviço continuam as mesmas. */
export function forestCutter(places: Place[]) {
  const woods = places.filter(isForest).map((p) => ({ box: boxOf((p.geometry as Polygon).coordinates[0]), at: polygon((p.geometry as Polygon).coordinates) }));
  const done = new WeakMap<Position[][], Position[][][]>();
  /** O que sobra de um pedaço, já fora da mata. */
  const rest = (rings: Position[][]): Position[][][] => {
    const old = done.get(rings);
    if (old) return old;
    const box = boxOf(rings[0]);
    let out: Position[][][] = [rings];
    for (const w of woods) {
      if (!out.length || !touch(box, w.box)) continue;
      // desenho que cruza a si mesmo não tem recorte: fica inteiro, por baixo da mata
      try { out = out.flatMap((r) => { const d = difference(featureCollection([polygon(r), w.at])); return !d ? [] : d.geometry.type === 'Polygon' ? [d.geometry.coordinates] : d.geometry.coordinates; }); } catch { /* segue inteiro */ }
    }
    done.set(rings, out);
    return out;
  };
  const shape = (all: Position[][][]): Shape => (all.length === 1 ? { type: 'Polygon', coordinates: all[0] } : { type: 'MultiPolygon', coordinates: all });
  return {
    /** Nulo: está todo dentro da mata, como uma represa ou uma clareira. Esse continua aparecendo, por cima. */
    cut(g: Polygon): Shape | null { if (!woods.length) return g; const r = rest(g.coordinates); return r.length ? (r.length === 1 && r[0] === g.coordinates ? g : shape(r)) : null; },
    paint(f: Feature): Feature { return !woods.length || f.geometry.type !== 'MultiPolygon' ? f : { ...f, geometry: { type: 'MultiPolygon', coordinates: f.geometry.coordinates.flatMap(rest) } }; },
  };
}
const sizeOf = (r: Position[][]) => { let a = 0; for (let i = 1; i < r[0].length; i++) a += r[0][i - 1][0] * r[0][i][1] - r[0][i][0] * r[0][i - 1][1]; return Math.abs(a); };
/** O número vai para o maior pedaço que ficou à vista. */
export const labelOf = (g: Shape): Position => labelPoint(g.type === 'Polygon' ? g : { type: 'Polygon', coordinates: g.coordinates.reduce((a, b) => (sizeOf(b) > sizeOf(a) ? b : a)) });
