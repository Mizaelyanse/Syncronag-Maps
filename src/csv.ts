/**
 * Célula para o Excel, sempre como texto ou número puro, nunca como fórmula. Quem escreve "=..." num nome não faz a planilha
 * de outra pessoa executar nada. Todo arquivo de planilha do sistema passa por aqui.
 */
export function csvCell(v: unknown): string {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${/^\s*[=+\-@]/.test(s) && !/^-?\d[\d.,]*$/.test(s) ? `'${s}` : s}"`;
}
