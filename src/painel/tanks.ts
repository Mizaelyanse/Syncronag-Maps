export type TankKind = 'leite' | 'combustivel' | 'colheita' | 'beneficiamento';
/** Silo ou tonel que o Editor criou. Tudo em quilos. */
export type Tank = { id: string; nome: string; tipo: TankKind; capacidade: number; /** `estoque`: acompanha o saldo de um produto, sem entrada nem saída aqui. */ origem: 'manual' | 'estoque'; ref: string | null; entrou: number; saiu: number; criado_em: string };
export type Stocked = { id: string; nome: string; categoria: string; unidade: string; saldo: number };
export type Move = { id: string; tonel: string; tipo: 'entrada' | 'saida'; quantidade: number; data: string; observacao: string; colheita: string | null; por_nome: string; criado_em: string };
/** Cada tipo com a sua cor por fora e o que costuma ter dentro. */
export const TANKS: { id: TankKind; name: string; hint: string; color: string }[] = [
  { id: 'leite', name: 'Leite', hint: 'Tonel branco', color: '#fbf8ef' },
  { id: 'combustivel', name: 'Diesel', hint: 'Tonel vermelho', color: '#e0912a' },
  { id: 'colheita', name: 'Colheita', hint: 'Silo amarelo', color: '#c98f1c' },
  { id: 'beneficiamento', name: 'Despolpa', hint: 'Tanque verde', color: '#8a5230' },
];
export const tankOf = (k: TankKind) => TANKS.find((t) => t.id === k) ?? TANKS[2];

/** Quantos quilos vale uma unidade. Nulo quando não dá para saber, como "un". A saca é a de 60 kg. */
export function kiloOf(unit: string, fuel = false): number | null {
  const u = unit.trim().toLowerCase();
  return ({ kg: 1, g: 0.001, t: 1000, ton: 1000, sc: 60, saca: 60, sacas: 60, saco: 60, '@': 15, l: fuel ? 0.84 : 1, ml: fuel ? 0.00084 : 0.001 } as Record<string, number>)[u] ?? null;
}

export type Filled = { tank: Tank; amount: number; level: number; /** O produto do estoque ligado a ele não existe mais. */ lost: boolean };
export function fillOf(tank: Tank, stock: Stocked[]): Filled {
  const item = tank.origem === 'estoque' ? stock.find((s) => s.id === tank.ref) : undefined, k = item ? kiloOf(item.unidade, item.categoria === 'Combustível') : null, lost = tank.origem === 'estoque' && !k;
  const amount = Math.max(0, tank.origem === 'estoque' ? (k ? Number(item!.saldo) * k : 0) : Number(tank.entrou) - Number(tank.saiu));
  return { tank, amount, level: Math.min(1, amount / (Number(tank.capacidade) || 1)), lost };
}
export const kilos = (n: number) => `${Math.round(n).toLocaleString('pt-BR')} kg`;
