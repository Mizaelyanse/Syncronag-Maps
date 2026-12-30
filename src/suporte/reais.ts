/** "1.000,00" e "1000" viram número. */
export const emReais = (v: string) => { const t = v.replace(/[R$\s]/g, ''); return t ? Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t) : NaN; };
