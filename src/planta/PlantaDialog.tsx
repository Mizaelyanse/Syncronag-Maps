import { useMemo, useState } from 'react';
import { Modal } from '../Access';
import { isApp, isMobile } from '../native';
import { el, printSheet } from '../Seal';
import { PdfView } from '../solo/PdfView';
import { png, save } from '../sealPdf';
import { PAPER_BRAND } from '../paperBrand';
import { plantaSheet, type PlantaInput } from './sheet';
import './planta.css';

/** A planta do talhão: confere na tela, imprime ou guarda em PDF. */
export function PlantaDialog({ input, onClose }: { input: PlantaInput; onClose: () => void }) {
  const sheet = useMemo(() => plantaSheet(input), [input]), url = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sheet.svg)}`, [sheet]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [view, setView] = useState<Uint8Array | null>(null);
  const name = `planta-${input.field.number.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'talhao'}.pdf`;
  const run = async (job: () => Promise<void>) => { setBusy(true); setError(''); try { await job(); } catch { setError('Não consegui montar a folha. Tente de novo.'); } setBusy(false); };
  const print = () => run(async () => { const img = el('img', { src: url, alt: '' }); await (img as HTMLImageElement).decode(); await printSheet(el('div', { class: 'print-sheet planta-print' }, img), 'size: A4 landscape; margin: 0'); });
  const pdf = () => run(async () => {
    const [{ jsPDF }, img] = await Promise.all([import('jspdf'), png(url, isMobile ? 1754 : 2480)]); if (!img) throw new Error();
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true }); doc.setProperties({ title: `Planta do talhão ${input.field.number}`, author: PAPER_BRAND ? 'Syncronag' : input.farm }); doc.addImage(img.data, 'PNG', 0, 0, 297, 210, undefined, 'FAST');
    const bytes = new Uint8Array(doc.output('arraybuffer')); if (isApp) setView(bytes); else save(bytes, name);
  });
  return (
    <Modal wide title={`Planta do talhão ${input.field.number}`} onClose={onClose}>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="choices planta-acts">{!isMobile && <button className="primary" disabled={busy} onClick={print}>Imprimir</button>}<button className={isMobile ? 'primary' : ''} disabled={busy} onClick={pdf}>{busy ? 'Montando' : isApp ? 'Compartilhar ou salvar' : 'Baixar PDF'}</button><span>Folha A4 deitada. Para medir com a régua, imprima em tamanho real, 100%.</span></div>
      <div className="planta-view"><img src={url} alt={`Planta do talhão ${input.field.number}, na escala 1 para ${sheet.scale}`} /></div>
      {view && <PdfView bytes={view} file={name} name={`Planta do talhão ${input.field.number}`} onClose={() => setView(null)} />}
    </Modal>
  );
}
