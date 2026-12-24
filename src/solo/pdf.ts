import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker&url';
import { parseReport, type Piece, type Report } from './parse';

GlobalWorkerOptions.workerSrc = workerUrl;
const PAGES = 20;

export async function withPdf<T>(bytes: Uint8Array, use: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  // o leitor toma posse dos bytes que recebe: vai uma cópia
  const task = getDocument({ data: bytes.slice(), useWasm: false });
  try { return await use(await task.promise); } finally { task.destroy(); }
}

/** Lê o laudo aqui mesmo, no aparelho: o documento não passa por nenhum serviço de fora. */
export const readPdf = (bytes: Uint8Array): Promise<Report> => withPdf(bytes, async (doc) => {
  const pieces: Piece[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, PAGES); n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    for (const i of items) if ('str' in i) pieces.push({ s: i.str, x: i.transform[4], y: i.transform[5] - n * 5000, w: i.width });
  }
  return parseReport(pieces);
});
