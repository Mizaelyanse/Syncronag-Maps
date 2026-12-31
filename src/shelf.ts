/** Listas grandes no próprio aparelho. O guardado comum do navegador para em uns 5 MB: com muitas ordens, a lista não cabia e nada ficava para usar sem internet. */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('syncronag-listas', 1); r.onupgradeneeded = () => { r.result.createObjectStore('listas'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function box<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try { return await new Promise<T>((ok, no) => { const t = db.transaction('listas', mode), r = work(t.objectStore('listas')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); } finally { db.close(); }
}
export const takeShelf = async <T,>(key: string): Promise<T | null> => { try { return (await box<T | undefined>('readonly', (s) => s.get(key))) ?? null; } catch { return null; } };
export const putShelf = async (key: string, v: unknown): Promise<boolean> => { try { await box('readwrite', (s) => s.put(v, key) as IDBRequest<unknown>); return true; } catch { return false; } };
/** Sair da conta apaga o que ficou no aparelho. */
export const dropShelf = async (key: string) => { try { await box('readwrite', (s) => s.delete(key) as IDBRequest<unknown>); } catch { /* sem banco no aparelho */ } };
