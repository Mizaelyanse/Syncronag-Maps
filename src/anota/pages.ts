import { withPdf } from '../solo/pdf';
/** Quantas páginas tem. Só carrega o leitor de PDF quando alguém junta um. */
export const pagesOf = (bytes: Uint8Array): Promise<number> => withPdf(bytes, async (doc) => doc.numPages);
