import type { Polygon, Position } from 'geojson';
import { geoJsonLines, parseGeoJson, parseKml, parseLines, type Imported } from './geo';
import { meters } from './route';
import type { Path } from './types';

/** O que o aplicativo sabe ler de mapa. */
export const MAP_FILES = '.kml,.kmz,.gpx,.json,.geojson';

/** KMZ é um KML compactado: tira de dentro dele o primeiro arquivo de mapa. */
export async function unzipKml(buf: ArrayBuffer): Promise<string> {
  const v = new DataView(buf), bytes = new Uint8Array(buf), text = new TextDecoder();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('arquivo compactado inválido');
  let at = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0 && v.getUint32(at, true) === 0x02014b50; n--) {
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), len = v.getUint16(at + 28, true), name = text.decode(bytes.subarray(at + 46, at + 46 + len)), from = v.getUint32(at + 42, true);
    if (/\.kml$/i.test(name)) {
      const start = from + 30 + v.getUint16(from + 26, true) + v.getUint16(from + 28, true), body = bytes.slice(start, start + size);
      if (how === 0) return text.decode(body);
      if (how !== 8) break;
      return new Response(new Blob([body]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error('não há mapa dentro do arquivo');
}

export type MapFile = { found: Imported[]; lines: Path[]; /** O conteúdo, quando não é KML nem GPX: pode ser a cópia de segurança do aplicativo. */ json?: unknown };
export async function readMapFile(f: File): Promise<MapFile> {
  if (/\.(kml|kmz|gpx)$/i.test(f.name)) {
    const text = /\.kmz$/i.test(f.name) ? await unzipKml(await f.arrayBuffer()) : await f.text();
    return { found: parseKml(text), lines: parseLines(text) };
  }
  const json = JSON.parse(await f.text());
  return { found: parseGeoJson(json), lines: geoJsonLines(json), json };
}

/** Contorno fechado feito de uma linha: quem caminhou em volta da fazenda gravou uma linha, e não um polígono. */
export function closeLine(l: Path): Polygon | null {
  if (l.length < 4) return null;
  const a = l[0], b = l[l.length - 1], turn = l.reduce((s, p, i) => (i ? s + meters(l[i - 1], p) : 0), 0);
  // um caminho aberto não é divisa: as pontas têm de quase se encontrar
  if (meters(a, b) > Math.max(30, turn * 0.05)) return null;
  const ring: Position[] = a[0] === b[0] && a[1] === b[1] ? l : [...l, a];
  return ring.length >= 4 ? { type: 'Polygon', coordinates: [ring] } : null;
}
