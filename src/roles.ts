import type { User } from './session';

/** `papel` antigo, guardado no aparelho antes de existir o Escritório: valia o ADM. */
export const canEdit = (u: User) => u.editaMapa ?? (u.papel === 'ADM' || u.papel === 'EDITOR');
