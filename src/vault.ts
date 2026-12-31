import { cloud } from './cloud';

/** A área de arquivos: PDFs e fotos ficam aqui, e não no banco. O caminho é tipo/empresa/id. Quem pode pôr e abrir, o servidor decide. */
const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const box = () => cloud!.storage.from('arquivos');
/** Guarda e devolve "guardado:caminho". Vazio quando não deu: quem chama manda pelo caminho antigo, dentro do banco, e nada se perde. */
export async function keep(kind: 'laudo' | 'nota' | 'cliente', company: string, id: string, bytes: Uint8Array, type: string): Promise<string> {
  const path = `${kind}/${company}/${id}.${EXT[type]}`;
  if (!EXT[type]) return '';
  try {
    const { error } = await box().upload(path, bytes, { contentType: type, upsert: false, cacheControl: '31536000' });
    // já tinha subido antes de o sinal cair: serve
    if (error && !/exist|duplicate/i.test(error.message)) return '';
    setTimeout(() => dispatchEvent(new Event('syncronag:arquivo')), 4000);
    return `guardado:${path}`;
  } catch { return ''; }
}
export async function fetchKept(path: string): Promise<Uint8Array> {
  const { data, error } = await box().download(path);
  if (error || !data) throw new Error('Não consegui abrir o arquivo. Verifique a internet.');
  return new Uint8Array(await data.arrayBuffer());
}
export const typeOf = (path: string) => Object.entries(EXT).find(([, x]) => path.endsWith(`.${x}`))?.[0] ?? 'application/pdf';
export const toUrl = (b: Uint8Array, type: string) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return `data:${type};base64,${btoa(s)}`; };
export const fromUrl = (url: string) => ({ type: /^data:([^;,]+)/.exec(url)?.[1] ?? '', bytes: Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)) });
