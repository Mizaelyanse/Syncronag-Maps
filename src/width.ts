import type { Position } from 'geojson';
import { nearest } from './route';
import type { Farm, Path } from './types';

/** Largura de estrada de quem ainda não informou, em metros. */
export const ROAD = 4;
const at = (p: Position) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;
/** A linha é reconhecida pelas pontas: ligar outro caminho no meio dela não muda a largura. */
export const lineKey = (l: Path) => `${at(l[0])}|${at(l[l.length - 1])}`;
export const widthOf = (f: Pick<Farm, 'largura' | 'larguras'>, l: Path) => f.larguras?.[lineKey(l)] ?? f.largura ?? ROAD;

/** Só a linha vermelha, sem a estrada em volta? A largura continua valendo para as mudas, a pintura e o papel. */
export const thinOf = (f: Pick<Farm, 'soLinha' | 'soLinhas'>, l: Path) => f.soLinhas?.[lineKey(l)] ?? !!f.soLinha;

/** Meio de uma linha, no segmento do meio. */
const middle = (l: Path): Position => { const i = Math.floor((l.length - 1) / 2), a = l[i], b = l[i + 1] ?? a; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
/** Troca o trajeto sem perder as larguras: o pedaço que sobrou de uma linha continua com a dela. */
export function withRoute(f: Farm, route: Path[]): Farm {
  const old = f.route ?? [];
  const carry = <T,>(from?: Record<string, T>) => {
    const out: Record<string, T> = {};
    if (from) for (const l of route) {
      const own = from[lineKey(l)], n = own === undefined ? nearest(old, middle(l)) : null, w = own ?? (n && n.dist < 0.5 ? from[lineKey(old[n.line])] : undefined);
      if (w !== undefined) out[lineKey(l)] = w;
    }
    return Object.keys(out).length ? out : undefined;
  };
  return { ...f, route: route.length ? route : undefined, larguras: carry(f.larguras), soLinhas: carry(f.soLinhas) };
}
export const withWidth = (f: Farm, l: Path, m: number, thin = thinOf(f, l)): Farm => ({ ...f, larguras: { ...f.larguras, [lineKey(l)]: m }, ...(thin !== thinOf(f, l) && { soLinhas: { ...f.soLinhas, [lineKey(l)]: thin } }) });
/** Uma largura só para todas as linhas. */
export const sameWidth = (f: Farm, m: number, thin = !!f.soLinha): Farm => ({ ...f, largura: m, larguras: undefined, soLinha: thin || undefined, soLinhas: undefined });
/** "3,5" vira 3.5. Nulo: não é uma largura de estrada. */
export const readWidth = (v: string) => { const n = Number(v.trim().replace(',', '.')); return v.trim() && Number.isFinite(n) && n >= 1 && n <= 30 ? Math.round(n * 100) / 100 : null; };
