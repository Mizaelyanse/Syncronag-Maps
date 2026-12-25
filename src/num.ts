/** Lê "1.234,5", "2.000" (dois mil) e "12.5". Vazio dá null, e o que não é número dá NaN. */
export function parseNum(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  return +(t.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t);
}
/** O número no começo de um campo livre, como "62 sacas". */
export const leading = (v = '') => parseNum(v.match(/^\s*[\d.,]*\d/)?.[0] ?? '') ?? 0;
