import qrcode from 'qrcode-generator';

/** O número do cadastro em 22 letras: quanto menor o endereço, maiores os quadrados do código e mais fácil de ler sujo ou de longe. */
export const packId = (id: string) => btoa(String.fromCharCode(...id.replace(/-/g, '').match(/../g)!.map((h) => parseInt(h, 16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unpackId(code: string | null): string | null {
  if (!code || !/^[A-Za-z0-9_-]{22}$/.test(code)) return null;
  const h = Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  return h.length === 32 ? `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` : null;
}
/** Só leva o código do animal. Os dados ficam no sistema, e para vê-los é preciso entrar. */
export const tagLink = (site: string, id: string) => `${site}?animal=${packId(id)}`;
/** Correção "Q": lê mesmo com um quarto do código sujo ou riscado. */
export function tagModules(link: string): boolean[][] {
  const q = qrcode(0, 'Q');
  q.addData(link);
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => q.isDark(y, x)));
}
export const SIZES = [{ id: 'p', name: 'Pequena', w: 50, h: 70 }, { id: 'm', name: 'Média', w: 70, h: 98 }, { id: 'g', name: 'Grande', w: 100, h: 140 }] as const;
export type Size = (typeof SIZES)[number];
/** Quantas cabem em uma folha A4, com margem para cortar. */
export const perPage = (s: Size) => { const cols = Math.floor((210 - 14) / (s.w + 4)), rows = Math.floor((297 - 14) / (s.h + 4)); return { cols, rows, n: cols * rows }; };
