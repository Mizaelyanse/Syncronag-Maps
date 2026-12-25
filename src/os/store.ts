import { useCallback, useEffect, useMemo, useState } from 'react';
import { cloud } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import { canEdit } from '../roles';
import type { User } from '../session';
import { ordersKey, read, write } from '../storage';
import type { Kind } from '../servico/store';

export type Used = { item: string; nome: string; unidade: string; quantidade: number };
/** Vazio quer dizer que falta um valor para calcular, e não que custou zero. */
export type Cost = { mao_obra: number | null; diesel: number | null; produtos: number };
export type Order = {
  id: string; campo: string; safra: string | null; numero: string; tipo: string; data: string; inicio: string; fim: string; area: number | null;
  /** Falta fechar. Enquanto isso, `hor_final` repete o inicial. */ aberta: boolean; data_final: string | null; /** Só nas ordens em duas etapas: antes valiam `inicio` e `fim`. */ horas: number | null;
  funcionario: string; funcionario_nome: string; maquina: string | null; maquina_nome: string; implemento: string | null; implemento_nome: string;
  hor_inicial: number | null; hor_final: number | null; diesel_gasto: number | null; abastecido: number | null; tanque: string | null; diesel_preco: number | null;
  observacao: string; por_nome: string; ordens_produtos: Used[]; /** Só o administrador recebe. */ ordens_custos: Cost | null;
};
const COLUMNS = 'id,campo,safra,numero,tipo,data,inicio,fim,aberta,data_final,horas,area,funcionario,funcionario_nome,maquina,maquina_nome,implemento,implemento_nome,hor_inicial,hor_final,diesel_gasto,abastecido,tanque,diesel_preco,observacao,por_nome,ordens_produtos(item,nome,unidade,quantidade),ordens_custos(mao_obra,diesel,produtos)';

export type Worker = { id: string; nome: string; cargo: string; ativo: boolean; tem_salario: boolean; /** Com que usuário entra no aplicativo. */ usuario: string | null };
export type Wage = { funcionario: string; mensal: number; horas: number };
export type Machine = { id: string; classe: 'maquina' | 'implemento'; tipo: string; nome: string; identificacao: string; consumo: number | null; horimetro: number | null; /** Largura de trabalho, em metros. */ largura: number | null; ativo: boolean };
export type Item = { id: string; nome: string; categoria: string; unidade: string; minimo: number | null; saldo: number; custo: number; ativo: boolean };
export type Move = { id: string; tipo: 'entrada' | 'saida' | 'ajuste'; quantidade: number; valor: number; data: string; ordem: string | null; observacao: string; por_nome: string };

/** Os serviços da ordem, juntos pelo mesmo desenho do acompanhamento. "Outro" não tem pintura. */
export const SERVICES: { kind: Kind | 'outro'; name: string; list: string[] }[] = [
  { kind: 'preparo', name: 'Preparo do solo', list: ['Gradagem', 'Aração', 'Subsolagem', 'Terraplanagem', 'Terraço e curva de nível', 'Calagem', 'Gessagem', 'Limpeza de área'] },
  { kind: 'plantio', name: 'Plantio', list: ['Plantio', 'Replantio'] },
  { kind: 'adubacao', name: 'Adubação', list: ['Adubação de plantio', 'Adubação de cobertura', 'Adubação orgânica', 'Adubação foliar'] },
  { kind: 'pulverizacao', name: 'Pulverização e tratos', list: ['Pulverização', 'Dessecação', 'Aplicação com drone', 'Controle de formiga', 'Capina', 'Roçada'] },
  { kind: 'colheita', name: 'Colheita', list: ['Colheita', 'Transporte da colheita'] },
  { kind: 'outro', name: 'Outros', list: ['Irrigação', 'Poda e desbrota', 'Carreador e estrada', 'Cerca e porteira', 'Outro serviço'] },
];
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
export const CATEGORIES = ['Herbicida', 'Inseticida', 'Fungicida', 'Adjuvante', 'Adubo', 'Adubo foliar', 'Calcário e gesso', 'Semente', FUEL, 'Outro'];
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

/** Serviços iguais juntos, com quantas vezes e quantas horas. O que mais aconteceu vem primeiro. */
export function byService(list: Order[]) {
  const map = new Map<string, Order[]>();
  for (const o of list) map.set(o.tipo, [...(map.get(o.tipo) ?? []), o]);
  return [...map].map(([tipo, orders]) => ({ tipo, orders, hours: orders.reduce((s, o) => s + hours(o), 0) })).sort((a, b) => b.orders.length - a.orders.length || a.tipo.localeCompare(b.tipo, 'pt-BR'));
}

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
  SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.', OS_DATA: 'A data não pode ser no futuro.', OS_FINAL: 'Confira a data final: ela não pode ser antes do início nem no futuro.', OS_HORAS: 'Confira o horímetro final e as horas.', OS_ACESSO: 'Só o administrador e o Editor, com o plugin ativo, podem fazer isto.',
  OS_CADASTRO: 'Um dos itens escolhidos não está mais no cadastro. Escolha de novo.', OS_SUMIU: 'Esta ordem foi excluída por outra pessoa.', OS_PRODUTO: 'Informe pelo menos um produto do estoque para este serviço.',
  ESTOQUE_VALOR: 'Confira a quantidade e o valor.', SERVICO_OPERADOR: 'Este operador não tem mais acesso. Escolha outro.', SERVICO_ACESSO: 'O Acompanhamento de serviço não está ativo nesta empresa.', SERVICO_REPETIDO: 'Este talhão já tem uma pintura deste serviço em aberto. Encerre em Acompanhar ao vivo, ou desmarque o envio para o operador.', ordens_funcionarios_nome: 'Já existe um funcionário com este nome.', ordens_equipamentos_nome: 'Já existe um cadastro com este nome e esta identificação.', estoque_itens_nome: 'Este produto já está cadastrado nesta unidade.',
  'violates foreign key': 'Já foi usado em uma ordem de serviço e faz parte do histórico. Desative em vez de excluir.',
};
export function check(error: { message: string } | null) {
  if (!error) return;
  const short = error.message.match(/ESTOQUE_FALTA\|([^|]*)\|([^|]*)\|([^|]*)/);
  if (short) throw new Error(`Não há ${short[1]} suficiente: o estoque tem ${typed(+short[2])} ${short[3].trim()}. Registre a entrada no Estoque ou corrija a quantidade.`);
  throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.');
}

export const canCare = (u: User | null) => !!u && hasPlugin(u, 'ordens') && canEdit(u);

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
    const live = cloud.channel(`ordens:${user!.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'ordens', filter: `empresa=eq.${user!.empresa}` }, () => { reload(); }).subscribe();
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => { cloud!.removeChannel(live); removeEventListener('online', wake); document.removeEventListener('visibilitychange', wake); };
  }, [on, key, reload]);
  return useMemo(() => ({ on, list, reload }), [on, list, reload]);
}

export type Setup = { workers: Worker[]; wages: Wage[]; machines: Machine[]; items: Item[] };
/** Funcionários, máquinas e estoque. Busca ao abrir a tela: é dado de quem lança, não de toda a empresa. */
export function useSetup(user: User) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const [w, s, m, i] = await Promise.all([
      cloud!.from('ordens_funcionarios').select('id,nome,cargo,ativo,tem_salario,usuario').order('nome'),
      user.papel === 'ADM' ? cloud!.from('ordens_salarios').select('funcionario,mensal,horas') : { data: [], error: null },
      cloud!.from('ordens_equipamentos').select('id,classe,tipo,nome,identificacao,consumo,horimetro,largura,ativo').order('nome'),
      cloud!.from('estoque_itens').select('id,nome,categoria,unidade,minimo,saldo,custo,ativo').order('nome'),
    ]);
    const bad = !!(w.error || s.error || m.error || i.error);
    setFailed(bad);
    if (!bad) setSetup({ workers: w.data as Worker[], wages: s.data as Wage[], machines: m.data as Machine[], items: i.data as Item[] });
  }, [user.id]);
  useEffect(() => { load(); }, [load]);
  return { setup, failed, load };
}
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
