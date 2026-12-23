export const GUEST = 'syncronag-maps:v1';
export const keyOf = (userId: string) => `syncronag-maps:u:${userId}`;

export const read = (key: string): any => {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
};
export const write = (key: string, v: unknown) => {
  try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch { return false; }
};
export const drop = (key: string) => { try { localStorage.removeItem(key); } catch { /* sem armazenamento */ } };
