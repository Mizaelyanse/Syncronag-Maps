import type { IconName } from './Icon';
import type { User } from './session';

export type PluginId = 'trajeto' | 'locais' | 'solo';
/** Catálogo. Os códigos e nomes se repetem em supabase/functions/acessos. */
export const PLUGINS: { id: PluginId; name: string; icon: IconName; where: string; /** Aparece na lista do celular. */ phone: boolean; /** Quem usa é o administrador, e não o Editor. */ adm?: boolean; text: string }[] = [
  { id: 'trajeto', name: 'Rotas', icon: 'route', where: 'Computador e celular', phone: true, text: 'Desenhe ou importe o trajeto da fazenda, ou grave o caminho andando com o aplicativo Android.' },
  { id: 'locais', name: 'Locais e áreas especiais', icon: 'pin', where: 'Computador e celular', phone: true, text: 'Marca sede, posto de bombeiro, usina e outros pontos, e delimita APP, mata e represa com cores próprias.' },
  { id: 'solo', name: 'Análise de solo', icon: 'soil', where: 'Computador e celular', phone: true, adm: true, text: 'Envie o laudo do laboratório em PDF e receba a explicação em linguagem simples, ligada ao talhão. Todos veem o resultado na ficha do talhão.' },
];

/** Sem usuário é a demonstração, que mostra tudo. */
export const hasPlugin = (user: User | null, id: PluginId) => !user || !!user.plugins?.includes(id);
