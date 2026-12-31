import { useState } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { Icon } from '../Icon';
import { isApp } from '../native';
import { Page } from '../os/Page';
import { save } from '../sealPdf';
import { PdfView } from '../solo/PdfView';
import { Photo, Thumb } from './NoteForm';
import { bytesOf, fileOf, photosEnd, when, type Note, type Notes } from './store';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
/** Uma anotação, como chegou. Guardar é só do Escritório. */
export function NoteCard({ note: n, canKeep, onDone }: { note: Note; canKeep: boolean; onDone: () => Promise<void> }) {
  const [big, setBig] = useState(''), [view, setView] = useState<Uint8Array | null>(null), { busy, error, act } = useAction(onDone), pdf = n.files.find((f) => f.tipo === 'pdf'), photos = n.files.filter((f) => f.tipo === 'foto');
  const openPdf = () => act(async () => setView(bytesOf(await fileOf(pdf!.id))));
  return (
    <article className="note-card">
      <header><i aria-hidden="true">{initials(n.por_nome)}</i><span><b>{n.por_nome}</b><small>Visitante, {when(n.criado_em)}</small></span></header>
      {n.texto && <p>{n.texto}</p>}
      {photos.length > 0 && <div className="note-photos small">{photos.map((f) => <Thumb key={f.id} file={f} onOpen={setBig} />)}</div>}
      {n.guardada_em && (photos.length > 0 ? <p className="solo-soft">{photos.length === 1 ? 'A foto fica' : 'As fotos ficam'} até {photosEnd(n.guardada_em).toLocaleDateString('pt-BR')}. O texto{pdf ? ' e o PDF ficam' : ' fica'} para sempre.</p> : n.fotos_sairam_em && <p className="solo-soft">As fotos saíram em {new Date(n.fotos_sairam_em).toLocaleDateString('pt-BR')}, depois de 6 meses.</p>)}
      {pdf && <button type="button" className="note-pdf" onClick={openPdf}><Icon name="file" /><span><b>{pdf.nome || 'Documento'}</b>{pdf.paginas && <small>{pdf.paginas} {pdf.paginas === 1 ? 'página' : 'páginas'}</small>}</span></button>}
      {n.guardada_em ? <div className="note-kept"><Icon name="check" /><span><b>Guardada na pasta do talhão</b><small>por {n.guardada_por}, {when(n.guardada_em)}</small></span></div> : <p className="note-until"><Icon name="bell" /><span>{n.some_em ? <>Some em <b>{when(n.some_em)}</b>, com o acesso dessa pessoa</> : 'Some com o acesso dessa pessoa'}</span></p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="note-acts">{!n.guardada_em && canKeep && <button className="primary" disabled={busy} title={photos.length ? 'O texto e o PDF ficam para sempre. As fotos, por 6 meses.' : undefined} onClick={() => act(async () => { const { error: e } = await cloud!.rpc('anotacao_guardar', { p_id: n.id }); if (e) throw new Error('Não consegui guardar. Verifique a internet e tente de novo.'); }, photos.length ? 'Guardada na pasta do talhão. As fotos ficam por 6 meses.' : 'Guardada na pasta do talhão.')}>{busy ? 'Guardando' : 'Guardar'}</button>}{pdf && !isApp && <button disabled={busy} onClick={() => act(async () => save(bytesOf(await fileOf(pdf.id)), pdf.nome || 'anotacao.pdf'))}>Baixar PDF</button>}{photos.length > 0 && !isApp && <button disabled={busy} onClick={() => act(async () => { for (const [i, f] of photos.entries()) { Object.assign(document.createElement('a'), { href: await fileOf(f.id), download: `foto-${n.criado_em.slice(0, 10)}-${i + 1}.jpg` }).click(); await new Promise((ok) => setTimeout(ok, 300)); } })}>{photos.length === 1 ? 'Baixar foto' : 'Baixar fotos'}</button>}</div>
      {!n.guardada_em && !canKeep && <p className="solo-soft">Só o Escritório guarda.</p>}
      {big && <Photo url={big} onClose={() => setBig('')} />}
      {view && <PdfView bytes={view} name={pdf?.nome || 'Documento'} onClose={() => setView(null)} />}
    </article>
  );
}
/** Pasta Anotações do talhão. */
export const NotesPage = ({ title, list, notes, canKeep, onBack }: { title: string; list: Note[]; notes: Notes; canKeep: boolean; onBack: () => void }) => (
  <Page icon="list" title="Anotações" back="Voltar" onBack={onBack}><h2>{title}</h2>{list.length ? <div className="note-list">{list.map((n) => <NoteCard key={n.id} note={n} canKeep={canKeep} onDone={notes.load} />)}</div> : <p className="empty">Nenhuma anotação neste talhão. Quem escreve é o visitante, pelo celular dele.</p>}</Page>
);
