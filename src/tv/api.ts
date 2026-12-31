import { cloud } from '../cloud';
import type { SoilRow } from '../solo/store';
import type { Service } from '../servico/store';
import type { Motive } from '../ocorrencia/store';
import type { Stocked, Tank } from '../painel/tanks';
import type { Effective } from '../planting';
import { STATUS, type Data, type Field, type Planting } from '../types';

export const SCENES = [['agenda', 'Agenda da semana'], ['mapa', 'Fazenda completa'], ['talhoes', 'Passeio pelos talhões, quando ninguém está trabalhando'], ['resumo', 'Resumo da semana e alertas'], ['toneis', 'Silos e tonéis'], ['safra', 'Andamento da safra'], ['solo', 'Análise de solo'], ['novidades', 'Notícias do agro na faixa de baixo']] as const;
export type SceneId = (typeof SCENES)[number][0];
export type Settings = { fazenda: string; safra: string; cenas: SceneId[]; fundo: 'satelite' | 'branco'; tempo: number; /** Pintura ao vivo. TV ligada antes de existir também mostra. */ servicos: boolean; /** Só de quem autorizou. Desligada até o Escritório ligar. */ fotos?: boolean };
export type LiveService = Pick<Service, 'id' | 'campo' | 'safra' | 'nome' | 'tipo' | 'cultura' | 'largura' | 'status' | 'feito' | 'contorno'> & { agora: boolean; pintura: string[] | null; /** Ruas que o Escritório corrigiu. */ marcas?: Record<number, boolean> | null; /** Muda quando a foto muda. A imagem vem à parte. */ foto?: string | null };
/** Velocidade agora e média, metros e minutos andando, e há quantos segundos o celular falou. */
export type Rhythm = { v: number | null; media: number | null; m: number | null; min: number | null; ha: number };
export type Trouble = { id: string; motivo: Motive; gravidade: string; maquina: string | null; onde: string | null; campo: string | null; desde: string };
export type LiveReply = { estado: 'desligado' } | { estado: 'igual'; ritmo?: Record<string, Rhythm> } | { estado: 'ok'; versao: string; servicos: LiveService[]; ritmo?: Record<string, Rhythm> };
/** Uma ordem ou serviço na agenda. Sem o nome de quem faz. */
export type Task = { id: string; campo: string; local: string | null; dia: string; nome: string; prioridade: number | null; feita: boolean; bracal: boolean; area: number | null; andando: boolean | null; conferir: boolean | null; numero?: string | null; /** Dia de onde a ordem veio, quando mudou. */ veio_de?: string | null; por_dia?: boolean; situacao?: 'esperando' | 'andando' | 'parado' | 'conferir' | 'feito' };
export type Week = { ocorrencias?: Trouble[]; segunda: string; jeito?: string | null; rotinas?: { id: string; nome: string; local: string | null; campo: string | null; feita: boolean }[]; ordens: Task[]; toneis: Tank[]; estoque: Stocked[] };
export type WeekReply = { estado: 'igual' | 'desligado' } | ({ estado: 'ok'; versao: string } & Week);
export type News = { titulo: string; fonte: string; data: string };
export type Screen = { versao: string; empresa: string; ajustes: Partial<Settings>; itens: { k: string; d: any }[]; /** Linhas de plantio. */ linhas?: any[]; solo: SoilRow[]; };
export type Reply = { estado: 'espera' | 'fim' | 'igual' } | { estado: 'parada'; empresa?: string; motivo?: 'encerrada' | 'bloqueada' | 'sem_tv'; dia?: string | null } | ({ estado: 'ok' } & Screen);

/** O que a TV guarda no navegador dela. Quem tem o segredo só lê o que a chefia escolheu mostrar. */
export const TV_KEY = 'syncronag-maps:tv';
export type Key = { segredo: string; codigo: string };

const FAIL: Record<string, string> = {
  TV_CODIGO: 'Código não encontrado. Confira as letras na TV: ele troca a cada 30 minutos.', TV_LIMITE: 'A empresa já tem 5 TVs. Desligue uma antes.', TV_ACESSO: 'Só o Escritório pode fazer isto.', TV_ESPERE: 'Muitos pedidos agora. Espere um pouco.',
};
export async function call<T>(name: string, body: object): Promise<T> {
  const { data, error } = await cloud!.rpc(name, body);
  if (error) throw new Error(Object.entries(FAIL).find(([k]) => error.message.includes(k))?.[1] ?? 'Não consegui conectar. Verifique a internet e tente de novo.');
  return data as T;
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Sem acento e em minúsculas, para comparar palavras. */
const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const MARKET = /\b(prec|cotac|alta|queda|sobe|cai|recorde|safra|colheita|plantio|producao|export|import|demanda|mercado|frete|custo|dolar|chuva|seca|geada|clima|estiagem|estoque|graos|fertilizante|defensivo|praga|doenca|tarifa|credito|plano safra)/;
const NOISE = /aviso de pauta|edital|feira|licitac|concurso|seminario|promove|servidor|maquinas agricolas a |pavimentacao/;
/**
 * As notícias que valem a faixa da TV: primeiro as que falam do que a fazenda planta, depois as de mercado, safra e clima.
 * O título vai inteiro e com a fonte, como a licença pede.
 */
export function pickNews(all: News[], crops: string[], now = new Date()): string[] {
  const words = crops.map((c) => plain(c).split(/[^a-z]+/)[0]).filter((w) => w.length > 3), oldest = day(new Date(now.getTime() - 30 * 864e5));
  return all.map((n) => { const t = plain(n.titulo); return { n, own: words.some((w) => new RegExp(`\\b${w}(?!es\\b)`).test(t)) /* milhões não é milho */, ok: !NOISE.test(t) && MARKET.test(t) }; })
    .filter((x) => x.n.data >= oldest && !NOISE.test(plain(x.n.titulo)) && (x.own || x.ok))
    .sort((a, b) => +b.own - +a.own || b.n.data.localeCompare(a.n.data)).slice(0, 8)
    .map(({ n }) => `${n.fonte}, ${n.data.split('-').slice(1).reverse().join('/')}: ${n.titulo}`);
}

/** Plantios e colheitas marcados para os próximos 30 dias, os mais perto primeiro. */
export function upcoming(fields: Field[], plantingOf: (f: Field) => Planting, now = new Date()): string[] {
  const from = day(now), to = day(new Date(now.getTime() + 30 * 864e5)), out: [string, string][] = [];
  for (const f of fields) {
    const p = plantingOf(f), br = (d: string) => d.split('-').slice(1).reverse().join('/');
    if (p.harvest && p.harvest >= from && p.harvest <= to && p.status !== 'Colhido') out.push([p.harvest, `Colheita do talhão ${f.number} prevista para ${br(p.harvest)}`]);
    if (p.planted && p.planted >= from && p.planted <= to && (!p.status || p.status === 'Planejado')) out.push([p.planted, `Plantio do talhão ${f.number} previsto para ${br(p.planted)}`]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0])).map(([, t]) => t);
}

/** Quanto da área com cultura já foi plantado e colhido. */
export function progress(fields: Field[], plantingOf: (f: Field) => Effective, area: (f: Field) => number) {
  const own = fields.filter((f) => plantingOf(f).cropId), stage = (f: Field) => { const p = plantingOf(f); return !p.status && p.herdada ? 1 : STATUS.indexOf(p.status ?? ''); }; // a perene já está na terra
  const sum = (list: Field[]) => list.reduce((s, f) => s + area(f), 0), total = sum(own);
  return { total, planted: sum(own.filter((f) => stage(f) >= 1)), ready: sum(own.filter((f) => stage(f) === 3)), harvested: sum(own.filter((f) => stage(f) === 4)), unknown: sum(own.filter((f) => stage(f) < 0)) };
}
export const defaults = (d: Data): Settings => ({ fazenda: d.farmId, safra: d.seasonId, cenas: SCENES.map(([id]) => id).filter((id) => id !== 'talhoes' && id !== 'solo'), fundo: 'satelite', tempo: 20, servicos: true });
