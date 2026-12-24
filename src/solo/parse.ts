/** Lê a tabela de um laudo de solo a partir dos textos do PDF e de onde cada um está na página. Não depende do laboratório. */
export type Piece = { s: string; x: number; y: number; w: number };
/** Sempre nas unidades do Sistema IAC: mmolc/dm³ nas bases, mg/dm³ em P, S e micros, g/dm³ na matéria orgânica, g/kg na textura. */
export const KEYS = ['ph', 'mo', 'p', 'pMeh', 's', 'k', 'ca', 'mg', 'na', 'al', 'hal', 'sb', 'ctc', 'v', 'm', 'b', 'cu', 'fe', 'mn', 'zn', 'areia', 'silte', 'argila'] as const;
export type Key = (typeof KEYS)[number];
export type Values = Partial<Record<Key, number>>;
export type Sample = { codigo: string; descricao: string; ponto: string; cultura: string; de: number | null; ate: number | null; valores: Values; /** O laboratório só informou "menor que". */ abaixo: Key[] };
export type Report = { laboratorio: string; numero: string; data: string; amostras: Sample[] };

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const NAMES: Record<string, Key> = {
  ph: 'ph', cacl2: 'ph', cacl: 'ph', phcacl2: 'ph', phcacl: 'ph', mo: 'mo', materiaorganica: 'mo', p: 'p', pres: 'p', presina: 'p', fosforo: 'p', pmeh: 'pMeh', pmehlich: 'pMeh', pmehlich1: 'pMeh', pmel: 'pMeh',
  s: 's', sso4: 's', so4: 's', enxofre: 's', k: 'k', kres: 'k', kresina: 'k', potassio: 'k', ca: 'ca', calcio: 'ca', mg: 'mg', magnesio: 'mg', na: 'na', sodio: 'na', al: 'al', aluminio: 'al',
  'h+al': 'hal', sb: 'sb', ctc: 'ctc', ctcph7: 'ctc', v: 'v', 'v%': 'v', m: 'm', 'm%': 'm', b: 'b', boro: 'b', cu: 'cu', cobre: 'cu', fe: 'fe', ferro: 'fe', mn: 'mn', manganes: 'mn', zn: 'zn', zinco: 'zn',
  areia: 'areia', areiatotal: 'areia', silte: 'silte', argila: 'argila',
};
const known = (s: string): Key | undefined => {
  const t = s.trim();
  if (t === 'T') return 'ctc';
  if (t === 't') return undefined;
  return NAMES[plain(t).replace(/[^a-z0-9+%/]/g, '')];
};
const number = (s: string) => {
  const t = s.trim();
  // nenhum resultado é negativo: "-3" é o expoente da unidade
  if (!/^[<>]?\s*\d[\d.,]*%?$/.test(t)) return null;
  const n = t.replace(/[<>%\s]/g, '');
  return +(n.includes(',') ? n.replace(/\./g, '').replace(',', '.') : n);
};
const value = (s: string) => number(s) !== null || /^(n\.?\s?[sd]\.?|-+|ns|nd)$/i.test(s.trim());
const mid = (p: Piece) => p.x + p.w / 2;

/** Alguns PDFs trazem a linha inteira num texto só: separa pelo lugar de cada palavra. */
function split(p: Piece): Piece[] {
  const words = [...p.s.matchAll(/\S+/g)];
  if (words.length < 2 || !(words.every((w) => value(w[0])) || (words.length > 3 && words.every((w) => known(w[0]) || value(w[0]))))) return [p];
  const each = p.w / p.s.length;
  return words.map((w) => ({ s: w[0], x: p.x + w.index * each, y: p.y, w: w[0].length * each }));
}

function rows(pieces: Piece[]): Piece[][] {
  const out: Piece[][] = [];
  for (const p of pieces.filter((x) => x.s.trim()).flatMap(split).sort((a, b) => b.y - a.y)) {
    const last = out.at(-1);
    if (last && last[0].y - p.y <= 3) last.push(p);
    else out.push([p]);
  }
  return out.map((r) => r.sort((a, b) => a.x - b.x));
}

const CROPS = /caf[eé]|cana(?:-de-a[cç][uú]car)?|soja|milho|algod[aã]o|trigo|feij[aã]o|sorgo|girassol|arroz|aveia|canola|pastagem|eucalipto|citros|laranja/i;
export function describe(text: string): Pick<Sample, 'ponto' | 'cultura' | 'de' | 'ate'> {
  let rest = text, de: number | null = null, ate: number | null = null;
  for (const m of text.matchAll(/(?<![\d.])(\d{1,3})\s*(?:-|–|a|\/)\s*(\d{1,3})(?![\d.])\s*(?:cm)?/gi)) {
    if (+m[1] < +m[2] && +m[2] <= 200 && +m[1] % 5 === 0 && +m[2] % 5 === 0) { de = +m[1]; ate = +m[2]; rest = text.replace(m[0], ' '); break; }
  }
  const cultura = rest.match(CROPS)?.[0] ?? '';
  const ponto = rest.replace(cultura, ' ').split('|').map((s) => s.replace(/^[\s\-–,;]+|[\s\-–,;]+$/g, '')).filter(Boolean).join(', ').replace(/\s+/g, ' ');
  return { ponto, cultura, de, ate };
}

const iso = (s: string) => { const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const LABS: [RegExp, string][] = [[/ribersolo/i, 'Ribersolo'], [/tech\s?solo/i, 'TechSolo'], [/ceres one/i, ''], [/\bibra\b/i, 'IBRA'], [/pirassolo/i, 'Pirassolo'], [/exata brasil/i, 'Exata'], [/embrapa solos/i, '']];

export function parseReport(pieces: Piece[]): Report {
  const lines = rows(pieces), text = lines.map((r) => r.map((p) => p.s).join(' ')).join('\n');
  type Col = { key?: Key; x: number };
  let cols: Col[] = [], top = 0, reading = false;
  const found: (Sample & { at: number })[] = [];
  let label: { s: string; y: number } | null = null;

  for (const line of lines) {
    const heads = line.filter((p) => known(p.s)), numbers = line.filter((p) => value(p.s));
    if (new Set(heads.map((p) => known(p.s))).size >= 3 && heads.length > numbers.length) {
      const more = line.map((p) => ({ key: known(p.s), x: mid(p) }));
      // duas tabelas lado a lado podem ter o cabeçalho em alturas diferentes
      cols = cols.length && !reading && top - line[0].y < 40 ? [...cols, ...more] : more;
      top = line[0].y; reading = false; label = null;
      continue;
    }
    if (!cols.length) continue;
    // segunda linha do cabeçalho, como o CaCl2 embaixo do pH
    if (!reading && top - line[0].y < 26 && numbers.length < 3) {
      for (const p of line) if (known(p.s) || /^(h2o|h|smp|kcl)$/i.test(p.s.trim())) cols.push({ key: known(p.s), x: mid(p) });
      if (cols.some((c) => c.key === 'ph') && line.some((p) => /cacl/i.test(p.s))) {
        const right = line.find((p) => /cacl/i.test(p.s))!;
        cols = cols.filter((c) => c.key !== 'ph' || Math.abs(c.x - mid(right)) < 1);
      }
    }
    const first = Math.min(...cols.filter((c) => c.key).map((c) => c.x));
    const words = line.filter((p, i) => p.x < first && (!value(p.s) || (!i && /^\d{3,}$/.test(p.s.trim()) && mid(p) < first - 16)) && !/^(cod|lab|descri|amostra)/i.test(p.s.trim()));
    const cells = numbers.filter((p) => !words.includes(p)).map((p) => {
      const c = cols.reduce((a, b) => (Math.abs(b.x - mid(p)) < Math.abs(a.x - mid(p)) ? b : a));
      return { key: Math.abs(c.x - mid(p)) <= 16 ? c.key : undefined, s: p.s };
    }).filter((c) => c.key);
    const measured = cells.filter((c) => number(c.s) !== null).length;
    const name = words.map((p) => p.s.trim()).join(' ');
    if (cells.length < 2 || (!measured && !name)) {
      if (name && /\d/.test(name) && top - line[0].y < 700) label = { s: name, y: line[0].y };
      continue;
    }
    reading = true;
    const own = name || (label && label.y - line[0].y < 18 ? label.s : '');
    label = null;
    const code = own.match(/^\s*(\d{3,})\b/)?.[1] ?? '';
    const descricao = own.replace(/^\s*\d{3,}\s*[|\-–]?\s*/, '').trim();
    const same = found.find((f) => (code || descricao) && f.codigo === code && f.descricao === descricao);
    const s = same ?? { codigo: code, descricao, ...describe(descricao), valores: {}, abaixo: [], at: found.length };
    if (!same) found.push(s);
    for (const { key, s: raw } of cells) {
      const n = number(raw);
      if (n === null || s.valores[key!] !== undefined) continue;
      s.valores[key!] = n;
      if (/^</.test(raw.trim())) s.abaixo.push(key!);
    }
  }

  const small = plain(text), centi = /cmolc|meq/.test(small.replace(/\s/g, '')) && !/mmolc/.test(small.replace(/\s/g, ''));
  const onlyMehlich = /mehlich|melich/.test(small) && !/resina|p\s*\(?res/.test(small);
  const amostras = found.map(({ at: _, ...s }) => ({ ...s, valores: units(s.valores, centi, onlyMehlich, /dag\/?kg/.test(small)) })).filter((s) => Object.keys(s.valores).length >= 2);
  const near = (re: RegExp) => { for (const r of lines) { const i = r.findIndex((p) => re.test(p.s.trim())); if (i >= 0) { const d = iso(r.slice(i).map((p) => p.s).join(' ').replace(re, '')); if (d) return d; } } return ''; };
  const all = [...text.matchAll(/\d{2}\/\d{2}\/\d{4}/g)].map((m) => iso(m[0])).filter((d) => d > '1990').sort();
  return {
    laboratorio: LABS.find(([re, n]) => n && re.test(text))?.[1] ?? '',
    numero: text.match(/(?:laudo\s*n[º°o.]*|relat[oó]rio de ensaio[^\d\n]*|n[º°]\s*(?:do\s*)?laudo)\s*:?\s*([\d][\w./-]*)/i)?.[1] ?? '',
    data: near(/^(data\b|sa[ií]da\b|emiss[aã]o\b)/i) || all.at(-1) || '',
    amostras,
  };
}

const round = (n: number) => +n.toFixed(2);
/** Passa tudo para as unidades do Sistema IAC. Fora de São Paulo é comum vir em cmolc/dm³, com o potássio em mg/dm³. */
function units(v: Values, centi: boolean, mehlich: boolean, dag: boolean): Values {
  const o = { ...v };
  if (centi) {
    for (const k of ['ca', 'mg', 'na', 'al', 'hal', 'sb', 'ctc'] as const) if (o[k] !== undefined) o[k] = round(o[k]! * 10);
    if (o.k !== undefined) {
      const rest = (o.sb ?? NaN) - (o.ca ?? 0) - (o.mg ?? 0);
      const options = [o.k * 10, o.k / 39.1];
      o.k = round(Number.isNaN(rest) ? (o.k > 5 ? options[1] : options[0]) : Math.abs(options[0] - rest) < Math.abs(options[1] - rest) ? options[0] : options[1]);
    }
  }
  if (dag && o.mo !== undefined) o.mo = round(o.mo * 10);
  if (mehlich && o.p !== undefined) { o.pMeh = o.pMeh ?? o.p; delete o.p; }
  const soil = (o.areia ?? 0) + (o.silte ?? 0) + (o.argila ?? 0);
  // zero nas três partes é "não foi medido"
  if (!soil) for (const k of ['areia', 'silte', 'argila'] as const) delete o[k];
  else if (soil <= 101 && soil > 95) for (const k of ['areia', 'silte', 'argila'] as const) if (o[k] !== undefined) o[k] = round(o[k]! * 10);
  return o;
}

/** Calcula o que o laudo não trouxe. */
export function complete(v: Values): Values {
  const o = { ...v };
  if (o.sb === undefined && o.k !== undefined && o.ca !== undefined && o.mg !== undefined) o.sb = round(o.k + o.ca + o.mg + (o.na ?? 0));
  if (o.ctc === undefined && o.sb !== undefined && o.hal !== undefined) o.ctc = round(o.sb + o.hal);
  if (o.v === undefined && o.sb !== undefined && o.ctc) o.v = round((o.sb / o.ctc) * 100);
  if (o.m === undefined && o.al !== undefined && o.sb !== undefined && o.sb + o.al > 0) o.m = round((o.al / (o.sb + o.al)) * 100);
  return o;
}

/** As contas do próprio laudo mostram se algum número foi lido ou digitado errado. */
export function problems(v: Values): string[] {
  const out: string[] = [], off = (a: number, b: number, min: number) => Math.abs(a - b) > Math.max(min, Math.abs(b) * 0.04);
  if (v.ph !== undefined && (v.ph < 3 || v.ph > 9)) out.push('O pH está fora do normal. Confira.');
  if (v.v !== undefined && (v.v < 0 || v.v > 100)) out.push('O V% precisa ficar entre 0 e 100. Confira.');
  if ([v.k, v.ca, v.mg, v.sb].every((x) => x !== undefined) && off(v.k! + v.ca! + v.mg! + (v.na ?? 0), v.sb!, 1)) out.push('Potássio, cálcio e magnésio não somam o valor de SB. Confira os quatro.');
  if ([v.sb, v.hal, v.ctc].every((x) => x !== undefined) && off(v.sb! + v.hal!, v.ctc!, 1.5)) out.push('SB e H+Al não somam o valor da CTC. Confira os três.');
  if ([v.sb, v.ctc, v.v].every((x) => x !== undefined) && v.ctc && off((v.sb! / v.ctc) * 100, v.v!, 2)) out.push('O V% não combina com SB e CTC. Confira os três.');
  return out;
}
