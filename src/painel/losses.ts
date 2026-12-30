import type { TankKind } from './tanks';

/** Motivos prontos de cada tonel. "Outro" pede a explicação. */
export const REASONS: Record<TankKind | 'estoque', string[]> = {
  leite: ['Laticínio recusou', 'Azedou', 'Remédio na vaca', 'Vazou ou derramou', 'Outro'],
  combustivel: ['Vazou ou derramou', 'Água ou sujeira', 'Outro'],
  colheita: ['Mofou', 'Praga', 'Molhou', 'Derramou', 'Outro'],
  beneficiamento: ['Mofou', 'Molhou', 'Rato ou praga', 'Venceu', 'Outro'],
  estoque: ['Venceu', 'Vazou ou derramou', 'Molhou', 'Embalagem rasgada', 'Outro'],
};
export type Loss = { id: string; fonte: TankKind | 'estoque'; lugar: string; data: string; motivo: string; observacao: string; por_nome: string; qtd: number; unidade: string; valor: number | null; /** Lançada antes de existir o descarte: aparece, mas não soma. */ antiga: boolean };
export const SOURCE: Record<Loss['fonte'], string> = { leite: 'Leite', beneficiamento: 'Ração', combustivel: 'Diesel', colheita: 'Colheita', estoque: 'Estoque: veneno, adubo e outros' };
export type Sum = { name: string; valor: number; /** Quantidade de cada medida. */ qtd: Record<string, number>; /** Parte sem preço, por medida. */ sem: Record<string, number>; n: number };
/** Soma por qualquer divisão, do que custou mais para o que custou menos. */
export function lossBy(list: Loss[], key: (x: Loss) => string): Sum[] {
  const map = new Map<string, Sum>();
  for (const x of list) {
    if (x.antiga) continue;
    const k = key(x), s = map.get(k) ?? { name: k, valor: 0, qtd: {}, sem: {}, n: 0 }, q = Number(x.qtd);
    s.n++; s.qtd[x.unidade] = (s.qtd[x.unidade] ?? 0) + q;
    if (x.valor === null) s.sem[x.unidade] = (s.sem[x.unidade] ?? 0) + q; else s.valor += Number(x.valor);
    map.set(k, s);
  }
  return [...map.values()].sort((a, b) => b.valor - a.valor || b.n - a.n);
}
export const sizes = (q: Record<string, number>) => Object.entries(q).map(([u, n]) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${u}`).join(' e ');
