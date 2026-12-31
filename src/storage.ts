import { dropShelf } from './shelf';
export const GUEST = 'syncronag-maps:v1';
export const keyOf = (userId: string) => `syncronag-maps:u:${userId}`;

/** Resultados de solo, para a ficha do talhão abrir sem internet. */
export const soilKey = (userId: string) => `syncronag-maps:solo:${userId}`;
/** Ordens de serviço, inclusive as que esperam a internet. */
export const ordersKey = (userId: string) => `syncronag-maps:os:${userId}`;

/** Serviços do campo: a lista, para abrir sem internet, e o que está sendo feito agora. */
export const servicesKey = (userId: string) => `syncronag-maps:servicos:${userId}`;
export const workingKey = (userId: string) => `syncronag-maps:executando:${userId}`;
/** Chave com que este aparelho entrega a pintura mesmo fora da conta. */
export const handKey = (userId: string) => `syncronag-maps:entrega:${userId}`;

export const read = (key: string): any => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
};
export const write = (key: string, v: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
};
export const drop = (key: string) => { try { localStorage.removeItem(key); } catch { /* sem armazenamento */ } };
/** As ordens ficam em dois lugares: o comum, que abre na hora, e o grande, para quando não cabem. */
export const dropOrders = (userId: string) => { drop(ordersKey(userId)); dropShelf(ordersKey(userId)); };

/** As últimas ações, do Desfazer. */
export const trailKey = (userId = 'visita') => `syncronag-maps:acoes:${userId}`;

/** Sair da conta ou ser bloqueado não pode levar a pintura que o servidor ainda não confirmou: ela espera aqui até a mesma pessoa entrar de novo. */
export const dropWork = (userId: string) => {
  const w = read(workingKey(userId));
  if (!w?.now && !w?.endings?.length) { drop(workingKey(userId)); drop(handKey(userId)); }
};
