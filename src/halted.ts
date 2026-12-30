/** Contrato vencido, na etapa de só consulta. Fica fora do React: quem grava os mapas pergunta aqui. */
let now = false;
export const deny = 'syncronag:consulta';
export const setHalted = (v: boolean) => { now = v; };
/** Verdadeiro quando não pode lançar, e já avisa na tela. */
export const isHalted = () => { if (now) dispatchEvent(new Event(deny)); return now; };
/** O servidor recusou porque é só consulta. */
export const watchReply = async (r: Response): Promise<Response> => { if (r.status >= 400 && r.status < 500) r.clone().text().then((t) => { if (t.includes('SO_CONSULTA')) dispatchEvent(new Event(deny)); }, () => {}); return r; };
