import type { IconName } from './Icon';
import type { User } from './session';

export type PluginId = 'trajeto' | 'locais' | 'solo' | 'tv';
/** Catálogo. Os códigos e nomes se repetem em supabase/functions/acessos. */
export const PLUGINS: { id: PluginId; name: string; icon: IconName; where: string; /** Aparece na lista do celular. */ phone: boolean; /** Quem usa é o administrador, e não o Editor. */ adm?: boolean; text: string }[] = [
  { id: 'trajeto', name: 'Rotas', icon: 'route', where: 'Computador e celular', phone: true, text: 'Desenhe ou importe o trajeto da fazenda, ou grave o caminho andando com o aplicativo Android.' },
  { id: 'locais', name: 'Locais e áreas especiais', icon: 'pin', where: 'Computador e celular', phone: true, text: 'Marca sede, posto de bombeiro, usina e outros pontos, e delimita mata, represa, curral e área de risco com cores próprias.' },
  { id: 'solo', name: 'Análise de solo', icon: 'soil', where: 'Computador e celular', phone: true, adm: true, text: 'Envie o laudo do laboratório em PDF e receba a explicação com gráficos, ligada ao talhão. Guarde o histórico de análises, calagem, adubação e outros tratos.' },
  { id: 'tv', name: 'TV da fazenda', icon: 'tv', where: 'TV com navegador, TV Box ou computador', phone: true, adm: true, text: 'Deixe uma TV ligada mostrando a fazenda ao vivo: mapa, talhões, andamento da safra, solo e novidades. O administrador liga com um código.' },
];

/** Sem usuário é a demonstração, que mostra tudo. */
export const hasPlugin = (user: User | null, id: PluginId) => !user || !!user.plugins?.includes(id);
