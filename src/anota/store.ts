import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cloud } from '../cloud';
import { fetchKept, fromUrl, keep, toUrl, typeOf } from '../vault';
import type { User } from '../session';

export type NoteFile = { id: string; tipo: 'foto' | 'pdf'; ordem: number; nome: string; paginas: number | null; /** Só no celular de quem escreve, ou quando alguém abre. */ dados?: string };
export type Note = { id: string; campo: string; texto: string; por: string | null; por_nome: string; criado_em: string; mudou_em: string; guardada_em: string | null; guardada_por: string | null; /** As fotos guardadas saem depois de 6 meses. O texto e o PDF ficam. */ fotos_sairam_em?: string | null; /** Quando some, com o acesso de quem escreveu. */ some_em: string | null; files: NoteFile[] };
/** O que o visitante escreveu neste celular, até chegar inteiro no servidor. */
export type Draft = { id: string; campo: string; texto: string; files: NoteFile[]; /** Já estão lá. */ sent: string[]; /** Tirados aqui, falta tirar lá. */ gone: string[]; em: string; /** Tocou em enviar. */ go: boolean };
export const PHOTOS = 6;

// fotos não cabem no guardado comum do navegador: ficam no banco do próprio aparelho
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('syncronag-anota', 1); r.onupgradeneeded = () => { r.result.createObjectStore('notas'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function box<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try { return await new Promise<T>((ok, no) => { const t = db.transaction('notas', mode), r = work(t.objectStore('notas')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); } finally { db.close(); }
}
const KEY = (user: string) => `u:${user}`;
export const readDrafts = async (user: string): Promise<Draft[]> => { try { return (await box<Draft[] | undefined>('readonly', (s) => s.get(KEY(user)))) ?? []; } catch { return []; } };
const saveDrafts = (user: string, l: Draft[]) => box('readwrite', (s) => (l.length ? s.put(l, KEY(user)) : s.delete(KEY(user))) as IDBRequest<unknown>);
/** Sair da conta apaga o que ficou no aparelho. */
export const dropNotes = async (user: string) => { try { await box('readwrite', (s) => s.delete(KEY(user)) as IDBRequest<unknown>); } catch { /* sem banco no aparelho */ } };

export const noteFail = (m: string) => (m.includes('ANOTA_GUARDADA') ? 'O Escritório já guardou esta anotação. Ela não muda mais.' : m.includes('ANOTA_LIMITE') ? 'Cabem até 6 fotos e 1 PDF por talhão.' : m.includes('ESPACO_CHEIO') ? 'O armazenamento da fazenda acabou. A anotação fica guardada aqui e vai quando abrirem espaço. Avise o Escritório.' : m.includes('ANOTA_CHEIO') ? 'O espaço de fotos da fazenda acabou. Avise o Escritório.' : m.includes('ANOTA_TALHAO') ? 'Este talhão não existe mais.' : m.includes('ANOTA_ACESSO') ? 'O seu acesso terminou. A anotação não pode mais ser enviada.' : '');

/** Reduz a foto no próprio celular: 1.280 pontos bastam para ver uma folha doente. */
export async function shrinkPhoto(file: File): Promise<string> {
  const b = await createImageBitmap(file).catch(() => { throw new Error('Não consegui abrir esta foto. Tente outra.'); });
  for (const [size, q] of [[1280, 0.72], [1280, 0.55], [1000, 0.6], [800, 0.55]]) {
    const k = Math.min(1, size / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
    c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length < 460000) return url;
  }
  throw new Error('A foto é grande demais. Tente outra.');
}

/** `writer`: o visitante, que escreve. Os outros que podem ler são o Escritório e a chefia. */
export function useNotes(user: User | null) {
  const writer = user?.funcao === 'VISITANTE', on = !!user && !!cloud && (writer || user.papel === 'ADM' || user.papel === 'EDITOR');
  const [list, setList] = useState<Note[]>([]), [drafts, setDrafts] = useState<Draft[]>([]), [bad, setBad] = useState(''), mine = useRef<Draft[]>([]), busy = useRef(false), ready = useRef<Promise<void>>(Promise.resolve());
  const load = useCallback(async () => {
    if (!on) return;
    const [n, f, p] = await Promise.all([cloud!.from('anotacoes').select('id,campo,texto,por,por_nome,criado_em,mudou_em,guardada_em,guardada_por,fotos_sairam_em').order('criado_em', { ascending: false }).limit(1000), cloud!.from('anotacoes_arquivos').select('id,anotacao,tipo,ordem,nome,paginas').order('ordem').limit(5000), cloud!.rpc('anotacoes_prazos')]);
    if (n.error || f.error) return;
    const until = new Map(((p.data ?? []) as { id: string; some_em: string | null }[]).map((x) => [x.id, x.some_em]));
    setList((n.data as Omit<Note, 'files' | 'some_em'>[]).map((x) => ({ ...x, some_em: until.get(x.id) ?? null, files: (f.data as (NoteFile & { anotacao: string })[]).filter((y) => y.anotacao === x.id) })));
  }, [on]);
  const store = useCallback(async (l: Draft[]) => { mine.current = l; setDrafts(l); try { await saveDrafts(user!.id, l); } catch { setBad('Não consegui guardar neste celular. Libere espaço e tente de novo.'); } }, [user?.id]);
  /** Manda uma coisa de cada vez e marca o que já foi: sinal que cai no meio não perde nem repete. */
  const flush = useCallback(async () => {
    if (!writer || busy.current || !navigator.onLine) return;
    busy.current = true;
    let any = false;
    const change = async (id: string, f: (d: Draft) => Draft | null) => store(mine.current.flatMap((d) => { if (d.id !== id) return [d]; const x = f(d); return x ? [x] : []; }));
    try {
      for (const first of mine.current.filter((d) => d.go)) {
        const key = first.id, now = () => mine.current.find((d) => d.id === key), text = first.texto, saved = await cloud!.rpc('anotacao_salvar', { p_id: key, p_campo: first.campo, p_texto: text });
        if (saved.error) { const why = noteFail(saved.error.message); if (why) setBad(why); if (saved.error.message.includes('ANOTA_TALHAO') || saved.error.message.includes('ANOTA_GUARDADA')) await change(key, (d) => ({ ...d, go: false })); continue; }
        any = true;
        const at = saved.data as string;
        let failed = false;
        for (const g of first.gone) { const { error } = await cloud!.rpc('anotacao_tirar', { p_arquivo: g }); if (error) { failed = true; break; } await change(key, (d) => ({ ...d, gone: d.gone.filter((x) => x !== g) })); }
        for (const f of failed ? [] : first.files.filter((x) => x.dados && !first.sent.includes(x.id))) {
          if (!now()?.files.some((x) => x.id === f.id)) continue;
          const send = (p_dados: string) => cloud!.rpc('anotacao_arquivo', { p_id: f.id, p_anotacao: at, p_tipo: f.tipo, p_ordem: f.ordem, p_nome: f.nome, p_paginas: f.paginas, p_dados });
          const raw = fromUrl(f.dados!), kept = await keep('nota', user!.empresa, f.id, raw.bytes, raw.type);
          let { error } = await send(kept || f.dados!);
          if (kept && error?.message.includes('ARQUIVO_FALTA')) ({ error } = await send(f.dados!));
          if (error) { const why = noteFail(error.message); if (why) setBad(why); failed = true; break; }
          await change(key, (d) => ({ ...d, sent: [...d.sent, f.id] }));
        }
        // mexeu enquanto enviava: fica para a próxima volta
        if (!failed) await change(key, (d) => (d.texto === text && !d.gone.length && d.files.every((x) => !x.dados || d.sent.includes(x.id)) ? null : d));
      }
    } catch { /* sem sinal: continua guardado aqui */ } finally { busy.current = false; }
    if (any) await load();
  }, [writer, store, load]);
  useEffect(() => {
    if (!on) { setList([]); setDrafts([]); mine.current = []; return; }
    ready.current = writer ? readDrafts(user!.id).then((l) => { mine.current = l; setDrafts(l); return flush(); }) : Promise.resolve();
    load();
    const turn = () => { flush(); if (document.visibilityState === 'visible') load(); }, every = setInterval(() => { flush(); if (!writer) load(); }, writer ? 20000 : 120000);
    addEventListener('online', turn); document.addEventListener('visibilitychange', turn);
    return () => { clearInterval(every); removeEventListener('online', turn); document.removeEventListener('visibilitychange', turn); };
  }, [on, writer, user?.id, load, flush]);
  /** Guarda no celular a cada mudança. Com `go`, vai para o Escritório assim que houver sinal. */
  const write = useCallback(async (d: Draft) => { await ready.current; setBad(''); await store([...mine.current.filter((x) => x.id !== d.id && x.campo !== d.campo), d]); if (d.go) flush(); }, [store, flush]);
  const remove = useCallback(async (campo: string, id?: string) => { await store(mine.current.filter((d) => d.campo !== campo)); if (id) { const { error } = await cloud!.rpc('anotacao_apagar', { p_id: id }); if (error) throw new Error('Não consegui apagar. Verifique a internet e tente de novo.'); await load(); } }, [store, load]);
  const waiting = drafts.filter((d) => d.go).length;
  return useMemo(() => ({ on, writer, list, drafts, waiting, bad, load, write, remove }), [on, writer, list, drafts, waiting, bad, load, write, remove]);
}
export type Notes = ReturnType<typeof useNotes>;
const cache = new Map<string, string>();
/** As fotos e o PDF vêm só quando alguém abre a anotação. */
export async function fileOf(id: string): Promise<string> {
  const had = cache.get(id);
  if (had) return had;
  const { data, error } = await cloud!.from('anotacoes_arquivos').select('dados,caminho').eq('id', id).single();
  if (error || !data) throw new Error('Não consegui abrir o arquivo. Verifique a internet.');
  const { dados, caminho } = data as { dados: string; caminho?: string | null }, url = caminho ? toUrl(await fetchKept(caminho), typeOf(caminho)) : dados;
  if (cache.size > 40) cache.clear();
  cache.set(id, url);
  return url;
}
export const bytesOf = (url: string) => Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
/** Foto guardada fica 6 meses. */
export const photosEnd = (kept: string) => { const d = new Date(kept), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + 6); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d; };
export const when = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, às ${d.getHours()}h${d.getMinutes() ? String(d.getMinutes()).padStart(2, '0') : ''}`; };
