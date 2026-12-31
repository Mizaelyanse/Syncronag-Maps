/** Troca na lista só o que mudou, sem baixar tudo de novo. */
type Row = { id: string; mudou_em?: string | null };

/** Linhas novas no lugar das antigas, e fora as que não existem mais. A mesma lista, se nada mudou: a tela não se refaz à toa. */
export function merge<T extends Row>(old: T[], fresh: T[], gone: Iterable<string>, order: (a: T, b: T) => number): T[] {
  const out = new Set(gone), by = new Map(fresh.map((r) => [r.id, r])), kept: T[] = [];
  let same = true;
  for (const r of old) {
    const n = by.get(r.id);
    if (out.has(r.id)) { same = false; continue; }
    if (n) { by.delete(r.id); if (JSON.stringify(n) !== JSON.stringify(r)) { same = false; kept.push(n); continue; } }
    kept.push(r);
  }
  for (const n of by.values()) if (!out.has(n.id)) { same = false; kept.push(n); }
  return same ? old : kept.sort(order);
}
/** A hora da mudança mais nova que a lista já tem. Vazia nas linhas de antes de a coluna existir. */
export const newest = (l: Row[], from = '') => l.reduce((m, r) => (r.mudou_em && (!m || Date.parse(r.mudou_em) > Date.parse(m)) ? r.mudou_em : m), from);
/** De quando perguntar: dois minutos antes, porque uma gravação demorada chega depois de outra que começou mais tarde. */
export const since = (mark: string) => new Date((mark ? Date.parse(mark) : 0) - (mark ? 120000 : 0)).toISOString();
/** Quem está conectado não pergunta tudo no mesmo instante. */
export const spread = () => 300 + Math.random() * 1200;
export const chunks = <T,>(l: T[], n = 100): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

/** Uma busca por vez. Pedido que chega no meio vira mais uma, no fim, e não uma por pedido. */
export function oneByOne(work: () => Promise<void>): () => Promise<void> {
  let now: Promise<void> | null = null, next: Promise<void> | null = null;
  const run = (): Promise<void> => (now = work().finally(() => { now = null; }));
  return () => (!now ? run() : (next ??= now.catch(() => {}).then(() => { next = null; return run(); })));
}
