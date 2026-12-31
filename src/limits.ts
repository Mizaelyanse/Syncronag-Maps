import type { Size } from './suporte/store';

/** O que o contrato permite e o que a fazenda usa. A conta é do servidor: supabase/084_limites_do_contrato.sql. */
export type Item = 'gb' | 'area' | 'pessoas' | 'cabecas';
export type Line = { item: Item; uso: number; /** Vazio: sem limite. */ teto: number | null };
export type Excess = { itens: Line[]; desde?: string; prazo: string; travado: boolean; segurado?: string };
export type Kept = { tipo: 'laudo' | 'foto' | 'pdf'; id: string; nome: string; em: string; campo: string | null; bytes: number };
export type Usage = { itens: Line[]; tipos: { tipo: Kept['tipo']; n: number; bytes: number }[]; excesso: Excess | null; arquivos?: Kept[] };
export type Limits = Partial<Record<Item, number>>;
export const ITEM: Record<Item, string> = { gb: 'Armazenamento', area: 'Área', pessoas: 'Pessoas', cabecas: 'Cabeças' };
export const KIND: Record<Kept['tipo'], [string, string]> = { laudo: ['laudo de solo', 'laudos de solo'], foto: ['foto de anotação', 'fotos de anotação'], pdf: ['PDF de anotação', 'PDFs de anotação'] };

const n = (v: number, d = 0) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
/** 640 KB, 12,4 MB, 1,7 GB. */
export const bytes = (b: number) => (b >= 1e9 ? `${n(b / 1e9, 1)} GB` : b >= 1e6 ? `${n(b / 1e6, 1)} MB` : b > 0 ? `${n(Math.max(1, b / 1e3))} KB` : '0');
export const amount = (i: Item, v: number) => (i === 'gb' ? bytes(v) : i === 'area' ? `${n(v, v < 100 ? 1 : 0)} ha` : n(v));
export const share = (l: Line) => (l.teto ? l.uso / l.teto : 0);
/** Azul até 80%, amarelo até o limite, vermelho no limite. */
export const level = (part: number): 'ok' | 'perto' | 'cheio' => (part >= 1 ? 'cheio' : part >= 0.8 ? 'perto' : 'ok');
/** Quase cheio nunca aparece como cheio, e pouco uso nunca aparece como nada. */
export const percent = (part: number) => (part >= 1 ? `${Math.floor(part * 100)}%` : part > 0 && part < 0.01 ? '1%' : `${Math.min(99, Math.round(part * 100))}%`);
export const overText = (l: Line[]) => l.map((x) => (x.item === 'gb' ? `${amount('gb', x.uso)} de ${amount('gb', x.teto!)}` : `${amount(x.item, x.uso)}${x.item === 'area' ? '' : ` ${ITEM[x.item].toLowerCase()}`}, e o contrato vai até ${amount(x.item, x.teto!)}`)).join('. ');
export const until = (iso: string, now = Date.now()) => { const d = new Date(iso), day = (t: number) => new Date(t).toDateString(), hour = `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`; return `${day(+d) === day(now) ? 'hoje' : day(+d) === day(now + 864e5) ? 'amanhã' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, às ${hour}`; };

/** Quanto cada porte dá. O espaço dos dois setores soma; pessoas valem as do maior. Máquina não tem limite. */
export function limitsOf(sizes: Size[]): Limits {
  const people = sizes.map((s) => s.pessoas).filter((x): x is number => x != null), ate = (s: 'lavoura' | 'pecuaria') => sizes.find((x) => x.setor === s)?.ate ?? undefined;
  const out: Limits = { gb: sizes.reduce((t, s) => t + Number(s.gb ?? 0), 0) || 5, area: ate('lavoura'), cabecas: ate('pecuaria'), pessoas: people.length ? Math.max(...people) : undefined };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
/** Sugestão para o tamanho do cliente: o porte certo e, se ele tem mais gente que o porte, 1 GB a mais para cada 10 pessoas. */
export function suggest(porte: Size[], want: { pessoas?: number }): { limits: Limits; why: string } {
  const base = limitsOf(porte), extra = Math.max(0, (want.pessoas ?? 0) - (base.pessoas ?? Infinity)), gb = (base.gb ?? 5) + Math.ceil(extra / 10);
  return { limits: { ...base, gb, ...(base.pessoas !== undefined && { pessoas: Math.max(base.pessoas, want.pessoas ?? 0) }) }, why: `${porte.map((s) => s.nome).join(' e ')}${extra ? `, com ${extra} ${extra === 1 ? 'pessoa' : 'pessoas'} além do porte` : ''}. ${n(gb * 1000)} laudos em PDF de 1 MB, mais ou menos.` };
}
/** Só o que foge do porte precisa ser guardado: assim, mudar o porte muda o resto. */
export const custom = (l: Limits, base: Limits): Limits => Object.fromEntries(Object.entries(l).filter(([k, v]) => v !== base[k as Item])) as Limits;
