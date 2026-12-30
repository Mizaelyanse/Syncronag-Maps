import { useEffect, useRef, useState } from 'react';
import { Confirm, useAction } from '../Access';
import { Icon } from '../Icon';
import { Page } from '../os/Page';
import { fileOf, PHOTOS, shrinkPhoto, type Draft, type NoteFile, type Notes } from './store';
import './anota.css';

const blank = (campo: string): Draft => ({ id: crypto.randomUUID(), campo, texto: '', files: [], sent: [], gone: [], em: new Date().toISOString(), go: false });
export function Thumb({ file, onOpen }: { file: NoteFile; onOpen?: (url: string) => void }) {
  const [url, setUrl] = useState(file.dados ?? ''), [bad, setBad] = useState(false);
  useEffect(() => { if (file.dados) return setUrl(file.dados); let on = true; fileOf(file.id).then((u) => on && setUrl(u), () => on && setBad(true)); return () => { on = false; }; }, [file.id, file.dados]);
  return url ? <button type="button" className="note-photo" aria-label="Abrir a foto" onClick={() => onOpen?.(url)}><img src={url} alt="" /></button> : <span className="note-photo wait">{bad ? 'Sem sinal' : ''}</span>;
}
/** A foto inteira, por cima de tudo. */
export const Photo = ({ url, onClose }: { url: string; onClose: () => void }) => { const ref = useRef<HTMLDialogElement>(null); useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []); return <dialog ref={ref} className="note-big" onClose={onClose} onClick={() => ref.current?.close()}><img src={url} alt="Foto da anotação" /><button type="button">Fechar</button></dialog>; };

/** O bloco do visitante: um talhão, o que ele viu, até 6 fotos e 1 PDF. Funciona sem sinal. */
export function NoteForm({ notes, fields, start, until, onNote, onBack }: { notes: Notes; fields: { id: string; name: string }[]; /** Talhão aberto no mapa. */ start?: string; /** "31/12, às 18h". */ until: string; onNote: (t: string) => void; onBack: () => void }) {
  const [campo, setCampo] = useState(start ?? ''), [d, setD] = useState<Draft | null>(null), [big, setBig] = useState(''), [asking, setAsking] = useState(false), cam = useRef<HTMLInputElement>(null), pdf = useRef<HTMLInputElement>(null), { busy, error, act } = useAction(async () => {});
  const there = notes.list.find((n) => n.campo === campo && !n.guardada_em), kept = notes.list.filter((n) => n.campo === campo && n.guardada_em);
  // continua a deste talhão: primeiro a do celular, depois a que já foi
  useEffect(() => { if (!campo) return setD(null); const local = notes.drafts.find((x) => x.campo === campo); setD((old) => (old?.campo === campo ? old : local ?? (there ? { id: there.id, campo, texto: there.texto, files: there.files, sent: there.files.map((f) => f.id), gone: [], em: there.criado_em, go: false } : blank(campo)))); }, [campo, there?.id, notes.drafts.length]);
  const change = (p: Partial<Draft>) => { if (!d) return; const next = { ...d, ...p, go: false }; setD(next); notes.write(next); };
  const photos = d?.files.filter((f) => f.tipo === 'foto') ?? [], doc = d?.files.find((f) => f.tipo === 'pdf');
  const add = (files: FileList | null) => act(async () => {
    if (!d || !files?.length) return;
    const room = PHOTOS - photos.length, got: NoteFile[] = [];
    for (const f of [...files].slice(0, room)) got.push({ id: crypto.randomUUID(), tipo: 'foto', ordem: photos.length + got.length, nome: f.name.slice(0, 120), paginas: null, dados: await shrinkPhoto(f) });
    change({ files: [...d.files, ...got] });
    if (files.length > room) throw new Error(`Cabem ${PHOTOS} fotos. Ficaram as primeiras.`);
  });
  const addPdf = (f?: File) => act(async () => {
    if (!d || !f) return;
    if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) throw new Error('Escolha um arquivo PDF.');
    if (f.size > 3e6) throw new Error('O PDF tem mais de 3 MB. Escolha um menor.');
    const bytes = new Uint8Array(await f.arrayBuffer());
    let pages: number | null = null;
    try { pages = await (await import('./pages')).pagesOf(bytes); } catch { throw new Error('Não consegui abrir este PDF. Tente outro.'); }
    const url = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(new Error('Não consegui ler o arquivo.')); r.readAsDataURL(new Blob([bytes], { type: 'application/pdf' })); });
    change({ files: [...d.files.filter((x) => x.tipo !== 'pdf'), { id: crypto.randomUUID(), tipo: 'pdf', ordem: 9, nome: f.name.slice(0, 120), paginas: pages, dados: url }], gone: doc && d.sent.includes(doc.id) ? [...d.gone, doc.id] : d.gone });
  });
  const drop = (f: NoteFile) => d && change({ files: d.files.filter((x) => x.id !== f.id), sent: d.sent.filter((x) => x !== f.id), gone: d.sent.includes(f.id) ? [...d.gone, f.id] : d.gone });
  const empty = !d || (!d.texto.trim() && !d.files.length), queued = notes.drafts.find((x) => x.campo === campo)?.go;
  const send = () => act(async () => { await notes.write({ ...d!, texto: d!.texto.trim(), go: true }); onNote(navigator.onLine ? 'Enviando para o Escritório.' : 'Guardada neste celular. Vai sozinha quando houver sinal.'); onBack(); });
  return (
    <Page icon="list" title="Anotação" back="Mapa" onBack={onBack}>
      <div className="note-form">
        <label>Talhão<select value={campo} onChange={(e) => { setD(null); setCampo(e.target.value); }}><option value="" disabled>Escolha o talhão</option>{fields.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
        {d && <>
          {kept.length > 0 && <p className="solo-soft">O Escritório já guardou {kept.length === 1 ? 'uma anotação sua' : `${kept.length} anotações suas`} deste talhão. Esta é outra.</p>}
          <label>O que você viu<textarea id="note-text" rows={5} maxLength={4000} value={d.texto} placeholder="Ferrugem no café, mais forte perto da mata" onChange={(e) => change({ texto: e.target.value })} /></label>
          <h3>Fotos, {photos.length} de {PHOTOS}</h3>
          <div className="note-photos">{photos.map((f) => <div key={f.id}><Thumb file={f} onOpen={setBig} /><button type="button" className="note-x" aria-label="Tirar a foto" onClick={() => drop(f)}><Icon name="close" /></button></div>)}
            {photos.length < PHOTOS && <button type="button" className="note-photo add" disabled={busy} onClick={() => cam.current?.click()}><b>+</b>{busy ? 'Abrindo' : 'Foto'}</button>}</div>
          <input ref={cam} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = e.target.files; if (f?.length) add(f).finally(() => { if (cam.current) cam.current.value = ''; }); }} />
          {doc ? <div className="note-pdf"><Icon name="file" /><span><b>{doc.nome || 'Documento'}</b><small>{doc.paginas ? `${doc.paginas} ${doc.paginas === 1 ? 'página' : 'páginas'}` : '1 de 1'}</small></span><button type="button" onClick={() => drop(doc)}>Tirar</button></div> : <button type="button" className="note-add-pdf" disabled={busy} onClick={() => pdf.current?.click()}><Icon name="file" />Juntar um PDF</button>}
          <input ref={pdf} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) addPdf(f).finally(() => { if (pdf.current) pdf.current.value = ''; }); }} />
          <p className="note-until">Some em {until}, junto com o seu acesso, se o Escritório não guardar.</p>
          {queued && <p className="solo-soft" role="status">Esperando sinal para enviar.</p>}
          {(error || notes.bad) && <p className="warn" role="alert">{error || notes.bad}</p>}
          <button type="button" className="primary note-send" disabled={busy || empty} onClick={send}>Enviar para o Escritório</button>
          {(there || !empty) && <button type="button" className="danger" disabled={busy} onClick={() => setAsking(true)}>Apagar esta anotação</button>}
        </>}
      </div>
      {big && <Photo url={big} onClose={() => setBig('')} />}
      {asking && <Confirm title="Apagar esta anotação?" text="Saem o texto, as fotos e o PDF. Não dá para voltar." ok="Apagar" onYes={() => act(async () => { await notes.remove(campo, there?.id); onNote('Anotação apagada.'); onBack(); })} onClose={() => setAsking(false)} />}
    </Page>
  );
}
