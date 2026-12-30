import type { User } from './session';

/** `papel` antigo, guardado no aparelho antes de existir o Escritório: valia o ADM. */
/** Custos e salários: Diretoria, Coordenadoria e Escritório. */
export const seesCosts = (u: Pick<User, 'papel'>) => u.papel === 'ADM' || u.papel === 'EDITOR';
export const canEdit = (u: User) => u.editaMapa ?? (u.papel === 'ADM' || u.papel === 'EDITOR');
