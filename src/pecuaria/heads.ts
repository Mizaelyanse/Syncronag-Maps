import { farmDate } from '../zone';

const br = (iso: string) => iso.split('-').reverse().join('/');

export type Species = 'bovino' | 'bufalo' | 'equino' | 'ovino' | 'caprino' | 'suino' | 'ave' | 'outro';
export const SPECIES: { id: Species; name: string; female: string; male: string }[] = [
  { id: 'bovino', name: 'Bovino', female: 'Vaca', male: 'Boi' }, { id: 'equino', name: 'Cavalo', female: 'Égua', male: 'Cavalo' }, { id: 'ovino', name: 'Carneiro', female: 'Ovelha', male: 'Carneiro' }, { id: 'caprino', name: 'Cabra', female: 'Cabra', male: 'Bode' },
  { id: 'bufalo', name: 'Búfalo', female: 'Búfala', male: 'Búfalo' }, { id: 'suino', name: 'Porco', female: 'Porca', male: 'Porco' }, { id: 'ave', name: 'Ave', female: 'Galinha', male: 'Galo' }, { id: 'outro', name: 'Outro animal', female: 'Fêmea', male: 'Macho' },
];
export type Health = 'saudavel' | 'observacao' | 'tratamento';
export const HEALTH: Record<Health, string> = { saudavel: 'Saudável', observacao: 'Em observação', tratamento: 'Em tratamento' };
export type Lot = { id: string; curral: string; area: string | null; nome: string; especie: Species; /** Cabeças sem cadastro uma a uma. */ cabecas: number; /** Cabeças em outra área, depois de um giro: área e quantas. */ fora: Record<string, number>; carencia_ate: string | null; carne_ate: string | null; ativo: boolean };
export type Animal = { id: string; curral: string; area: string | null; lote: string | null; numero: string; /** Identificação do governo, separada do brinco da fazenda. */ oficial?: string; nome: string; especie: Species; raca: string; sexo: 'F' | 'M'; nascimento: string | null; mae: string | null; /** Do rebanho, ou só o nome: sêmen, touro de fora. */ pai?: string | null; pai_nome?: string; peso: number | null; saude: Health; prenhe: boolean; parto_previsto: string | null; /** Em lactação. */ leite: boolean; carencia_ate: string | null; carne_ate: string | null; observacao: string; situacao: 'ativo' | 'vendido' | 'morto' | 'transferido' | 'outro'; baixa_em: string | null };
export type EventKind = 'peso' | 'saude' | 'vacina' | 'medicacao' | 'receita' | 'prenhez' | 'parto' | 'baixa' | 'nota' | 'cobertura' | 'chegada';
export const EVENTS: Record<EventKind, string> = { medicacao: 'Medicação', vacina: 'Vacina', receita: 'Receita', peso: 'Pesagem', saude: 'Saúde', prenhez: 'Prenhez', parto: 'Parto', baixa: 'Baixa', nota: 'Anotação', cobertura: 'Inseminação ou cobertura', chegada: 'De onde veio' };
export type HerdEvent = { id: string; animal: string | null; lote: string | null; tipo: EventKind; data: string; texto: string; quantidade: number | null; unidade: string; carencia_ate: string | null; proxima: string | null; veterinario: string; crmv: string; ate: string | null; por_nome: string; item?: string | null; carne_ate?: string | null; /** Só ADM e Escritório recebem. */ pecuaria_custos?: { valor: number | null; venda: number | null; compra?: number | null } | null };
export const EVENT_COLUMNS = 'id,criado_em,animal,lote,tipo,data,texto,quantidade,unidade,carencia_ate,carne_ate,item,proxima,veterinario,crmv,ate,por_nome,pecuaria_custos(valor,venda,compra)';
export type Milking = { id: string; animal: string | null; lote: string | null; data: string; turno: 'manha' | 'tarde' | 'noite'; litros: number; destino: 'tanque' | 'medida' | 'descarte'; movimento: string | null; por_nome: string };
export const TURNS: Record<Milking['turno'], string> = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
export type HerdTank = { id: string; nome: string; tipo: 'leite' | 'beneficiamento'; capacidade: number; tem: number; centro: string | null };
export type Medicine = { id: string; nome: string; unidade: string; saldo: number };
export type Pen = { id: string; name: string };
type Share = { racao: number | null; remedio: number | null; kg: number };
export type Costs = Record<'racao' | 'racao_kg' | 'sem_preco' | 'remedio' | 'diesel' | 'vendas' | 'tanque' | 'descarte', number> & { /** Leite que saiu para o laticínio. */ vendido?: { litros: number; valor: number; sem_preco: number }; lotes: (Share & { lote: string | null })[]; animais: (Share & { animal: string; litros: number | null })[] };

/** O dia na fazenda: o aparelho pode estar em outro fuso, mas o servidor confere por este. */
export const farmDay = (add = 0) => farmDate(Date.now() + add * 864e5);
/** Bovino e búfalo com menos de um ano são bezerros. */
export const kindName = (a: Pick<Animal, 'especie' | 'sexo'> & { nascimento?: string | null }) => { if ((a.especie === 'bovino' || a.especie === 'bufalo') && a.nascimento && a.nascimento > farmDay(-365)) return a.sexo === 'F' ? 'Bezerra' : 'Bezerro'; const s = SPECIES.find((x) => x.id === a.especie) ?? SPECIES[7]; return a.sexo === 'F' ? s.female : s.male; };
/** Os dois números, para a busca: o do brinco e o oficial. */
export const bothNumbers = (a: Pick<Animal, 'numero' | 'oficial'>) => (a.oficial ? `${a.numero} ${a.oficial}` : a.numero);
export const cleanOfficial = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 30);
export const animalTitle = (a: Pick<Animal, 'numero' | 'nome'>) => `${a.numero}${a.nome ? `, ${a.nome}` : ''}`;
/** Leite que ainda não pode ir para o tanque. */
export const held = (x: { carencia_ate: string | null }, day = farmDay()) => !!x.carencia_ate && x.carencia_ate >= day;
export const freeOn = (until: string) => { const d = new Date(`${until}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return br(d.toISOString().slice(0, 10)); };
/** "3 anos", "5 meses", "12 dias". */
export function ageOf(born: string, now = new Date()): string {
  const [y, m, d] = born.split('-').map(Number), months = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0), days = Math.max(0, Math.round((+new Date(now.getFullYear(), now.getMonth(), now.getDate()) - +new Date(y, m - 1, d)) / 864e5));
  const say = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return months >= 24 ? say(Math.floor(months / 12), 'ano', 'anos') : months >= 2 ? say(months, 'mês', 'meses') : say(days, 'dia', 'dias');
}
/** Onde o animal está: o lugar próprio, se girou, ou o do lote. */
export const areaOf = (a: Pick<Animal, 'area' | 'lote'>, lots: Pick<Lot, 'id' | 'area'>[]) => a.area ?? lots.find((l) => l.id === a.lote)?.area ?? null;
/** Cabeças sem cadastro, por lugar. */
export function looseAt(l: Pick<Lot, 'area' | 'cabecas' | 'fora'>): [string | null, number][] {
  const out = Object.entries(l.fora ?? {}), home = l.cabecas - out.reduce((n, [, q]) => n + q, 0);
  return [...(home > 0 ? [[l.area, home] as [string | null, number]] : []), ...out];
}
/** Quantas cabeças há em cada lugar: por lote, por área do mapa e no curral todo. */
export function countHeads(curral: string, animals: Animal[], lots: Lot[]) {
  const here = animals.filter((a) => a.curral === curral && a.situacao === 'ativo'), mine = lots.filter((l) => l.curral === curral && l.ativo), lot = new Map(mine.map((l) => [l.id, l.cabecas])), area = new Map<string, number>(), add = (k: string | null, n: number) => { if (k && n) area.set(k, (area.get(k) ?? 0) + n); };
  for (const a of here) { if (a.lote) lot.set(a.lote, (lot.get(a.lote) ?? 0) + 1); add(areaOf(a, mine), 1); }
  for (const l of mine) for (const [k, n] of looseAt(l)) add(k, n);
  return { total: here.length + mine.reduce((n, l) => n + l.cabecas, 0), lot, area };
}
export type Group = { lot: Lot | null; animals: Animal[]; loose: number };
/** Quem está em uma área, junto por lote. `null` é quem não tem lugar definido. */
export function groupsAt(curral: string, area: string | null, animals: Animal[], lots: Lot[]): Group[] {
  const mine = lots.filter((l) => l.curral === curral && l.ativo), here = animals.filter((a) => a.curral === curral && a.situacao === 'ativo' && areaOf(a, mine) === area);
  return [...mine.map((lot) => ({ lot, animals: here.filter((a) => a.lote === lot.id), loose: looseAt(lot).find(([k]) => k === area)?.[1] ?? 0 })), { lot: null, animals: here.filter((a) => !a.lote || !mine.some((l) => l.id === a.lote)), loose: 0 }].filter((g) => g.animals.length + g.loose > 0);
}
/** Espécies que dão leite. */
export const MILKS: Species[] = ['bovino', 'bufalo', 'caprino', 'ovino'];
/** O animal pode entrar neste lote. "Outro animal" é o lote misturado. */
export const fits = (l: Pick<Lot, 'especie'>, s: Species) => l.especie === s || l.especie === 'outro';
/** Cabeças do lote com leite em carência hoje: as cadastradas, uma a uma, e as sem cadastro, pelo lote. */
export const heldIn = (l: Lot, inside: Animal[]) => inside.filter((a) => held(a)).length + (held(l) ? l.cabecas : 0);
export const heads = (n: number) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'animal' : 'animais'}`;

