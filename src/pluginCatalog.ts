import type { IconName } from './Icon';
import type { User } from './session';

export type PluginId = 'trajeto' | 'locais';
/** Catálogo. Os códigos e nomes se repetem em supabase/functions/acessos. */
export const PLUGINS: { id: PluginId; name: string; icon: IconName; where: string; /** Aparece na lista do celular. */ phone: boolean; text: string }[] = [
  { id: 'trajeto', name: 'Rotas', icon: 'route', where: 'Computador e celular', phone: true, text: 'Desenhe ou importe o trajeto da fazenda, ou grave o caminho andando com o aplicativo Android.' },
  { id: 'locais', name: 'Locais e áreas especiais', icon: 'pin', where: 'Computador e celular', phone: true, text: 'Marca sede, posto de bombeiro, usina e outros pontos, e delimita APP, mata e represa com cores próprias.' },
];

/** Sem usuário é a demonstração, que mostra tudo. */
export const hasPlugin = (user: User | null, id: PluginId) => !user || !!user.plugins?.includes(id);
