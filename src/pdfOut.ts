import { registerPlugin } from '@capacitor/core';

/** Só no aplicativo Android: o navegador já baixa sozinho. Ver Arquivo.java. */
const Arquivo = registerPlugin<{ compartilhar(o: { nome: string; dados: string }): Promise<void>; salvar(o: { nome: string; dados: string }): Promise<{ onde: string }> }>('Arquivo');
export const fileName = (t: string) => `${t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\.pdf$/i, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'documento'}.pdf`;
/** Em pedaços: de uma vez, um PDF grande estoura a pilha do celular. */
export function base64(bytes: Uint8Array): string { let t = ''; for (let i = 0; i < bytes.length; i += 24576) t += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))); return t; }
export const shareFile = (bytes: Uint8Array, name: string) => Arquivo.compartilhar({ nome: fileName(name), dados: base64(bytes) });
/** Diz onde ficou, ou vazio se a pessoa desistiu. */
export const storeFile = async (bytes: Uint8Array, name: string) => (await Arquivo.salvar({ nome: fileName(name), dados: base64(bytes) })).onde;
