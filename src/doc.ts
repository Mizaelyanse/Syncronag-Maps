/** CNPJ (com letras, desde julho de 2026) ou CPF. */
const clean = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '');

export function formatDoc(v: string): string {
  const d = clean(v).slice(0, 14);
  if (d.length <= 11 && /^\d*$/.test(d)) return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, (m, a, b) => (d.length > 9 ? `${a}-${b}` : m));
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 8)].filter(Boolean).join('.') + (d.length > 8 ? `/${d.slice(8, 12)}` : '') + (d.length > 12 ? `-${d.slice(12)}` : '');
}

/** Confere os dígitos verificadores. Vazio é aceito: o campo é opcional. */
export function docProblem(v: string): string {
  const d = clean(v);
  if (!d) return '';
  const digit = (part: string, weights: number[]) => {
    const r = [...part].reduce((s, c, i) => s + (c.charCodeAt(0) - 48) * weights[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const same = new Set(d).size === 1;
  if (d.length === 11 && /^\d+$/.test(d)) {
    const w = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2], a = digit(d.slice(0, 9), w.slice(1)), b = digit(d.slice(0, 10), w);
    return !same && d.endsWith(`${a}${b}`) ? '' : 'CPF inválido. Confira os números.';
  }
  if (d.length === 14 && /^[0-9A-Z]{12}\d{2}$/.test(d)) {
    const w = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], a = digit(d.slice(0, 12), w.slice(1)), b = digit(d.slice(0, 13), w);
    return !same && d.endsWith(`${a}${b}`) ? '' : 'CNPJ inválido. Confira os números.';
  }
  return 'Digite um CNPJ com 14 caracteres ou um CPF com 11.';
}

export function formatPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length < 3) return d;
  const cut = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, cut)}${d.length > cut ? `-${d.slice(cut)}` : ''}`;
}

export const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
