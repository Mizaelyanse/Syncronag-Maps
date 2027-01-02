import { useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { num } from '../solo/store';
import { limitsOf } from './restrict';
import type { Item, Used } from './store';

/** Uma compra de um produto: a nota, o lote e a receita dela. */
export type Batch = { id: string; item: string; lote: string; /** O último dia do mês que está na embalagem. */ validade: string | null; nota: string; fornecedor: string; receita: string; agronomo: string; receita_em: string | null; quantidade: number; saldo: number; criado_em: string };
export const BATCH_COLUMNS = 'id,item,lote,validade,nota,fornecedor,receita,agronomo,receita_em,quantidade,saldo,criado_em';
/** A ficha do defensivo. `fecha`: por quantas horas ninguém entra no talhão. */
export type Sheet = { registro?: string; ingrediente?: string; classe?: string; toxicidade?: string; fecha: number };
export const CLOSED_HOURS = 48;
/** Categorias que pedem ficha, lote e nota. */
export const CHEM = ['Herbicida', 'Inseticida', 'Fungicida', 'Acaricida', 'Nematicida', 'Bactericida', 'Formicida', 'Regulador de crescimento', 'Biológico'];
export const isChem = (i: Pick<Item, 'categoria' | 'ficha'>) => !!i.ficha || CHEM.includes(i.categoria);
/** A classe da lista oficial, no nome que o Estoque usa. */
export function categoryOf(classe: string): string {
  const c = classe.toLowerCase();
  if (/biol[oó]gic|ferom[oô]nio/.test(c)) return 'Biológico';
  return ([['herbicida', 'Herbicida'], ['inseticida', 'Inseticida'], ['fungicida', 'Fungicida'], ['acaricida', 'Acaricida'], ['nematicida', 'Nematicida'], ['bactericida', 'Bactericida'], ['formicida', 'Formicida'], ['cupinicida', 'Inseticida'], ['regulador', 'Regulador de crescimento'], ['adjuvante', 'Adjuvante']] as const).map(([k, v]) => [c.indexOf(k), v] as const).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1] ?? 'Outro';
}

/** "10/2028" ou "10/28" vira o último dia do mês. Vazio quando não dá para entender. */
export function monthEnd(text: string): string {
  const m = text.trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{2}|\d{4})$/), month = m ? +m[1] : 0, year = m ? (m[2].length === 2 ? 2000 + +m[2] : +m[2]) : 0;
  if (month < 1 || month > 12 || year < 2000 || year > 2099) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(new Date(year, month, 0).getDate()).padStart(2, '0')}`;
}
export const monthText = (d: string | null | undefined) => (d ? `${d.slice(5, 7)}/${d.slice(0, 4)}` : '');

export type Share = { batch: Batch | null; q: number };
/** De quais lotes vai sair. A mesma ordem do servidor: o escolhido, o que entrou sem lote, e o que vence antes, deixando o vencido por último. */
export function plan(q: number, item: string, saldo: number, batches: Batch[], day: string, first: string[] = []): Share[] {
  const mine = batches.filter((b) => b.item === item && b.saldo > 0), out: Share[] = [], left = new Map(mine.map((b) => [b.id, b.saldo]));
  let need = q;
  const take = (b: Batch) => { const n = Math.min(need, left.get(b.id)!); if (n <= 0) return; left.set(b.id, left.get(b.id)! - n); need -= n; const had = out.find((x) => x.batch?.id === b.id); if (had) had.q += n; else out.push({ batch: b, q: n }); };
  for (const id of first) { const b = mine.find((x) => x.id === id); if (b) take(b); }
  const loose = Math.min(need, Math.max(0, saldo - mine.reduce((s, b) => s + b.saldo, 0)));
  if (loose > 1e-9) { out.push({ batch: null, q: loose }); need -= loose; }
  const late = (b: Batch) => +!!(b.validade && b.validade < day);
  for (const b of [...mine].sort((a, b) => late(a) - late(b) || (a.validade ?? '9').localeCompare(b.validade ?? '9') || a.criado_em.localeCompare(b.criado_em))) take(b);
  return out;
}

export type Note = { /** para: pede um motivo para enviar. falta: só avisa. saiba: informação. */ level: 'para' | 'falta' | 'saiba'; title: string; text: string };
const name = (b: Batch) => `lote ${b.lote || 'sem número'}`;
/** O que dizer antes de enviar a ordem. Nada aqui impede o envio. */
export function review({ lines, items, batches, day, coffee, closed }: { lines: { item: string; q: number; first?: string[] }[]; items: Item[]; batches: Batch[]; day: string; /** O talhão é de café: vale a lista do protocolo. */ coffee: boolean; /** "04/01, 10:20" */ closed?: string }): { notes: Note[]; used: string } {
  const notes: Note[] = [], used: string[] = [];
  if (closed) notes.push({ level: 'falta', title: `Talhão fechado até ${closed}`, text: 'Foi pulverizado há pouco. Quem entrar antes precisa estar com o EPI.' });
  for (const l of lines) {
    const i = items.find((x) => x.id === l.item);
    if (!i || !isChem(i)) continue;
    if (coffee) for (const x of limitsOf(i.ficha?.ingrediente ?? i.nome)) notes.push(x.level === 'nunca' ? { level: 'para', title: 'Restrito no protocolo do café', text: `${i.nome}: ${x.name} está na lista de não usar da GCP.` } : { level: 'saiba', title: `${i.nome} é para reduzir até 2030`, text: `${x.name} está na lista da GCP. Pode usar.` });
    if (!i.ficha) notes.push({ level: 'falta', title: `${i.nome} está sem a ficha`, text: 'Em Estoque, toque em Editar e escolha o produto na lista.' });
    if (!(l.q > 0)) continue;
    const from = plan(l.q, i.id, i.saldo, batches, day, l.first);
    for (const { batch: b, q } of from) {
      if (!b) { notes.push({ level: 'falta', title: `${i.nome} sem nota e sem lote`, text: `${num(q, 3)} ${i.unidade} entraram no Estoque sem essa informação.` }); continue; }
      if (b.validade && b.validade < day) notes.push({ level: 'para', title: 'Lote vencido', text: `${i.nome}: ${name(b)} venceu em ${monthText(b.validade)}.` });
      if (!b.nota || !b.receita) notes.push({ level: 'falta', title: `Falta ${[!b.nota && 'a nota', !b.receita && 'a receita'].filter(Boolean).join(' e ')}`, text: `${i.nome}, ${name(b)}. Dá para preencher depois, no Estoque.` });
      used.push(`L${name(b).slice(1)}${b.receita ? `, receita ${b.receita}` : ''}`);
    }
  }
  return { notes: notes.sort((a, b) => 'pfs'.indexOf(a.level[0]) - 'pfs'.indexOf(b.level[0])), used: used.join('. ') };
}

/** Os lotes que uma ordem usou, em palavras, para a ficha da aplicação. */
export function batchRows(list: Used[], batches: Batch[]): [string, string][] {
  const out: [string, string][] = [];
  for (const p of list) for (const s of p.lotes ?? []) {
    const b = batches.find((x) => x.id === s.id);
    if (b) out.push([p.nome, [`${num(Number(s.q), 3)} ${p.unidade}`, `lote ${b.lote || 'sem número'}`, b.validade && `vale até ${monthText(b.validade)}`, b.nota && `nota ${b.nota}${b.fornecedor ? `, ${b.fornecedor}` : ''}`, b.receita ? `receita ${b.receita}${b.agronomo ? `, ${b.agronomo}` : ''}` : 'sem receita'].filter(Boolean).join(', ')]);
  }
  return out;
}

/** Os lotes de uma ordem, inclusive os que já acabaram. Só quem cuida das ordens recebe. */
export function useBatchesOf(list: Used[] | undefined): Batch[] {
  const ids = [...new Set((list ?? []).flatMap((p) => (p.lotes ?? []).map((s) => s.id)))].sort().join(), [got, setGot] = useState<Batch[]>([]);
  useEffect(() => { if (!ids || !cloud) return setGot([]); let live = true; cloud.from('estoque_lotes').select(BATCH_COLUMNS).in('id', ids.split(',')).then(({ data }) => { if (live && Array.isArray(data)) setGot(data as Batch[]); }); return () => { live = false; }; }, [ids]);
  return got;
}
