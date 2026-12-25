import type { Polygon, Position } from 'geojson';
import { away, stamp, type Grid, type Mask } from './paint';

export type Fix = { p: Position; accuracy: number; time: number };
/** `indo`: ainda não entrou no talhão. `on`: pintando. `fora`: saiu, e volta sozinho se entrar de novo. */
export type Phase = 'indo' | 'on' | 'fora';
export type Run = { phase: Phase; last: Fix | null; /** Quando pisou fora pela última vez. */ left: number | null; /** Início da espera. */ since: number };

/** Folga na borda: o GPS erra, e a manobra é feita do lado de fora. */
const EDGE = 15;
/** Fora por mais que isto, o serviço para sozinho. */
export const OUT = 60e3;
/** E, sem voltar neste tempo, o rastreio desliga: a pessoa foi embora e esqueceu. */
export const GONE = 2 * 36e5;
/** Mais rápido que 32 km/h é estrada, não serviço. */
const FAST = 9;

export const newRun = (now: number): Run => ({ phase: 'indo', last: null, left: null, since: now });

/** Uma posição nova do GPS. Pinta em `mask` e devolve como ficou e se a pintura mudou. */
export function step(run: Run, fix: Fix, area: Polygon, grid: Grid, mask: Mask, reach: number): { run: Run; painted: boolean } {
  if (fix.accuracy > 30) return { run, painted: false };
  const mx = 111320 * Math.cos((fix.p[1] * Math.PI) / 180), prev = run.last;
  const dist = prev ? Math.hypot((fix.p[0] - prev.p[0]) * mx, (fix.p[1] - prev.p[1]) * 110574) : 0, dt = prev ? (fix.time - prev.time) / 1000 : 0;
  if (prev && dt <= 0) return { run, painted: false };
  if (prev && dist / dt > 45) return { run, painted: false };
  const out = away(area, fix.p) > EDGE;
  if (out) {
    const left = run.left ?? fix.time;
    const phase: Phase = run.phase === 'on' && fix.time - left > OUT ? 'fora' : run.phase;
    return { run: { ...run, phase, left, last: fix, since: phase === 'fora' && run.phase === 'on' ? fix.time : run.since }, painted: false };
  }
  // sem sinal por um tempo, liga os pontos só se dava para ter andado aquilo trabalhando
  const link = !!prev && run.phase === 'on' && dt < 120 && dist / dt < FAST;
  const painted = run.phase !== 'on' || !prev || link ? stamp(grid, mask, link ? prev!.p : fix.p, fix.p, reach) : false;
  return { run: { phase: 'on', last: fix, left: null, since: run.phase === 'on' ? run.since : fix.time }, painted };
}
/** O relógio também conta: parado do lado de fora, o GPS pode não mandar nada. Devolve `null` quando é hora de desligar. */
export function tick(run: Run, now: number): Run | null {
  if (run.phase === 'on') return run.left !== null && now - run.left > OUT ? { ...run, phase: 'fora', since: now } : run;
  return now - run.since > GONE ? null : run;
}
