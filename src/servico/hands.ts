import type { Service } from './store';

/** Braçal em andamento: quem está fazendo. */
export const handsOn = (s: Pick<Service, 'bracal' | 'status' | 'fazendo'>) => (s.bracal && s.status === 'andando' ? s.fazendo ?? [] : []);
