import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { parseNum } from '../num';

/** O que não passa por uma OS: energia, oficina, frete, arrendamento. De um talhão, ou da fazenda inteira. */
export type Account = { id: string; campo: string | null; fazenda: string | null; data: string; descricao: string; quem: string; nota: string; valor: number; por_nome?: string };
export const accountFail = (e: { message: string } | null) => { if (e) throw new Error(e.message.includes('CONTA_ACESSO') ? 'Só o Escritório e a chefia lançam contas.' : e.message.includes('CONTA_DATA') ? 'Confira a data.' : e.message.includes('CONTA_VALOR') ? 'Confira o valor.' : e.message.includes('CONTA_LUGAR') ? 'Este talhão não existe mais.' : e.message.includes('CONTA_LIMITE') ? 'Cole até 500 linhas por vez.' : 'Não consegui gravar. Verifique a internet e tente de novo.'); };
export function useAccounts(on: boolean) {
  const [list, setList] = useState<Account[]>([]);
  const load = useCallback(async () => {
    if (!on || !cloud) return;
    const all: Account[] = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await cloud.from('contas').select('id,campo,fazenda,data,descricao,quem,nota,valor,por_nome').order('data').order('id').range(i, i + 999); if (error) return; all.push(...(data as Account[]).map((x) => ({ ...x, valor: Number(x.valor) }))); if (data.length < 1000) break; }
    setList(all);
  }, [on]);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}
/** Dinheiro em planilha: sempre com os centavos. */
export const cents = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Diesel e produto já entram pelos tonéis e pelo Estoque: lançados aqui, o custo sairia dobrado. O frete deles pode. */
export const twice = (s: string) => { const t = flat(s); return !/^(frete|transporte|entrega|conserto|analise)/.test(t) && /\b(diesel|combustivel|oleo diesel|gasolina|adubo|fertilizante|calcario|veneno|defensivo|herbicida|fungicida|inseticida|glifosato|semente|sementes|racao)\b/.test(t); };
export const isSoil = (s: string) => /\banalise/.test(flat(s));

/** "09/10/2026", "9/10/26", "9/10", "2026-10-09" ou o número de série do Excel. Devolve em ISO, ou vazio. */
export function parseDate(v: string, year = new Date().getFullYear()): string {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y = 0, mo = 0, d = 0;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?:\s.*)?$/))) { d = +m[1]; mo = +m[2]; y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : year; }
  else if (/^\d{5}$/.test(t) && +t > 36000 && +t < 60000) return new Date(Date.UTC(1899, 11, 30) + +t * 864e5).toISOString().slice(0, 10);
  else return '';
  const at = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : '';
}
/** "R$ 1.234,56", "312,40", "312.4", "(50,00)". O que não é número dá NaN. */
export function parseMoney(v: string): number {
  const t = v.replace(/R\$|\s|\u00a0/g, '').replace(/^\((.*)\)$/, '$1').replace(/^-/, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(t)) return NaN;
  // planilha em inglês: a vírgula separa o milhar
  if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) return +t.replace(/,/g, '');
  return parseNum(t) ?? NaN;
}
export type Col = 'data' | 'descricao' | 'quem' | 'nota' | 'valor' | '';
export const COLS: Record<Exclude<Col, ''>, string> = { data: 'Data', descricao: 'O que foi', quem: 'Para quem', nota: 'Nota', valor: 'Valor' };
const HEAD: [Exclude<Col, ''>, RegExp][] = [['data', /^(data|dia|vencimento|pagamento|emissao)/], ['valor', /^(valor|total|preco|custo|r\$)/], ['nota', /^(nota|nf|n° nota|numero|documento|doc)/], ['quem', /^(para quem|quem|fornecedor|empresa|favorecido|pago a|credor|cliente)/], ['descricao', /^(o que foi|descri|historico|servico|item|conta|produto|referente|obs)/]];
/** Separa o que foi colado em linhas e colunas, e adivinha o que é cada coluna. */
export function readSheet(text: string): { rows: string[][]; cols: Col[] } {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.replace(/[\t;]/g, '').trim()), sep = lines.some((l) => l.includes('\t')) ? /\t/ : lines.some((l) => l.includes(';')) ? /;/ : /\s{2,}/;
  let rows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1')));
  const n = Math.max(0, ...rows.map((r) => r.length)), cols: Col[] = Array(n).fill('');
  rows = rows.map((r) => [...r, ...Array(n - r.length).fill('')]);
  const free = () => cols.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0), first = rows[0] ?? [];
  if (first.length && !first.some((c) => parseDate(c)) && !first.some((c) => parseMoney(c) > 0) && rows.length > 1) {
    for (const [name, re] of HEAD) { const i = first.findIndex((c, k) => !cols[k] && re.test(flat(c))); if (i >= 0) cols[i] = name; }
    rows = rows.slice(1);
  }
  const part = (i: number, f: (v: string) => boolean) => rows.filter((r) => f(r[i])).length / (rows.length || 1), best = (score: (i: number) => number, least: number) => free().map((i) => ({ i, s: score(i) })).filter((x) => x.s >= least).sort((a, b) => b.s - a.s || b.i - a.i)[0]?.i;
  const put = (name: Exclude<Col, ''>, i: number | undefined) => { if (i !== undefined && !cols.includes(name)) cols[i] = name; };
  if (!cols.includes('data')) put('data', best((i) => part(i, (v) => !!parseDate(v) && /[/.-]/.test(v)) || part(i, (v) => !!parseDate(v)) * 0.5, 0.4));
  // número com centavos vale mais que número de nota
  if (!cols.includes('valor')) put('valor', best((i) => part(i, (v) => parseMoney(v) > 0) * 0.5 + part(i, (v) => /[.,]\d{1,2}$|R\$/.test(v)) * 0.5, 0.4));
  const words = (i: number) => rows.reduce((s, r) => s + (/[a-zà-ú]/i.test(r[i]) ? r[i].length : 0), 0) / (rows.length || 1);
  if (!cols.includes('nota')) put('nota', best((i) => (words(i) < 9 ? part(i, (v) => /\d/.test(v)) : 0), 0.3));
  const texts = free().filter((i) => words(i) > 0);
  if (!cols.includes('descricao')) put('descricao', texts[0]);
  if (!cols.includes('quem')) put('quem', free().filter((i) => words(i) > 0)[0]);
  return { rows, cols };
}
export type Draft = Omit<Account, 'id' | 'campo' | 'fazenda' | 'por_nome'> & { /** O que falta. Vazio está certo. */ bad: string; /** Já existe uma igual. */ again: boolean; /** Parece diesel ou produto. */ warn: boolean };
export function draftsOf(rows: string[][], cols: Col[], known: Account[]): Draft[] {
  const at = (r: string[], c: Col) => { const i = cols.indexOf(c); return i < 0 ? '' : r[i] ?? ''; }, seen = new Set(known.map((k) => `${k.data}|${k.valor.toFixed(2)}|${flat(k.descricao)}`));
  return rows.map((r) => {
    const data = parseDate(at(r, 'data')), v = parseMoney(at(r, 'valor')), valor = Math.round(v * 100) / 100, descricao = at(r, 'descricao').slice(0, 160);
    return { data, valor, descricao, quem: at(r, 'quem').slice(0, 80), nota: at(r, 'nota').slice(0, 40), bad: !data ? 'data' : !(valor > 0) ? 'valor' : descricao.length < 2 ? 'o que foi' : '', again: seen.has(`${data}|${Number.isFinite(valor) ? valor.toFixed(2) : ''}|${flat(descricao)}`), warn: twice(descricao) };
    // linha de total da planilha não é conta
  }).filter((d) => !(d.bad && /^(total|soma|subtotal)/.test(flat(d.descricao || rows.find((r) => r.join('').length)?.[0] || ''))) );
}
