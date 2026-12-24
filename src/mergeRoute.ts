import { meters } from './route';
import type { Path } from './types';

const point = (p: Path[number]) => `${p[0]},${p[1]}`;
const keyOf = (line: Path) => line.map(point).join(' ');

/** Os cantos de `line` estão todos em `other`, na mesma ordem? */
function inside(line: Path, other: Path) {
  let i = 0;
  for (const p of other) if (i < line.length && point(p) === point(line[i])) i++;
  return i === line.length;
}

/** Duas versões da mesma linha, cada uma com cantos novos (ligações de caminhos): junta os cantos das duas. */
function join(base: Path, a: Path, b: Path): Path {
  const between = (line: Path, i: number) => {
    const from = line.findIndex((p) => point(p) === point(base[i]));
    const to = line.findIndex((p, k) => k > from && point(p) === point(base[i + 1]));
    return line.slice(from + 1, to);
  };
  const out: Path = [];
  for (let i = 0; i < base.length - 1; i++) {
    out.push(base[i]);
    const seen = new Set<string>();
    const extra = [...between(a, i), ...between(b, i)].filter((p) => !seen.has(point(p)) && seen.add(point(p)));
    out.push(...extra.sort((p, q) => meters(base[i], p) - meters(base[i], q)));
  }
  return [...out, base[base.length - 1]];
}

/**
 * Junta o trajeto mudado aqui com o mudado em outro aparelho, a partir do que os dois tinham na última sincronização.
 * O que cada um criou fica. O que um apagou sai, a não ser que o outro tenha ligado um caminho novo nele.
 */
export function mergeRoute(base: Path[], mine: Path[], theirs: Path[]): Path[] {
  const index = (route: Path[]) => new Map(route.map((l) => [keyOf(l), l]));
  const b = index(base), m = index(mine), t = index(theirs);
  const newOf = (route: Map<string, Path>) => [...route].filter(([k]) => !b.has(k)).map(([, l]) => l);
  const mineNew = newOf(m), theirsNew = newOf(t);
  const used = new Set<Path>();
  const grown = (list: Path[], line: Path) => {
    const found = line.length > 1 ? list.find((l) => !used.has(l) && l.length > line.length && point(l[0]) === point(line[0]) && point(l[l.length - 1]) === point(line[line.length - 1]) && inside(line, l)) : undefined;
    if (found) used.add(found);
    return found;
  };
  const out: Path[] = [];
  for (const [k, line] of b) {
    const mm = m.has(k) ? line : grown(mineNew, line), tt = t.has(k) ? line : grown(theirsNew, line);
    if (mm && tt) out.push(mm === line ? tt : tt === line ? mm : join(line, mm, tt));
    else if (mm && mm !== line) out.push(mm);
    else if (tt && tt !== line) out.push(tt);
  }
  for (const l of [...theirsNew, ...mineNew]) {
    // pedaço que restou de uma linha que o outro lado manteve inteira não entra em dobro
    if (used.has(l) || out.some((o) => keyOf(o) === keyOf(l) || inside(l, o))) continue;
    out.push(l);
  }
  return out;
}
