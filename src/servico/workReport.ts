import { cloud } from '../cloud';
import { hectares } from '../geo';
import type { Occurrence } from '../ocorrencia/store';
import { GAP, type Span } from './pace';
import { repaint, sketch as sketchOf, type Service, type Sketch } from './store';
import { readPaint, write } from './stroke';

type P = [number, number];
/** Um trecho sem interrupção: de que hora a que hora, quanto andou e por onde. */
export type Trip = { a: number; b: number; m: number; points: number; acc: number; color: string; lines: P[][] };
/** Entre dois trechos. `falha`: o celular não gravou. `parada`: a pessoa parou, ou houve ocorrência. */
export type Hole = { a: number; b: number; kind: 'falha' | 'parada'; why: string; line: P[] };
export type Sheet = { por: string; pintura: string };
type Times = { folha: string; trechos: Span[]; minutos: number | null };
type Fixed = { por: string; em: string; quem: string | null; fora: number[] };
export type WorkData = { sketch: Sketch; sheets: Sheet[]; times: Times[]; fixed: Fixed[]; troubles: Occurrence[] };
export type WorkReport = { /** Metros andados na pintura. */ m: number; /** Minutos andando. */ min: number; speed: number; ha: number; trips: Trip[]; /** Serviço antigo: o caminho sem a hora. */ plain: P[][]; plainM: number; holes: Hole[]; points: number; acc: number };

const COLORS = ['#e8a317', '#8f6fe0', '#3fa34d', '#f2762e', '#2f86c9', '#d1478c', '#17a398', '#a5682a'];
const len = (l: P[]) => l.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
/** Corta um traço em pedaços, na proporção pedida. A soma dos pedaços é sempre o traço inteiro. */
export function cut(line: P[], parts: number[]): P[][] {
  const total = len(line), sum = parts.reduce((a, b) => a + b, 0) || 1, out: P[][] = [];
  if (parts.length < 2 || !total) return [line, ...parts.slice(1).map(() => [])];
  let i = 1, at = line[0], cur: P[] = [at];
  parts.forEach((share, k) => {
    let left = k === parts.length - 1 ? Infinity : (share / sum) * total;
    while (i < line.length) {
      const d = Math.hypot(line[i][0] - at[0], line[i][1] - at[1]);
      if (d <= left) { left -= d; at = line[i++]; cur.push(at); continue; }
      at = [at[0] + ((line[i][0] - at[0]) * left) / d, at[1] + ((line[i][1] - at[1]) * left) / d];
      cur.push(at);
      break;
    }
    out.push(cur);
    cur = [at];
  });
  return out;
}
const hm = (s: number) => new Date(s * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const sameDay = (a: number, b: number) => new Date(a * 1000).toDateString() === new Date(b * 1000).toDateString();
export const hourText = (a: number, b: number, days: boolean) => `${days ? `${new Date(a * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ` : ''}${hm(a)} às ${hm(b)}`;
export const manyDays = (r: WorkReport) => r.trips.length > 1 && !sameDay(r.trips[0].a, r.trips.at(-1)!.b);

/** Monta o relatório a partir da pintura e das horas guardadas à parte. */
export function build(d: Pick<WorkData, 'sheets' | 'times' | 'fixed' | 'troubles'>, area: Service['contorno'], feito: number, nameOf: (o: Occurrence) => string): WorkReport {
  const trips: Trip[] = [], plain: P[][] = [], holes: Hole[] = [];
  let min = 0;
  for (const sheet of d.sheets) {
    const strokes = readPaint(sheet.pintura).strokes as P[][], t = d.times.find((x) => x.folha === sheet.por), gone = new Set(d.fixed.find((x) => x.por === sheet.por)?.fora ?? []);
    if (!t?.trechos.length) { plain.push(...strokes); continue; }
    min += t.minutos ?? Math.round(t.trechos.reduce((n, x) => n + x[1] - x[0], 0) / 60);
    // o número do traço é o de antes de apagar um risco errado
    const byIndex = new Map<number, P[]>();
    let k = 0;
    for (const s of strokes) { while (gone.has(k)) k++; byIndex.set(k++, s); }
    const spans = t.trechos.map((s, i) => ({ s, i })), pieces = new Map<number, P[]>();
    for (const [n, line] of byIndex) {
      const of = spans.filter((x) => x.s[4] === n);
      if (!of.length) { plain.push(line); continue; }
      cut(line, of.map((x) => x.s[2])).forEach((l, j) => pieces.set(of[j].i, l));
    }
    let open: Trip | null = null, stopped = false, end: P | undefined;
    for (const { s, i } of [...spans].sort((x, y) => x.s[0] - y.s[0])) {
      const line = pieces.get(i) ?? [];
      if (open && s[0] - open.b <= GAP && !stopped) { open.b = Math.max(open.b, s[1]); open.points += s[2]; open.acc += s[3] * s[2]; }
      else {
        if (open && s[0] - open.b > GAP && s[0] - open.b < 6 * 3600 && sameDay(open.b, s[0])) {
          const from = open.b, bad = d.troubles.find((o) => Date.parse(o.inicio_em) / 1000 < s[0] && (o.fim_em ? Date.parse(o.fim_em) / 1000 : Infinity) > from);
          holes.push({ a: from, b: s[0], kind: stopped || bad ? 'parada' : 'falha', why: bad ? nameOf(bad) : stopped ? 'Tocou em Parar' : 'O celular não gravou: economia de bateria ligada, ou sem sinal de GPS', line: end && line[0] ? [end, line[0]] : [] });
        }
        open = { a: s[0], b: s[1], m: 0, points: s[2], acc: s[3] * s[2], color: '', lines: [] };
        trips.push(open);
      }
      if (line.length) { open.lines.push(line); open.m += len(line); end = line.at(-1); }
      stopped = !!s[5];
    }
  }
  trips.sort((a, b) => a.a - b.a).forEach((t, i) => { t.color = COLORS[i % COLORS.length]; });
  const plainM = plain.reduce((n, l) => n + len(l), 0), m = trips.reduce((n, t) => n + t.m, 0) + plainM, points = trips.reduce((n, t) => n + t.points, 0);
  return { m, min, speed: min ? (m / 1000) / (min / 60) : 0, ha: hectares(area) * (feito / 100), trips, plain, plainM, holes: holes.sort((a, b) => a.a - b.a), points, acc: points ? trips.reduce((n, t) => n + t.acc, 0) / points : 0 };
}

/** Quem não é do Escritório nem da chefia recebe só a pintura: o servidor não entrega as horas. */
export async function loadWork(s: Service): Promise<WorkData & { area: Service['contorno'] }> {
  const [area, p, t, f, o] = await Promise.all([
    s.contorno ? s.contorno : cloud!.from('servicos').select('contorno').eq('id', s.id).single().then((r) => (r.data as { contorno: Service['contorno'] } | null)?.contorno),
    cloud!.from('servicos_pintura').select('por,pintura').eq('servico', s.id), cloud!.from('servicos_tempos').select('folha,trechos,minutos').eq('servico', s.id),
    cloud!.from('pinturas_originais').select('por,em,quem,fora').eq('servico', s.id), cloud!.from('ocorrencias').select('*').eq('servico', s.id).order('inicio_em'),
  ]);
  if (!area || p.error || t.error) throw new Error('Não consegui abrir o relatório. Verifique a internet e tente de novo.');
  const sheets = (p.data as Sheet[]).filter((x) => x.pintura);
  return { area, sheets, sketch: sketchOf({ id: s.id, largura: s.largura, contorno: area }, sheets.map((x) => x.pintura)), times: (t.data ?? []) as Times[], fixed: (f.data ?? []) as Fixed[], troubles: (o.data ?? []) as Occurrence[] };
}

/** Tira os riscos marcados. `picked` é folha e número do traço de agora; o que vai junto conta desde o original, para as horas continuarem no lugar. */
export function without(s: Pick<Service, 'id' | 'largura' | 'contorno'>, d: Pick<WorkData, 'sheets' | 'fixed'>, picked: string[]) {
  const out: { por: string; pintura: string; fora: number[] }[] = [], texts: string[] = [];
  for (const sheet of d.sheets) {
    const p = readPaint(sheet.pintura), gone = d.fixed.find((x) => x.por === sheet.por)?.fora ?? [], drop: number[] = [];
    let k = 0;
    const left = p.strokes.filter((_, i) => { while (gone.includes(k)) k++; const mine = k++, off = picked.includes(`${sheet.por}|${i}`); if (off) drop.push(mine); return !off; });
    if (drop.length) out.push({ por: sheet.por, pintura: write({ strokes: left, old: p.old }), fora: [...gone, ...drop].sort((a, b) => a - b) });
    texts.push(drop.length ? out.at(-1)!.pintura : sheet.pintura);
  }
  return { p_servico: s.id, p_folhas: out, p_feito: Math.floor(repaint(s, texts)) };
}

