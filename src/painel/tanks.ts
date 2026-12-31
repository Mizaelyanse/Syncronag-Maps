export type TankKind = 'leite' | 'combustivel' | 'colheita' | 'beneficiamento';
/** Silo ou tonel que o Escritório criou. Diesel em litros, o resto em quilos. */
export type Tank = { /** A empresa dele: de quem se compra ou para quem se vende. */ armazem?: string | null; /** Produção ou consumo da própria fazenda, sem empresa. */ proprio?: boolean; id: string; nome: string; tipo: TankKind; capacidade: number; /** `estoque`: acompanha o saldo de um produto, sem entrada nem saída aqui. */ origem: 'manual' | 'estoque'; ref: string | null; entrou: number; saiu: number; /** Só no diesel: chegou aqui, a chefia é avisado para comprar. */ minimo: number | null; /** Operadores que podem dar saída. */ liberados: string[] | null; /** Operadores que podem dar entrada, só em leite e ração. */ entram?: string[] | null; /** O que está guardado, no silo de colheita. */ cultura?: string | null; criado_em: string; /** Fazenda ou curral dono do custo. */ centro?: string | null };
/** Fazenda ou curral que pode ser dono de um tonel. */
export type Center = { id: string; name: string; pen: boolean };
export type Stocked = { id: string; nome: string; categoria: string; unidade: string; saldo: number };
export type Move = { /** Descarte: sai do tonel e soma em Perdas. */ motivo?: string | null; /** Acerto de contagem. */ acerto?: boolean | null; armazem?: string | null; /** A ordenha que pôs o leite no tanque. */ ordenhas?: { id: string }[]; curral?: string | null; /** Leite vendido, por litro. Só ADM e Escritório recebem. */ tonel_vendas?: { preco: number; valor: number } | null; id: string; tonel: string; tipo: 'entrada' | 'saida'; quantidade: number; data: string; observacao: string; /** De onde veio. */ origem?: string; colheita: string | null; por_nome: string; criado_em: string; /** O operador lançou errado e pediu para excluir. */ exclusao?: { nome: string; em: string; recusou?: string } | null; /** Para qual máquina saiu. */ maquina?: string | null; maquina_nome?: string; /** Armazém, ou lugar da fazenda. */ destino?: string; fornecedor?: string; nota?: string; /** Só ADM e Escritório recebem. */ tonel_custos?: { preco: number | null; valor: number | null } | null };
export type Fleet = { id: string; nome: string; identificacao: string; tipo: string };
export const fleetName = (f: Fleet) => `${f.nome}${f.identificacao ? ` (${f.identificacao})` : ''}`;
export const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const waiting = (m: Move) => !!m.exclusao && !m.exclusao.recusou;
/** Cada tipo com a sua cor por fora e o que costuma ter dentro. */
export const TANKS: { id: TankKind; name: string; hint: string; color: string }[] = [
  { id: 'leite', name: 'Leite', hint: 'Tanque de resfriamento', color: 'var(--milk, #fff)' },
  { id: 'combustivel', name: 'Diesel', hint: 'Tambor', color: '#e0352b' },
  { id: 'colheita', name: 'Colheita', hint: 'Silo de fundo plano', color: '#dc8219' },
  { id: 'beneficiamento', name: 'Ração', hint: 'Silo com funil', color: '#63a838' },
];
/** "Colheita de soja", ou só o tipo. */
export const tankLabel = (t: Pick<Tank, 'tipo' | 'cultura'>) => (t.tipo === 'colheita' && t.cultura ? `Colheita de ${t.cultura.toLowerCase()}` : tankOf(t.tipo).name);
/** Com quem é este tonel, no jeito de cada tipo. `own`: o que dizer quando é da própria fazenda; o diesel sempre se compra. */
export const PARTNER: Record<TankKind, { ask: string; hint: string; is: string; own?: string; ownHint?: string; need: string }> = {
  combustivel: { ask: 'De qual empresa vem o diesel', hint: 'Nome do posto ou fornecedor', is: 'Vem de', need: 'Escolha de qual empresa vem o diesel. Se ela não está na lista, cadastre primeiro.' },
  leite: { ask: 'Para qual laticínio vai o leite', hint: 'Nome do laticínio ou cooperativa', is: 'Vai para', own: 'Fica na própria fazenda', ownHint: 'Consumo, bezerros ou queijo feito aqui', need: 'Escolha o laticínio, ou diga que fica na própria fazenda.' },
  colheita: { ask: 'De quem é a colheita', hint: 'Nome da empresa', is: 'Vem de', own: 'Produção própria', ownHint: 'Colhida nos talhões da fazenda', need: 'Escolha a empresa, ou diga que é produção própria.' },
  beneficiamento: { ask: 'De onde vem a ração', hint: 'Nome do fornecedor', is: 'Vem de', own: 'Produção própria', ownHint: 'Feita na fazenda: milho, silagem, fruta, resto de cultura', need: 'Escolha de qual empresa vem a ração, ou diga que é produção própria.' },
};
export const tankOf = (k: TankKind) => TANKS.find((t) => t.id === k) ?? TANKS[2];

/** Quantos quilos vale uma unidade. Nulo quando não dá para saber, como "un". A saca é a de 60 kg. */
export function kiloOf(unit: string, fuel = false): number | null {
  const u = unit.trim().toLowerCase();
  return ({ kg: 1, g: 0.001, t: 1000, ton: 1000, sc: 60, saca: 60, sacas: 60, saco: 60, '@': 15, l: fuel ? 0.84 : 1, ml: fuel ? 0.00084 : 0.001 } as Record<string, number>)[u] ?? null;
}

export type Filled = { tank: Tank; amount: number; level: number; /** O produto do estoque ligado a ele não existe mais. */ lost: boolean };
export function fillOf(tank: Tank, stock: Stocked[]): Filled {
  const item = tank.origem === 'estoque' ? stock.find((s) => s.id === tank.ref) : undefined, k = item ? kiloOf(item.unidade, item.categoria === 'Combustível') : null, lost = tank.origem === 'estoque' && !k;
  const amount = Math.max(0, tank.origem === 'estoque' ? (k ? (Number(item!.saldo) * k) / (tank.tipo === 'combustivel' ? 0.84 : 1) : 0) : Number(tank.entrou) - Number(tank.saiu));
  return { tank, amount, level: Math.min(1, amount / (Number(tank.capacidade) || 1)), lost };
}
/** Diesel ou ração no limite ou abaixo dele. */
export const isLow = (f: Filled) => (f.tank.tipo === 'combustivel' || f.tank.tipo === 'beneficiamento') && !!f.tank.minimo && !f.lost && f.amount <= Number(f.tank.minimo);
/** Leite da ordenha e ração de silagem própria: o operador autorizado também dá entrada. */
export const takesIn = (k: TankKind) => k === 'leite' || k === 'beneficiamento';
/** Em que se mede cada tipo: diesel em litros, o resto em quilos. */
export const unitOf = (k: TankKind) => (k === 'combustivel' ? 'litros' : 'kg');
export const amountOf = (n: number, k: TankKind) => `${Math.round(n).toLocaleString('pt-BR')} ${unitOf(k)}`;
/** Quilos por litro: o leite é guardado em quilos, e o operador pode digitar em litros. */
export const DENSITY: Partial<Record<TankKind, number>> = { leite: 1.03 };
/** Como a pessoa fala: o leite em litros, mesmo guardado em quilos. */
export const sizeOf = (n: number, k: TankKind) => (DENSITY[k] ? `${Math.round(n / DENSITY[k]!).toLocaleString('pt-BR')} litros` : amountOf(n, k));

/** Quanto está cheio, como aparece na tela. */
export const fullness = (level: number) => `${Math.floor(level * 100 + 1e-6)}%`;
