import type { IconName } from './Icon';
import type { User } from './session';

export type PluginId = 'trajeto' | 'locais' | 'solo' | 'tv' | 'ordens' | 'estoque' | 'servico' | 'toneis' | 'pecuaria';
/** Catálogo. Os códigos e nomes se repetem em supabase/functions/acessos. */
export const PLUGINS: { id: PluginId; name: string; icon: IconName; where: string; /** Aparece na lista do celular. */ phone: boolean; /** Quem usa é o administrador, e não o Editor. */ adm?: boolean; /** Usado pelo administrador e pelo Editor. */ both?: boolean; /** Só funciona junto com este: um ativa o outro. */ pair?: PluginId; text: string }[] = [
  { id: 'trajeto', name: 'Rotas', icon: 'route', where: 'Computador e celular', phone: true, text: 'Desenhe ou importe o trajeto da fazenda, ou grave o caminho andando com o aplicativo Android.' },
  { id: 'locais', name: 'Locais e áreas especiais', icon: 'pin', where: 'Computador e celular', phone: true, text: 'Marca sede, posto de bombeiro, usina e outros pontos, e delimita mata, represa, curral e área de risco com cores próprias.' },
  { id: 'solo', name: 'Análise de solo', icon: 'soil', where: 'Computador e celular', phone: true, adm: true, text: 'Envie o laudo do laboratório em PDF e receba a explicação com gráficos, ligada ao talhão. Guarde quantas análises quiser e veja o que mudou.' },
  { id: 'tv', name: 'TV da fazenda', icon: 'tv', where: 'TV ou computador', phone: true, adm: true, text: 'Deixe uma TV ligada mostrando a fazenda ao vivo: mapa, talhões, andamento da safra, solo e notícias do agro. O Editor liga com um código.' },
  { id: 'ordens', name: 'Ordem de serviço', icon: 'tool', where: 'Computador e celular', phone: true, both: true, pair: 'estoque', text: 'Lance a ordem que o operador preencheu no papel: funcionário, máquina, implemento, horímetro, diesel e produtos. Mostra o custo de cada talhão, por mês e por safra.' },
  { id: 'estoque', name: 'Estoque', icon: 'box', where: 'Computador e celular', phone: true, both: true, pair: 'ordens', text: 'Cadastre defensivos, adubos, sementes e diesel. Cada ordem de serviço desconta sozinha o que foi usado no talhão.' },
  { id: 'servico', name: 'Acompanhamento de serviço', icon: 'pin', where: 'Android do operador', phone: true, both: true, text: 'Programe o serviço de cada talhão. O operador toca em iniciar, guarda o celular no bolso, e o mapa vai pintando ao vivo o que já foi feito.' },
  { id: 'toneis', name: 'Silos e tonéis', icon: 'box', where: 'Computador e celular', phone: true, both: true, text: 'Cadastre os tonéis de leite e diesel e os silos de colheita e ração, e registre o que entra e o que sai. O administrador vê cada um enchendo e esvaziando no painel dele.' },
  { id: 'pecuaria', name: 'Pecuária', icon: 'cow', where: 'Computador e celular', phone: true, both: true, text: 'Currais com mapa próprio, animais e lotes, saúde, receitas, ração, ordenha e custo por animal. Usa os produtos do Estoque e os Silos e tonéis.' },
];
export const PAIR_NOTE = 'Ordem de serviço e Estoque funcionam juntos: ao ativar um, o outro também é ativado. Antes da primeira pulverização, cadastre no Estoque os defensivos que a fazenda tem.';

/** Sem usuário é a demonstração, que mostra tudo. */
export const hasPlugin = (user: User | null, id: PluginId) => !user || !!user.plugins?.includes(id);
