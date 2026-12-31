import type { Col } from '../pasta/Grid';
import { reais, type TankKind } from './tanks';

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
export const sizes = (q: Record<string, number>) => Object.entries(q).map(([u, n]) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${u}`).join(' e ');
/** As colunas da planilha. O lançamento de antes de existir o descarte aparece, mas não soma: não se sabe se era perda ou acerto. */
export const lossColumns: Col<Loss>[] = [{ key: 'data', name: 'Data', v: (x) => x.data, date: true }, { key: 'tipo', name: 'Tipo', v: (x) => SOURCE[x.fonte].split(':')[0], pick: true }, { key: 'lugar', name: 'Tonel ou produto', v: (x) => x.lugar, pick: true }, { key: 'qtd', name: 'Quantidade', right: true, v: (x) => Number(x.qtd), text: (x) => sizes({ [x.unidade]: Number(x.qtd) }) }, { key: 'motivo', name: 'Motivo', v: (x) => (x.antiga ? 'Perda ou acerto (antigo, fora da soma)' : x.motivo), pick: true }, { key: 'valor', name: 'Valor', right: true, v: (x) => (x.valor === null || x.antiga ? null : Number(x.valor)), text: (x) => (x.antiga ? '' : x.valor === null ? 'sem preço' : reais(Number(x.valor))), sum: (n) => (n ? reais(n) : '') }, { key: 'obs', name: 'Observação', v: (x) => x.observacao }, { key: 'por', name: 'Lançado por', v: (x) => x.por_nome, pick: true }];
