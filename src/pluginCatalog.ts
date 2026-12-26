import type { IconName } from './Icon';
import type { User } from './session';

export type PluginId = 'trajeto' | 'locais' | 'solo' | 'tv' | 'ordens' | 'estoque' | 'servico' | 'toneis' | 'pecuaria';
/** Catálogo. Os códigos e nomes se repetem em supabase/functions/acessos. */
export const PLUGINS: { id: PluginId; name: string; icon: IconName; where: string; /** Aparece na lista do celular. */ phone: boolean; /** Quem usa é o administrador, e não o Editor. */ adm?: boolean; /** Usado pelo administrador e pelo Editor. */ both?: boolean; /** Só funciona junto com este: um ativa o outro. */ pair?: PluginId; text: string }[] = [
  { id: 'trajeto', name: 'Rotas', icon: 'route', where: 'Computador e celular', phone: true, text: 'Desenhe, importe ou grave andando o trajeto da fazenda.' },
  { id: 'locais', name: 'Locais e áreas especiais', icon: 'pin', where: 'Computador e celular', phone: true, text: 'Marque sede, porteira, mata, represa e área de risco no mapa.' },
  { id: 'solo', name: 'Análise de solo', icon: 'soil', where: 'Computador e celular', phone: true, adm: true, text: 'Envie o laudo em PDF e receba a explicação com gráficos, talhão por talhão.' },
  { id: 'tv', name: 'TV da fazenda', icon: 'tv', where: 'TV ou computador', phone: true, adm: true, text: 'A fazenda ao vivo em uma TV: mapa, safra, solo e notícias do agro.' },
  { id: 'ordens', name: 'Ordem de serviço', icon: 'tool', where: 'Computador e celular', phone: true, both: true, pair: 'estoque', text: 'Mande o serviço, feche a ordem e veja o custo de cada talhão.' },
  { id: 'estoque', name: 'Estoque', icon: 'box', where: 'Computador e celular', phone: true, both: true, pair: 'ordens', text: 'Defensivos, adubos, sementes e diesel. A ordem de serviço dá baixa sozinha.' },
  { id: 'servico', name: 'Acompanhamento de serviço', icon: 'eye', where: 'Android do operador', phone: true, both: true, text: 'O operador inicia no celular e o mapa pinta ao vivo o que já foi feito.' },
  { id: 'toneis', name: 'Silos e tonéis', icon: 'silo', where: 'Computador e celular', phone: true, both: true, text: 'Leite, diesel, colheita e ração: o que entra, o que sai e quanto tem.' },
  { id: 'pecuaria', name: 'Pecuária', icon: 'cow', where: 'Computador e celular', phone: true, both: true, text: 'Curral com mapa próprio, animais, saúde, ração, ordenha e custo por animal.' },
];
export const PAIR_NOTE = 'Ordem de serviço e Estoque funcionam juntos: ao ativar um, o outro também é ativado. Antes da primeira pulverização, cadastre no Estoque os defensivos que a fazenda tem.';

/** Sem usuário é a demonstração, que mostra tudo. */
export const hasPlugin = (user: User | null, id: PluginId) => !user || !!user.plugins?.includes(id);
