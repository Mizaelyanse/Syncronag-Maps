import type { Service } from './store';

/** Minutos sem notícia de um celular que deveria estar enviando a cada 10 segundos. Até um minuto e meio é normal. */
export const quietFor = (s: Pick<Service, 'status' | 'bracal' | 'mudou_em'>) => { const n = Date.now() - Date.parse(s.mudou_em); return s.status === 'andando' && !s.bracal && n > 9e4 ? Math.max(2, Math.round(n / 6e4)) : 0; };
export const quietText = (n: number) => (n >= 60 ? `sem sinal há ${Math.floor(n / 60)} h` : `sem sinal há ${n} min`);
