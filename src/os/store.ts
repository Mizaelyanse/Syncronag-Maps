import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import { canEdit, seesCosts } from '../roles';
import type { User } from '../session';
import { ordersKey, read, write } from '../storage';
import { plain } from '../find';
import { pct } from '../servico/paint';
import { handsOn } from '../servico/hands';
import { SITUATION, situationOf, type Situation } from '../servico/situation';
import { quietFor, quietText } from '../servico/quiet';
import type { Kind, Service } from '../servico/store';

export type Level = 1 | 2 | 3;
export const LEVELS: { id: Level; name: string }[] = [{ id: 1, name: 'Urgente' }, { id: 2, name: 'Importante' }, { id: 3, name: 'Pode esperar' }];
/** Campo das ordens que não são em talhão. */
export const LOCAL = 'local';
export type Used = { item: string; nome: string; unidade: string; quantidade: number };
/** Vazio quer dizer que falta um valor para calcular, e não que custou zero. */
export type Cost = { mao_obra: number | null; diesel: number | null; produtos: number };
export type Moved = { de: string; para: string; motivo: string | null; por: string | null; em: string };
export type Order = {
  id: string; campo: string; safra: string | null; numero: string; tipo: string; data: string; inicio: string; fim: string; area: number | null;
  /** Falta fechar. Enquanto isso, `hor_final` repete o inicial. */ aberta: boolean; data_final: string | null; /** Só nas ordens em duas etapas: antes valiam `inicio` e `fim`. */ horas: number | null;
  /** Vazio: para quem puder. */ funcionario: string | null; funcionario_nome: string; /** Da Lista: por dia, sem hora. */ por_dia?: boolean | null; /** Surgiu na hora, e o operador abriu. */ aberta_por_operador?: boolean | null; /** Terminou sem dizer quanto usou. */ falta_produto?: boolean | null; /** Ninguém conferiu em 2 dias úteis. */ sem_conferencia?: boolean | null; maquina: string | null; maquina_nome: string; implemento: string | null; implemento_nome: string;
  hor_inicial: number | null; hor_final: number | null; diesel_gasto: number | null; abastecido: number | null; tanque: string | null; diesel_preco: number | null;
  observacao: string; por_nome: string; /** Serviço braçal: sem máquina, com uma ou mais pessoas. */ bracal?: boolean | null; prioridade?: Level | null; /** Quem mais está nela, além do funcionário. */ equipe?: { id: string; nome: string }[] | null; /** Quando não é em talhão: "Silo 2". */ local?: string | null;
  /** O que vai para o celular. Sem `enviada_em`, está guardada no cronograma. */ missao?: object | null; enviada_em?: string | null; exclusao?: { nome: string; em: string; motivo: string; recusou?: string } | null; /** Trocas de dia. */ mudancas?: Moved[] | null; /** Quem finalizou. Vazio em uma fechada: encerrou sozinha, ou é de antes da 1.69. */ conferida_em?: string | null; conferida_por?: string | null; /** Quando o operador disse que terminou. */ terminou_em?: string | null; ordens_produtos: Used[]; /** Só a chefia recebe. */ ordens_custos: Cost | null;
};
const COLUMNS = 'id,campo,safra,numero,tipo,data,inicio,fim,aberta,data_final,horas,area,funcionario,funcionario_nome,maquina,maquina_nome,implemento,implemento_nome,hor_inicial,hor_final,diesel_gasto,abastecido,tanque,diesel_preco,observacao,por_nome,bracal,prioridade,equipe,local,missao,enviada_em,exclusao,por_dia,aberta_por_operador,falta_produto,sem_conferencia,mudancas,conferida_em,conferida_por,terminou_em,ordens_produtos(item,nome,unidade,quantidade),ordens_custos(mao_obra,diesel,produtos)';

export type Worker = { id: string; nome: string; cargo: string; ativo: boolean; tem_salario: boolean; /** Com que usuário entra no aplicativo. */ usuario: string | null; criado_em?: string };
export type Wage = { funcionario: string; mensal: number; horas: number };
export type Machine = { id: string; classe: 'maquina' | 'implemento'; tipo: string; nome: string; identificacao: string; consumo: number | null; horimetro: number | null; /** Largura de trabalho, em metros. */ largura: number | null; ativo: boolean; criado_em?: string };
export type Item = { id: string; nome: string; categoria: string; unidade: string; minimo: number | null; saldo: number; custo: number; ativo: boolean; criado_em?: string };
export type Move = { /** Descarte. */ motivo?: string | null; id: string; tipo: 'entrada' | 'saida' | 'ajuste'; quantidade: number; valor: number; data: string; ordem: string | null; observacao: string; por_nome: string };

/** Os serviços da ordem, juntos pelo mesmo desenho do acompanhamento. "Outro" não tem pintura. */
export const SERVICES: { kind: Kind | 'outro'; name: string; list: string[] }[] = [
  { kind: 'preparo', name: 'Preparo do solo', list: ['Gradagem', 'Aração', 'Subsolagem', 'Terraplanagem', 'Terraço e curva de nível', 'Calagem', 'Gessagem', 'Limpeza de área'] },
  { kind: 'plantio', name: 'Plantio', list: ['Plantio', 'Replantio'] },
  { kind: 'adubacao', name: 'Adubação', list: ['Adubação de plantio', 'Adubação de cobertura', 'Adubação orgânica', 'Adubação foliar'] },
  { kind: 'pulverizacao', name: 'Pulverização e tratos', list: ['Pulverização', 'Dessecação', 'Aplicação com drone', 'Controle de formiga', 'Capina', 'Roçada'] },
  { kind: 'colheita', name: 'Colheita', list: ['Colheita', 'Transporte da colheita'] },
  { kind: 'outro', name: 'Outros', list: ['Irrigação', 'Poda e desbrota', 'Carreador e estrada', 'Cerca e porteira', 'Outro serviço'] },
];
/** Serviço braçal: sem máquina e sem pintura no mapa. */
export const HAND = ['Capina', 'Cerca e porteira', 'Pintura', 'Limpeza', 'Roçada', 'Poda e desbrota', 'Plantio', 'Colheita', 'Adubação', 'Irrigação', 'Carga e descarga', 'Conserto e manutenção', 'Construção', 'Trato dos animais', 'Outro serviço'];
/** Como a ordem é chamada: em "Outro serviço", vale o que foi escrito. */
export const jobName = (o: Pick<Order, 'tipo' | 'observacao'>) => (o.tipo === 'Outro serviço' && o.observacao.trim() ? o.observacao.trim() : o.tipo);
/** Todo mundo que está na ordem. */
export const teamOf = (o: Pick<Order, 'funcionario_nome' | 'equipe'>) => [o.funcionario_nome || 'Quem puder', ...(o.equipe ?? []).map((e) => e.nome)];
/** "João, Júlia e Pedro", só com o primeiro nome. */
export const firsts = (names: string[]) => { const n = names.map((x) => (x === 'Quem puder' ? x : x.split(' ')[0])); return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : n[0] ?? ''; };
/** Guardada no cronograma, ainda não foi para o celular. */
export const isDraft = (o: Order) => o.aberta && !!o.missao && !o.enviada_em;
export const kindOfService = (tipo: string) => SERVICES.find((s) => s.list.includes(tipo))?.kind;
/** Só estas são máquinas que trabalham com largura própria. As outras puxam o implemento. */
export const WIDE_MACHINES = ['Pulverizador', 'Colhedora', 'Drone', 'Outra máquina'];
/** Só fecham com produto do estoque. A mesma lista está em supabase/023_ordens_estoque.sql. */
export const SPRAY = ['Pulverização', 'Dessecação', 'Aplicação com drone'];
/** Costumam gastar produto: a parte do estoque já aparece aberta. */
export const WITH_PRODUCT = [...SPRAY, 'Controle de formiga', 'Calagem', 'Gessagem', 'Plantio', 'Replantio', 'Adubação de plantio', 'Adubação de cobertura', 'Adubação orgânica', 'Adubação foliar'];
export const MACHINES = ['Trator', 'Pulverizador', 'Colhedora', 'Caminhão', 'Veículo', 'Drone', 'Outra máquina'];
export const TOOLS = ['Grade', 'Arado', 'Subsolador', 'Plantadeira', 'Adubadeira', 'Pulverizador de arrasto', 'Roçadeira', 'Carreta', 'Outro implemento'];
export const FUEL = 'Combustível';
export const CATEGORIES = ['Herbicida', 'Inseticida', 'Fungicida', 'Adjuvante', 'Adubo', 'Adubo foliar', 'Calcário e gesso', 'Semente', FUEL, 'Medicação', 'Outro'];
/** Da Pecuária: não vai para o talhão. */
export const MEDICINE = 'Medicação';
export const UNITS = ['L', 'mL', 'kg', 'g', 't', 'un', 'saco'];

export const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export { parseNum } from '../num';
export const typed = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(+n.toFixed(3)).replace('.', ','));

const between = (a: string, b: string) => { const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5), d = m(b) - m(a); return (d < 0 ? d + 1440 : d) / 60; };
/** Horas trabalhadas: as do fechamento ou, nas ordens antigas, do começo ao fim. Fim antes do começo é virada de noite. */
export const hours = (o: { inicio: string; fim: string; horas?: number | null; aberta?: boolean }) => (o.aberta ? 0 : o.horas ?? (o.inicio && o.fim ? between(o.inicio, o.fim) : 0));
/** Quantos dias, contando o primeiro e o último. */
export const days = (a: string, b: string) => { const n = Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1; return n === 1 ? '1 dia' : `${n} dias`; };
export const span = (h: number) => { const m = Math.round(h * 60); return [m >= 60 && `${Math.floor(m / 60)}h`, (m % 60 || m < 60) && `${m % 60}min`].filter(Boolean).join(' '); };

export type Sum = { mao: number; diesel: number; produtos: number; total: number; /** Ordens em que faltou um valor. */ noWage: Order[]; noFuel: Order[] };
/** Soma o que as ordens custaram. O que não deu para calcular fica de fora e é apontado. */
export function sumCosts(list: Order[]): Sum {
  const s: Sum = { mao: 0, diesel: 0, produtos: 0, total: 0, noWage: [], noFuel: [] };
  for (const o of list) {
    const c = o.ordens_custos;
    if (!c) continue;
    s.mao += c.mao_obra ?? 0; s.diesel += c.diesel ?? 0; s.produtos += c.produtos;
    if (o.aberta) continue; // o resto só se sabe ao fechar
    if (c.mao_obra === null) s.noWage.push(o);
    if (c.diesel === null) s.noFuel.push(o);
  }
  s.total = s.mao + s.diesel + s.produtos;
  return s;
}

const FAIL: Record<string, string> = {
  OS_FECHADA: 'Esta ordem já foi finalizada.', LISTA_OQUE: 'Escreva o que precisa ser feito.', LISTA_DIAS: 'Escolha pelo menos um dia.', SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.', OS_DATA: 'A data não pode ser no futuro.', OS_FINAL: 'Confira a data final: ela não pode ser antes do início nem no futuro.', OS_HORAS: 'Confira o horímetro final e as horas.', OS_ACESSO: 'Só o Escritório e a chefia, com o plugin ativo, podem fazer isto.',
  OS_CADASTRO: 'Um dos itens escolhidos não está mais no cadastro. Escolha de novo.', OS_AUTORIZAR: 'Esta ordem já está no histórico. Peça a exclusão, e a Diretoria ou Coordenadoria autoriza.', OS_SUMIU: 'Esta ordem foi excluída por outra pessoa.', OS_PRODUTO: 'Informe pelo menos um produto do estoque para este serviço.',
  ESTOQUE_VALOR: 'Confira a quantidade e o valor.', SERVICO_OPERADOR: 'Este operador não tem mais acesso. Escolha outro.', SERVICO_ACESSO: 'O Acompanhamento de serviço não está ativo nesta empresa.', SERVICO_REPETIDO: 'Este talhão já tem este serviço em aberto. Encerre antes de programar outro.', ordens_funcionarios_nome: 'Já existe um funcionário com este nome.', ordens_equipamentos_nome: 'Já existe um cadastro com este nome e esta identificação.', estoque_itens_nome: 'Este produto já está cadastrado nesta unidade.',
  'violates foreign key': 'Já foi usado em uma ordem de serviço e faz parte do histórico. Desative em vez de excluir.',
};
export function check(error: { message: string } | null) {
  if (!error) return;
  const short = error.message.match(/ESTOQUE_FALTA\|([^|]*)\|([^|]*)\|([^|]*)/);
  if (short) throw new Error(`Não há ${short[1]} suficiente: o estoque tem ${typed(+short[2])} ${short[3].trim()}. Registre a entrada no Estoque ou corrija a quantidade.`);
  throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.');
}

/** Escreve e confere ordens. Na Lista de serviços, a chefia também. */
export const canCare = (u: User | null) => !!u && hasPlugin(u, 'ordens') && (canEdit(u) || (u.papel === 'ADM' && u.jeito === 'lista'));

/** Ordens de serviço da empresa, da mais nova para a mais velha. O visitante não vê. */
export function useOrders(user: User | null) {
  const on = !!user && hasPlugin(user, 'ordens') && user.funcao !== 'VISITANTE' && user.papel !== 'SUPORTE', key = on ? ordersKey(user!.id) : '';
  // as versões 1.21 e 1.22 guardavam em outro formato
  const saved = (): Order[] => { const v = key ? read(key) : null; return Array.isArray(v) && v.every((o) => Array.isArray(o?.ordens_produtos)) ? v : []; };
  const [list, setList] = useState<Order[]>(saved);
  const reload = useCallback(async () => {
    if (!on || !cloud) return;
    const all: Order[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await cloud.from('ordens').select(COLUMNS).order('data', { ascending: false }).order('inicio', { ascending: false }).order('id').range(from, from + 999);
      if (error) return;
      all.push(...(data as unknown as Order[]));
      if (data.length < 1000) break;
    }
    setList((old) => (JSON.stringify(old) === JSON.stringify(all) ? old : all));
    write(key, all);
  }, [on, key]);
  useEffect(() => {
    if (!on || !cloud) { setList([]); return; }
    setList(saved());
    reload();
    const wake = () => { if (document.visibilityState === 'visible') reload(); };
    const live = cloud.channel(`ordens:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'ordens', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); })
      // a exclusão não traz a empresa: com o filtro, ela não chegaria
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'ordens' }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, key, reload]);
  return useMemo(() => ({ on, list, reload }), [on, list, reload]);
}

export type Setup = { workers: Worker[]; wages: Wage[]; machines: Machine[]; items: Item[]; /** Tonéis de diesel com preço: o litro entra no custo da ordem por ele. */ barrels: Barrel[] };
export type Barrel = { id: string; nome: string; custo: number };
/** Funcionários, máquinas e estoque. Busca ao abrir a tela: é dado de quem lança, não de toda a empresa. */
export function useSetup(user: User) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [w, s, m, i, b] = await Promise.all([
      cloud!.from('ordens_funcionarios').select('id,nome,cargo,ativo,tem_salario,usuario,criado_em').order('nome'),
      seesCosts(user) ? cloud!.from('ordens_salarios').select('funcionario,mensal,horas') : { data: [], error: null },
      cloud!.from('ordens_equipamentos').select('id,classe,tipo,nome,identificacao,consumo,horimetro,largura,ativo,criado_em').order('nome'),
      cloud!.from('estoque_itens').select('id,nome,categoria,unidade,minimo,saldo,custo,ativo,criado_em').order('nome'),
      cloud!.from('tonel_precos').select('custo,toneis!inner(id,nome,tipo)').eq('toneis.tipo', 'combustivel'),
    ]);
    const bad = !!(w.error || s.error || m.error || i.error);
    setFailed(bad);
    if (!bad) setSetup({ workers: w.data as Worker[], wages: s.data as Wage[], machines: m.data as Machine[], items: i.data as Item[], barrels: ((b.data ?? []) as unknown as { custo: number; toneis: { id: string; nome: string } }[]).map((x) => ({ id: x.toneis.id, nome: x.toneis.nome, custo: Number(x.custo) })) });
  }, [user.id]);
  useEffect(() => { load(); }, [load]);
  return { setup, failed, load };
}
/** "26" no ano vira o ano 26: o lançamento sumia dos relatórios. */
export const badYear = (d?: string | null) => (d && d < '2000-01-01' ? `Confira o ano: ${d.split('-').reverse().join('/')}.` : '');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** O que o servidor vai sinalizar nesta ordem. A regra que vale é a de supabase/024_sinalizar.sql; aqui é o aviso antes de gravar. */
export function flags(now: { gasto: number | null; litros: number | null }, expected: number | null, before?: Pick<Order, 'diesel_gasto' | 'abastecido'>): string[] {
  const out: string[] = [], l = (n: number) => `${typed(+n.toFixed(1))} L`, less = (n: number | null) => n !== null && expected !== null && n < expected - 0.5;
  if (less(now.litros)) out.push(`Litros abastecidos: ${l(now.litros!)}, abaixo do calculado de ${l(expected!)}.`);
  if (less(now.gasto)) out.push(`Diesel gasto: ${l(now.gasto!)}, abaixo do calculado de ${l(expected!)}.`);
  if (before && (now.litros ?? 0) < (before.abastecido ?? 0)) out.push(`Litros abastecidos: constava ${l(before.abastecido!)}, e agora ${l(now.litros ?? 0)}.`);
  if (before && (now.gasto ?? 0) < (before.diesel_gasto ?? 0)) out.push(`Diesel gasto: constava ${l(before.diesel_gasto!)}, e agora ${l(now.gasto ?? 0)}.`);
  return out;
}

/** Ordens que tocam o período. Uma ordem de vários dias aparece se qualquer um deles estiver dentro. */
export const inPeriod = <T extends { data: string; data_final?: string | null }>(list: T[], from: string, to: string) => list.filter((o) => (!from || (o.data_final ?? o.data) >= from) && (!to || o.data <= to));

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** O dia, tantos dias depois. */
export const plus = (day: string, n: number) => { const d = new Date(`${day}T12:00`); d.setDate(d.getDate() + n); return iso(d); };
/** A segunda-feira daquela semana. */
export const monday = (day: string) => plus(day, -((new Date(`${day}T12:00`).getDay() + 6) % 7));

export type State = { /** Uma das cinco palavras. */ text: string; tone: Situation; /** O que mais dizer, ao lado: quanto foi feito, por que parou, quem está. */ note: string };
/** Em que pé está uma ordem. A palavra é a mesma em toda tela; o resto vai ao lado. */
export function stateOf(o: Order, work: Service | undefined): State {
  const tone = situationOf(work, o), notes: (string | false | null | undefined)[] = [];
  if (tone === 'feito') notes.push(o.sem_conferencia ? 'sem conferência' : o.conferida_por && `conferido por ${firsts([o.conferida_por])}`);
  else if (!work) notes.push(isDraft(o) ? 'guardada, falta enviar' : 'sem missão no celular');
  else {
    const on = handsOn(work).map((x) => x.nome), quiet = quietFor(work);
    if (!work.bracal && work.tipo !== 'outro' && work.inicio_em) notes.push(work.feito ? pct(work.feito) : 'menos de 1%');
    if (tone === 'andando') notes.push(on.length > 0 && `com ${firsts(on)}`, quiet > 0 && quietText(quiet));
    if (tone === 'parado') notes.push(work.devolvido ? `devolvido: ${work.devolvido}` : work.parou_motivo?.toLowerCase());
    if (tone === 'conferir') notes.push(`${firsts([work.terminou_por ?? work.pediu ?? 'Operador'])} terminou${work.terminou_em ? ` em ${shortDay(work.terminou_em)}` : ''}`);
  }
  if (o.aberta && o.falta_produto) notes.push('falta o produto');
  if (o.aberta && o.aberta_por_operador) notes.push('aberta pelo operador');
  // na Lista não há data: nada atrasa
  if (tone !== 'feito' && tone !== 'conferir' && !o.por_dia && o.data < today()) notes.push('atrasado');
  if ((o.mudancas?.length ?? 0) >= 3) notes.push(`mudou de dia ${o.mudancas!.length} vezes`);
  return { text: SITUATION[tone].name, tone, note: notes.filter(Boolean).join(', ') };
}
const shortDay = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Em que pasta do histórico a ordem fica: a do talhão, ou a do lugar. "Curral" e "curral" são a mesma. */
export const folderOf = (o: Pick<Order, 'campo' | 'local'>) => (o.local ? `${LOCAL}:${plain(o.local)}` : o.campo);
export type Folder = { id: string; name: string; /** Fechadas, dentro da pasta. */ n: number; open: number };
/** As pastas dos lugares fora dos talhões, criadas quando a primeira ordem usa o nome. */
export function placeFolders(orders: Order[]): Folder[] {
  const map = new Map<string, Folder>();
  for (const o of [...orders].reverse()) {
    if (!o.local) continue;
    const id = folderOf(o), f = map.get(id) ?? { id, name: tidy(o.local), n: 0, open: 0 };
    if (o.aberta) f.open++; else f.n++;
    map.set(id, f);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
}
/** Sem espaço sobrando e com a primeira letra maiúscula. */
export const tidy = (v: string) => { const t = v.trim().replace(/\s+/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
