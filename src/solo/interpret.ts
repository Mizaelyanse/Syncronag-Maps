import { complete, type Key, type Values } from './parse';

/**
 * Interpretação em linguagem simples. As faixas são as do Sistema IAC de Análise de Solo (Boletim 100, São Paulo), para a camada de cima.
 * Fonte: "Análise de Solo, Unidades e Interpretação", Programa de Qualidade IAC e Embrapa, 1997.
 */
export const LEVEL = ['Muito baixo', 'Baixo', 'Médio', 'Alto', 'Muito alto'];
export type Tone = 'bad' | 'low' | 'ok' | 'good' | 'over';
export type Reading = { key: Key; name: string; value: number; below: boolean; unit: string; level: string; tone: Tone; /** Cor de cada faixa, da menor para a maior. */ scale: Tone[]; /** Posição do marcador, de 0 a 1. */ at: number; text: string };
export type Layer = { de: number; ate: number; cultura: string; valores: Values; abaixo?: Key[] };

export const INFO: Record<Key, [name: string, unit: string]> = {
  ph: ['Acidez (pH)', ''], v: ['Terra ocupada por nutrientes (V%)', '%'], m: ['Alumínio que atrapalha (m%)', '%'], mo: ['Matéria orgânica', 'g/dm³'], p: ['Fósforo (P)', 'mg/dm³'], pMeh: ['Fósforo Mehlich', 'mg/dm³'],
  k: ['Potássio (K)', 'mmolc/dm³'], ca: ['Cálcio (Ca)', 'mmolc/dm³'], mg: ['Magnésio (Mg)', 'mmolc/dm³'], s: ['Enxofre (S)', 'mg/dm³'], na: ['Sódio (Na)', 'mmolc/dm³'], al: ['Alumínio (Al)', 'mmolc/dm³'], hal: ['Acidez total (H+Al)', 'mmolc/dm³'],
  sb: ['Soma de bases (SB)', 'mmolc/dm³'], ctc: ['Tamanho da despensa (CTC)', 'mmolc/dm³'], b: ['Boro (B)', 'mg/dm³'], cu: ['Cobre (Cu)', 'mg/dm³'], fe: ['Ferro (Fe)', 'mg/dm³'], mn: ['Manganês (Mn)', 'mg/dm³'], zn: ['Zinco (Zn)', 'mg/dm³'],
  areia: ['Areia', 'g/kg'], silte: ['Silte', 'g/kg'], argila: ['Argila', 'g/kg'],
};
const ROLE_OF: Partial<Record<Key, string>> = {
  p: 'Ajuda a enraizar, florescer e encher grão.', k: 'Dá peso ao grão e fruto e ajuda a aguentar a seca.', ca: 'Faz a raiz crescer.', mg: 'Deixa a folha verde.', s: 'Trabalha junto com o nitrogênio.',
  b: 'Importante para flor e raiz nova.', cu: 'Ajuda a planta a se defender de doenças.', fe: 'Participa do verde da folha.', mn: 'Participa do verde da folha.', zn: 'Faz a planta crescer e brotar.',
};
/** Limite de cima de cada faixa. O que passa do último está na última faixa. */
const FIVE: Partial<Record<Key, number[]>> = { k: [0.7, 1.5, 3, 6] };
const P_LIMITS = { florestal: [2, 5, 10, 20], perene: [5, 12, 30, 60], anual: [6, 15, 40, 80] };
const THREE: Partial<Record<Key, number[]>> = { ca: [3, 7], mg: [4, 8], s: [4, 10], b: [0.2, 0.6], cu: [0.2, 0.8], fe: [4, 12], mn: [1.2, 5], zn: [0.5, 1.2] };

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const groupOf = (crop: string): keyof typeof P_LIMITS => (/cafe|citros|laranja|limao|manga|abacate|uva|seringueira/.test(plain(crop)) ? 'perene' : /eucalipto|pinus/.test(plain(crop)) ? 'florestal' : 'anual');

/** Casas decimais da faixa: 0,7 e 0,8 são vizinhos, então 0,74 ainda é da faixa de baixo. */
const place = (v: number, limits: number[]) => {
  const d = Math.max(...limits.map((l) => String(l).split('.')[1]?.length ?? 0)), r = +v.toFixed(d);
  const i = limits.findIndex((l) => r <= l), n = i < 0 ? limits.length : i;
  const lo = n ? limits[n - 1] : 0, hi = n < limits.length ? limits[n] : lo * 1.6;
  return { n, at: (n + Math.min(0.94, Math.max(0.06, (v - lo) / (hi - lo || 1)))) / (limits.length + 1) };
};
const TONE5: Tone[] = ['bad', 'low', 'ok', 'good', 'over'];

function nutrient(key: Key, value: number, below: boolean, crop: string): Reading | null {
  const five = key === 'p' ? P_LIMITS[groupOf(crop)] : FIVE[key], limits = five ?? THREE[key];
  if (!limits) return null;
  const { n, at } = place(value, limits), scale: Tone[] = five ? TONE5 : ['low', 'ok', 'good'], tone = scale[n], level = five ? LEVEL[n] : ['Baixo', 'Médio', 'Alto'][n];
  const what = ROLE_OF[key] ?? '';
  const say = tone === 'bad' ? 'Está faltando muito e pode segurar a produção.' : tone === 'low' ? 'Está faltando: a adubação precisa repor.' : tone === 'ok' ? 'Está no meio: vale manter a adubação.'
    : tone === 'good' ? 'Está bom.' : 'Está sobrando: talvez dê para economizar neste adubo.';
  const toxic = key === 'b' && value > 2 ? ' Acima de 2 pode fazer mal a plantas sensíveis.' : '';
  return { key, name: INFO[key][0], unit: INFO[key][1], value, below, level, tone, scale, at, text: `${say} ${what}${toxic}`.trim() };
}

export function readings(l: Layer): Reading[] {
  const v = complete(l.valores), below = (k: Key) => !!l.abaixo?.includes(k), out: Reading[] = [];
  const add = (key: Key, limits: number[], levels: string[], tones: Tone[], texts: string[]) => {
    if (v[key] === undefined) return;
    const { n, at } = place(v[key]!, limits);
    out.push({ key, name: INFO[key][0], unit: INFO[key][1], value: v[key]!, below: below(key), level: levels[n], tone: tones[n], scale: tones, at, text: texts[n] });
  };
  add('ph', [4.3, 5, 5.5, 6], ['Muito ácida', 'Ácida', 'Acidez média', 'Pouco ácida', 'Quase sem acidez'], ['bad', 'low', 'ok', 'good', 'good'], [
    'A terra está muito azeda. A raiz sofre e o adubo rende pouco.', 'A terra está azeda. Parte do adubo se perde.', 'Boa para a maioria das plantas, mas vale acompanhar.', 'Muito boa: o adubo rende bem.', 'Não precisa de calcário. Calcário demais também atrapalha.']);
  add('v', [25, 50, 70, 90], LEVEL, ['bad', 'low', 'ok', 'good', 'over'], [
    'Quase toda a terra está tomada por acidez, com pouco alimento para a planta.', 'Metade ou mais da terra está tomada por acidez. O calcário melhora isso.', 'A maior parte da terra está ocupada por nutrientes.', 'A terra está bem abastecida.', 'Muito alta: não aplique mais calcário.']);
  // até 15% não atrapalha; acima de 50% já é grave
  add('m', [15, 35, 50], ['Baixo', 'Atenção', 'Alto', 'Muito alto'], ['good', 'ok', 'low', 'bad'], [
    'O alumínio não está atrapalhando a raiz.', 'O alumínio começa a incomodar a raiz.', 'O alumínio está queimando a ponta da raiz, que não aprofunda.', 'O alumínio impede a raiz de crescer.']);
  // as faixas de adubação valem para a camada de cima, onde o adubo é posto
  const keys: Key[] = l.de < 20 ? ['p', 'k', 'ca', 'mg', 's', 'b', 'cu', 'fe', 'mn', 'zn'] : ['ca'];
  for (const k of keys) if (v[k] !== undefined) { const r = nutrient(k, v[k]!, below(k), l.cultura); if (r) out.push(r); }
  return out;
}

export type Status = { tone: 'bad' | 'low' | 'good'; title: string; text: string };
const list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0] ?? '');
const short = (r: Reading) => r.name.replace(/ \(.*/, '').toLowerCase();

/** O resumo de uma linha, para quem só quer saber se está bom. */
export function status(l: Layer): Status {
  const rs = readings(l), bad = rs.filter((r) => r.tone === 'bad'), low = rs.filter((r) => r.tone === 'low');
  const sour = rs.some((r) => ['ph', 'v', 'm'].includes(r.key) && (r.tone === 'bad' || r.tone === 'low'));
  const missing = [...bad, ...low].filter((r) => !['ph', 'v', 'm'].includes(r.key)).map(short), over = rs.filter((r) => r.tone === 'over' && r.key !== 'v').map(short);
  const parts = [sour && 'a terra está ácida', missing.length && `falta ${list(missing)}`, over.length && `sobra ${list(over)}`].filter(Boolean) as string[];
  const text = parts.length ? `${list(parts)[0].toUpperCase()}${list(parts).slice(1)}.` : 'Nada faltando nesta análise.';
  if (!rs.length) return { tone: 'low', title: 'Sem dados suficientes', text: 'Faltam números para interpretar.' };
  if (bad.length) return { tone: 'bad', title: 'Precisa corrigir', text };
  if (low.length) return { tone: 'low', title: 'Pede atenção', text };
  return { tone: 'good', title: 'Está bom', text };
}

export const isTop = (l: Pick<Layer, 'de'>) => l.de < 20;
/** Meta de V% usada como ponto de partida. As recomendações variam com a cultura e com a fonte, por isso a pessoa pode mudar. */
export const TARGET_V = 60;
/** Calcário em t/ha para corrigir 20 cm, pela saturação por bases: CTC x (meta - V) / (10 x PRNT), com a CTC em mmolc/dm³. */
export function lime(v: Values, target: number, prnt: number): number | null {
  const c = complete(v);
  if (c.ctc === undefined || c.v === undefined || !(prnt > 0)) return null;
  return Math.max(0, (c.ctc * (target - c.v)) / (10 * prnt));
}

export type Advice = { title: string; text: string };
/** O que fazer, da camada de cima e da de baixo juntas. */
export function advice(layers: Layer[]): Advice[] {
  const out: Advice[] = [], top = layers.find(isTop), deep = layers.find((l) => !isTop(l));
  if (top) {
    const rs = readings(top), v = complete(top.valores), by = (t: Tone[]) => rs.filter((r) => t.includes(r.tone) && !['ph', 'v', 'm'].includes(r.key));
    if ((v.v ?? 100) < TARGET_V) out.push({ title: 'Avaliar calcário', text: `Ele tira a acidez e faz o adubo render mais.${v.mg !== undefined && v.mg <= 4 ? ' Como falta magnésio, prefira o dolomítico.' : ''}` });
    const lack = by(['bad', 'low']);
    if (lack.length) out.push({ title: `Repor ${list(lack.map(short))}`, text: 'Inclua na próxima adubação, na dose que o agrônomo indicar.' });
    const extra = by(['over']);
    if (extra.length) out.push({ title: `Rever o gasto com ${list(extra.map(short))}`, text: 'O solo já tem bastante. Pergunte ao agrônomo se dá para reduzir.' });
  }
  if (deep) {
    const v = complete(deep.valores);
    if ((v.ca !== undefined && v.ca < 4) || (v.m !== undefined && v.m > 40)) {
      const clay = v.argila ?? top?.valores.argila;
      out.push({ title: 'Avaliar gesso', text: `Embaixo a raiz encontra pouco cálcio ou muito alumínio.${clay ? ` Para esta argila, a referência é de ${Math.round((clay * 6) / 100) * 100} kg por hectare.` : ' A dose depende da argila, que não está no laudo.'}` });
    }
  }
  if (!out.length) out.push({ title: 'Manter o manejo', text: 'Nada urgente apareceu nesta análise.' });
  return out;
}
