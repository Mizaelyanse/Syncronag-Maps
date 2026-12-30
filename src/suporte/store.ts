import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';

export type Setor = 'lavoura' | 'pecuaria' | 'completo';
export const SETOR: Record<Setor, string> = { lavoura: 'Lavoura', pecuaria: 'Pecuária', completo: 'Completo' };
export const SETOR_TEXT: Record<Setor, string> = { lavoura: 'Mapa, talhões, safras, solo e máquinas ao vivo', pecuaria: 'Animais, leite, trato e saúde. Abre sem mapa', completo: 'Os dois setores, com um botão para trocar' };
export type Size = { codigo: string; setor: 'lavoura' | 'pecuaria'; nome: string; ordem: number; ate: number | null; maquinas: number | null; pessoas: number | null; horas_mes: number | null; /** Só para quem vê valores. */ mes?: number | null };
export type Stage = '' | 'vencendo' | 'tolerancia' | 'consulta' | 'bloqueado';
/** Os números de cada cliente, sem valores. Vêm prontos do servidor. */
export type Card = {
  empresa: string; etapa: Stage; setor: Setor; contrato: boolean; plano: 'semestral' | 'anual' | null; porte: string | null; inicio: string | null; vale_ate: string | null; /** Pago até. */ limite: string | null; prevista: Stage; segura_ate: string | null; segura_motivo: string | null; segura_por: string | null; assinado_em: string | null; bloqueia: boolean | null;
  horas: number | null; /** Minutos. */ usados: number; veio_por: string; cuida: string | null; cabecas_ditas: number | null; passos: Record<string, boolean>; area: number; talhoes: number; maquinas: number; cabecas: number; app: boolean; dias_uso: number;
};
export type Contract = { id: string; empresa: string; setor: Setor; porte: string; plano: 'semestral' | 'anual'; tabela: number | null; valor: number; desconto_motivo: string; forma: Pay; inicio: string; vale_ate: string; assinado_em: string | null; horas: number | null; bloqueia: boolean; segura_ate: string | null; cancelado_em: string | null };
export type Part = { id: string; contrato: string; n: number; vence: string; valor: number; paga_em: string | null; pago_valor: number | null; forma: Pay | null; nota: string; por_nome: string | null };
export type Pay = 'pix' | 'boleto' | 'cartao' | 'transferencia' | 'dinheiro';
export const PAY: Record<Pay, string> = { pix: 'Pix', boleto: 'Boleto', cartao: 'Cartão', transferencia: 'Transferência', dinheiro: 'Dinheiro' };
export type Task = { id: string; empresa: string; tipo: keyof typeof TASK; texto: string; para: string; responsavel: string | null; feita_em: string | null; feita_por: string | null; por_nome: string };
export const TASK = { ligar: 'Ligar', visitar: 'Visitar', contrato: 'Mandar contrato', renovacao: 'Renovação', outro: 'Outra' };
export type Visit = { id: string; numero: number; empresa: string; como: keyof typeof HOW; em: string; minutos: number; assunto: string; interna: string; conta: boolean; porque: string; acordo: string; por_nome: string; correcoes: { em: string; por: string; motivo: string; antes: { minutos: number; assunto: string; conta: boolean } }[] };
export const HOW = { ligacao: 'Ligação', whatsapp: 'WhatsApp', tela: 'Acesso à tela', visita: 'Visita', treino: 'Treinamento', outro: 'Outro' };
/** O que não gasta horas do plano. */
export const FREE = ['Erro nosso', 'Resposta de até 5 minutos', 'Implantação', 'Primeiros 30 dias'];

export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const br = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
export const money = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const number = (n: number) => `AT-${String(n).padStart(4, '0')}`;
export const hours = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
const DAY = 864e5, at = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
/** Dias de `a` até `b`. */
export const between = (a: string, b: string) => Math.round((at(b) - at(a)) / DAY);
export const plusMonths = (d: string, n: number) => { const [y, m, day] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10); };
export const span = (n: number) => (n < 60 ? `${n} ${n === 1 ? 'dia' : 'dias'}` : `${Math.floor(n / 30)} meses`);

export const STAGE: Record<Exclude<Stage, ''>, string> = { vencendo: 'Vencendo', tolerancia: 'Tolerância', consulta: 'Só consulta', bloqueado: 'Bloqueado' };
export const stageOf = (c: Card) => (!c.contrato ? 'Falta contrato' : c.etapa ? STAGE[c.etapa] : 'Em dia');
/** "em 28 dias", "há 3 dias". */
export const dueText = (c: Card, now = today()) => { if (!c.limite) return ''; const n = between(now, c.limite); return n === 0 ? 'hoje' : n > 0 ? `em ${span(n)}` : `há ${span(-n)}`; };

export const sizesOf = (all: Size[], porte: string | null) => (porte ?? '').split('+').map((c) => all.find((s) => s.codigo === c)).filter((s): s is Size => !!s);
export const sizeName = (all: Size[], porte: string | null) => sizesOf(all, porte).map((s) => s.nome).join(' e ');
/** Setor mais caro inteiro, mais metade do outro. */
const mix = (v: number[]) => { const [a = 0, b = 0] = [...v].sort((x, y) => y - x); return a + b / 2; };
export const priceOf = (all: Size[], porte: string, plano: 'semestral' | 'anual') => { const s = sizesOf(all, porte); return s.length && s.every((x) => x.mes != null) ? mix(s.map((x) => Number(x.mes))) * (plano === 'anual' ? 10 : 6) : null; };
export const hoursOf = (all: Size[], porte: string, plano: 'semestral' | 'anual') => { const s = sizesOf(all, porte); return s.length && s.every((x) => x.horas_mes != null) ? Math.round(mix(s.map((x) => x.horas_mes!)) * (plano === 'anual' ? 12 : 6)) : null; };
/** O porte pelo tamanho, com a folga de 10%. */
export const fitSize = (all: Size[], setor: 'lavoura' | 'pecuaria', n: number) => all.filter((s) => s.setor === setor).sort((a, b) => a.ordem - b.ordem).find((s) => s.ate == null || n <= s.ate * 1.1);
/** Passou do contratado? Só avisa o suporte: o cliente não é travado. */
export function overSize(all: Size[], c: Card, people: number): string {
  for (const s of sizesOf(all, c.porte)) {
    const n = s.setor === 'lavoura' ? c.area : c.cabecas;
    if (s.ate != null && n > s.ate * 1.1) return s.setor === 'lavoura' ? `A área no mapa é ${Math.round(n)} ha, e o porte vai até ${s.ate} ha` : `São ${n} cabeças, e o porte vai até ${s.ate}`;
    if (s.maquinas != null && s.pessoas != null && c.maquinas > s.maquinas && people > s.pessoas) return `Passou nas máquinas (${c.maquinas} de ${s.maquinas}) e nas pessoas (${people} de ${s.pessoas})`;
  }
  return '';
}
export type Firm = { cnpj: string; proprietario: string; telefone: string; email: string; cidade: string; teste_ate: string | null };
/** O que falta na ficha. No teste, só o dono e o telefone. */
export const missing = (f: Firm) => ([['proprietario', 'dono'], ['telefone', 'telefone'], ...(f.teste_ate ? [] : [['cnpj', 'CNPJ ou CPF'], ['email', 'e-mail da cobrança'], ['cidade', 'cidade']])] as [keyof Firm, string][]).filter(([k]) => !f[k]).map(([, n]) => n);
/** O que falta para o cliente começar a usar. */
export const steps = (c: Card, people: number): [string, string, boolean][] => [
  ['contrato', 'Contrato assinado', !!c.assinado_em], ...(c.setor !== 'pecuaria' ? [['mapa', 'Talhões no mapa', c.talhoes > 0] as [string, string, boolean]] : [['animais', 'Animais cadastrados', c.cabecas > 0] as [string, string, boolean]]),
  ['pessoas', 'Pessoas com acesso', people >= 2], ['aplicativo', 'Aplicativo no celular', c.app], ['treino', 'Treinamento feito', !!c.passos.treino]];
/** Uma linha que diz o que fazer com este cliente. Vazio: nada. */
export function nextStep(c: Card, f: Firm, task: Task | undefined, idleDays: number | null, now = today()): { text: string; hot: boolean } {
  const n = c.limite ? between(now, c.limite) : null;
  if (n !== null && n < 0) return { text: c.segura_ate && c.segura_ate >= now ? `Segurado até ${br(c.segura_ate)}` : 'Ligar hoje', hot: true };
  if (task && task.para <= now) return { text: task.texto, hot: true };
  if (f.teste_ate && between(now, f.teste_ate) <= 3) return { text: 'Fechar o contrato: o teste acaba', hot: true };
  if (n !== null && n <= 60) return { text: 'Mandar renovação', hot: n <= 15 };
  if (idleDays !== null && idleDays >= 15) return { text: 'Perguntar se parou', hot: false };
  if (!c.contrato && !f.teste_ate) return { text: 'Fazer o contrato', hot: false };
  if (missing(f).length) return { text: 'Completar o cadastro', hot: false };
  return { text: task ? `${task.texto}, ${br(task.para)}` : '', hot: false };
}

const fail: Record<string, string> = {
  SUPORTE_ACESSO: 'Você não tem permissão para isto.', SUPORTE_MOTIVO: 'Escreva o motivo.', SUPORTE_LIMITE: 'Chegou ao limite deste cliente. Tire um arquivo antigo antes.', CONTRATO_FALTA: 'Cadastre o contrato antes.', CONTRATO_DESCONTO: 'O valor está abaixo da tabela: escreva o motivo do desconto.', CONTRATO_PARCELAS: 'As parcelas precisam somar o valor combinado.',
  CONTRATO_PAGO: 'Uma parcela já paga não pode mudar. Desfaça o pagamento antes.', CONTRATO_DIAS: 'Você pode segurar por até 3 dias. Para mais, peça ao Desenvolvedor.', ATENDIMENTO_PORQUE: 'Diga por que não conta nas horas.', ATENDIMENTO_ACORDO: 'As horas do plano acabaram. Escreva quem da Diretoria deu o "de acordo" para a hora extra.',
};
export async function rpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await cloud!.rpc(name, args);
  if (error) throw new Error(fail[Object.keys(fail).find((k) => error.message.includes(k)) ?? ''] ?? 'Não consegui salvar. Verifique a internet e tente de novo.');
  return data as T;
}

/** Tudo o que a central precisa, junto. */
export function useDesk(money: boolean) {
  const [cards, setCards] = useState<Record<string, Card>>({}), [sizes, setSizes] = useState<Size[]>([]), [tasks, setTasks] = useState<Task[]>([]);
  const load = useCallback(async () => {
    const [c, s, t] = await Promise.all([cloud!.rpc('clientes_painel'), money ? cloud!.from('portes').select('*').order('ordem') : cloud!.rpc('portes_lista'), cloud!.from('suporte_tarefas').select('id,empresa,tipo,texto,para,responsavel,feita_em,feita_por,por_nome').is('feita_em', null).order('para').limit(500)]);
    if (c.data) setCards(Object.fromEntries((c.data as Card[]).map((x) => [x.empresa, x])));
    if (s.data) setSizes(s.data as Size[]);
    if (t.data) setTasks(t.data as Task[]);
  }, [money]);
  useEffect(() => { load(); const t = setInterval(load, 120000); return () => clearInterval(t); }, [load]);
  return { cards, sizes, tasks, load };
}

/** O arquivo em texto, para guardar junto do cadastro. */
export async function fileText(f: File): Promise<string> {
  if (f.size > 4e6) throw new Error('O arquivo precisa ter até 4 MB. Mande uma versão menor.');
  if (!/^(application\/pdf|image\/(png|jpeg|webp))$/.test(f.type)) throw new Error('Escolha um PDF ou uma foto.');
  return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('Não consegui ler o arquivo.')); r.readAsDataURL(f); });
}
