import type { Polygon, Position } from 'geojson';
import { away } from './paint';

export type Fix = { p: Position; accuracy: number; time: number };
/** `indo`: ainda não entrou no talhão. `on`: pintando. `fora`: saiu, e volta sozinho se entrar de novo. */
export type Phase = 'indo' | 'on' | 'fora';
export type Run = { phase: Phase; last: Fix | null; /** Quando pisou fora pela última vez. */ left: number | null; /** Início da espera. */ since: number; /** Onde e quando andou de verdade pela última vez. */ park?: { p: Position; time: number }; /** A posição pulou longe demais. Espera aqui, sem pintar, até se confirmar. */ hop?: Fix[] };

/** Folga na borda: o GPS erra, e a manobra é feita do lado de fora. Cerca e estrada têm mais, porque o trabalho é na beirada. */
const EDGE = 15;
/** Fora por mais que isto, o serviço para sozinho. */
export const OUT = 60e3;
/** E, sem voltar neste tempo, o rastreio desliga: a pessoa foi embora e esqueceu. */
export const GONE = 2 * 36e5;
/** Acima de 90 km/h é erro do GPS. Abaixo disso, dentro do talhão com o serviço ligado, sempre pinta. */
const FAST = 25;
/** Menos que isto, em metros, é tremor de quem está parado. */
const STILL = 2;
/** Andou de verdade: o tremor de quem está parado não chega a isto, em metros. */
const MOVED = 30;
/** Pior que isto, em metros, a posição não serve para pintar. */
export const BLUR = 50;

/** Quanto uma posição que pulou precisa se manter no lugar novo para valer. Se voltar antes, era erro do GPS. */
export const HOLD = 10e3;

/** Onde ele está só vai depois de entrar no talhão. No caminho, a fazenda sabe que ele iniciou, e não por onde anda. */
export const whereabouts = (r: Run) => (r.phase === 'on' && r.last ? { p_lng: r.last.p[0], p_lat: r.last.p[1] } : { p_lng: null, p_lat: null });

export const newRun = (now: number): Run => ({ phase: 'indo', last: null, left: null, since: now });

type Step = { run: Run; from?: Position; /** Trechos que esperavam a confirmação de um salto: na ordem. */ held?: [Position, Position][] };
/** Uma posição nova do GPS. Devolve como ficou e o trecho a pintar, de onde até onde. */
export function step(run: Run, fix: Fix, area: Polygon, edge = EDGE): Step {
  if (fix.accuracy > BLUR) return { run };
  const mx = 111320 * Math.cos((fix.p[1] * Math.PI) / 180), prev = run.last;
  const dist = prev ? Math.hypot((fix.p[0] - prev.p[0]) * mx, (fix.p[1] - prev.p[1]) * 110574) : 0, dt = prev ? (fix.time - prev.time) / 1000 : 0;
  if (prev && dt <= 0) return { run };
  const pend = run.hop?.[run.hop.length - 1], gap = pend ? Math.hypot((fix.p[0] - pend.p[0]) * mx, (fix.p[1] - pend.p[1]) * 110574) : 0;
  if (pend && fix.time <= pend.time) return { run };
  // rápido demais para o trator, ou ainda longe de onde estava: guarda sem pintar
  if (prev && ((dt < 180 && dist / dt >= FAST) || (pend && gap < dist))) {
    // outro salto no meio da espera entra na mesma fila: se era verdade, nada do que esperou se perde
    const hop = [...(run.hop ?? []), fix];
    if (fix.time - hop[0].time < HOLD) return { run: { ...run, hop } };
    return settle({ ...run, hop }, area, edge);
  }
  // voltou para perto: o salto era erro do GPS
  return place(run.hop ? { ...run, hop: undefined } : run, fix, area, edge);
}
/** Aceita o que esperava a confirmação. Ao parar o serviço também: na dúvida, é melhor pintar do que perder. */
export function settle(run: Run, area: Polygon, edge = EDGE): Step {
  if (!run.hop) return { run };
  let r: Run = { ...run, hop: undefined, last: null };
  const held: [Position, Position][] = [];
  for (const f of run.hop) { const x = place(r, f, area, edge); r = x.run; if (x.from) held.push([x.from, r.last!.p]); }
  return { run: r, held };
}
function place(run: Run, fix: Fix, area: Polygon, edge: number): Step {
  const mx = 111320 * Math.cos((fix.p[1] * Math.PI) / 180), prev = run.last;
  const dist = prev ? Math.hypot((fix.p[0] - prev.p[0]) * mx, (fix.p[1] - prev.p[1]) * 110574) : 0, dt = prev ? (fix.time - prev.time) / 1000 : 0;
  const park = !run.park || Math.hypot((fix.p[0] - run.park.p[0]) * mx, (fix.p[1] - run.park.p[1]) * 110574) > MOVED ? { p: fix.p, time: fix.time } : run.park;
  // parado no lugar: o tremor do GPS não vira pincelada, mas o sinal continua valendo
  if (prev && run.phase === 'on' && run.left === null && dist < STILL) return { run: { ...run, park, last: { ...prev, time: fix.time } } };
  const out = away(area, fix.p) > edge;
  if (out) {
    const left = run.left ?? fix.time;
    const phase: Phase = run.phase === 'on' && fix.time - left > OUT ? 'fora' : run.phase;
    return { run: { ...run, park, phase, left, last: fix, since: phase === 'fora' && run.phase === 'on' ? fix.time : run.since } };
  }
  // liga ao ponto anterior, mesmo o de fora: quem entra já vai pintando desde a borda. Depois de um tempo sem sinal, só marca onde está
  const link = !!prev && dt < 180 && dist / dt < FAST;
  return { run: { phase: 'on', park, last: fix, left: null, since: run.phase === 'on' ? run.since : fix.time }, from: link ? prev!.p : fix.p };
}
/** O relógio também conta: parado do lado de fora, o GPS pode não mandar nada. Devolve `null` quando é hora de desligar. */
export function tick(run: Run, now: number): Run | null {
  // parado dentro do talhão por muito tempo: também foi embora e esqueceu
  if (run.phase === 'on' && run.park && now - run.park.time > GONE) return null;
  if (run.phase === 'on') return run.left !== null && now - run.left > OUT ? { ...run, phase: 'fora', since: now } : run;
  return now - run.since > GONE ? null : run;
}
