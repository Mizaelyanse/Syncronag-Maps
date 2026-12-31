import { placeType } from './placeTypes';

/** Um registro da auditoria e como ele é lido por pessoas. */
export type Entry = { id: number; em: string; por_nome: string; papel: string; tipo: string; alvo: string; antes: Record<string, any> | null; depois: Record<string, any> | null };

const LABEL: Record<string, string> = {
  number: 'número', proprietario: 'proprietário', endereco: 'endereço', cidade: 'cidade', uf: 'estado', type: 'símbolo', phone: 'telefone', usuario: 'usuário', name: 'nome', soil: 'solo', cultura: 'cultura', variety: 'variedade', planted: 'plantio', harvest: 'colheita', yield: 'produtividade', status: 'situação', notes: 'observações',
  color: 'cor', unit: 'unidade', nome: 'nome', responsavel: 'responsável', cargo: 'cargo', telefone: 'telefone', email: 'e-mail', cnpj: 'CNPJ', observacoes: 'observações', talhao: 'talhão', servico: 'serviço', estilo: 'tipo de serviço', prioridade: 'prioridade', data: 'data', inicio: 'início', fim: 'fim', situacao: 'situação', data_final: 'data final', horas: 'horas trabalhadas', area: 'área (ha)', funcionario: 'funcionário', maquina: 'máquina', implemento: 'implemento', hor_inicial: 'horímetro inicial', hor_final: 'horímetro final', diesel_gasto: 'diesel gasto (L)', abastecido: 'litros abastecidos', produtos: 'produtos', observacao: 'observação', consumo: 'litros por hora', horimetro: 'horímetro', identificacao: 'identificação', tipo: 'tipo', categoria: 'categoria', minimo: 'mínimo', ativo: 'ativo', classe: 'classe', unidade: 'unidade',
};
const VERB: Record<string, string> = { criou: 'Criou', alterou: 'Alterou', excluiu: 'Excluiu', entrou: 'Entrou', acesso: '' };
const show = (v: unknown, k = '') => {
  if (k === 'type') return placeType(String(v)).name;
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  const s = String(v ?? '');
  const d = s.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  return d ? `${d[3]}/${d[2]}/${d[1]}` : s || 'vazio';
};
export const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export const action = (e: Entry) => (e.tipo === 'entrou' ? `Entrou (${e.alvo})` : `${VERB[e.tipo] ?? ''} ${e.alvo}`.trim());
export function detail(e: Entry): string {
  const a = e.antes ?? {}, b = e.depois ?? {};
  // ordem excluída: o que ela tinha continua na auditoria
  if (e.tipo === 'excluiu') return e.alvo.startsWith('OS ') ? Object.entries(a).map(([k, v]) => `${LABEL[k] ?? k}: ${show(v, k)}`).join('; ') : '';
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => {
    if (k === 'contorno') return !e.antes ? '' : e.alvo.startsWith('Local') ? 'mudou no mapa' : 'contorno redesenhado';
    if (k === 'larguras' || k === 'largura') return 'largura do trajeto mudou';
    if (k === 'soLinhas' || k === 'soLinha') return 'jeito de mostrar o trajeto no mapa mudou';
    if (k === 'arquivado' || k === 'arquivada') return b[k] ? 'foi para Arquivados' : 'voltou para o mapa';
    if (k === 'fora') return b[k] ? 'fora desta safra' : 'dentro desta safra';
    if (k === 'trajeto') return !a[k] ? 'trajeto criado' : !b[k] ? 'trajeto apagado' : 'trajeto alterado';
    if (!e.antes && !b[k]) return '';
    return e.antes ? `${LABEL[k] ?? k}: ${show(a[k], k)} → ${show(b[k], k)}` : `${LABEL[k] ?? k}: ${show(b[k], k)}`;
  }).filter(Boolean).join('; ');
}

