import { useEffect, useState, type FormEvent } from 'react';
import qrcode from 'qrcode-generator';
import { cloud } from './cloud';
import { fetchLogo } from './logo';
import { SITE } from './native';
import { ROLE } from './session';
import { action, detail, type Entry, when } from './auditLog';

export type SealRow = { codigo: string; empresa: string; empresa_nome: string; de: string; ate: string; qtd: number; hash: string; gerado_em: string; gerado_por: string; nota: string };

const dateOnly = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const linkOf = (code: string) => `${SITE}?selo=${code}`;

export function el(tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
}

export function qr(text: string): SVGElement {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), ns = 'http://www.w3.org/2000/svg';
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', `-2 -2 ${n + 4} ${n + 4}`);
  svg.setAttribute('class', 'qr');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** Abre a impressão do navegador, que também salva em PDF, só com a folha. `page` troca o papel e as margens. */
export async function printSheet(sheet: HTMLElement, page?: string) {
  if (page) sheet.prepend(el('style', {}, `@page { ${page} }`));
  document.body.append(sheet);
  document.body.classList.add('printing');
  try {
    await Promise.all([...sheet.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    window.print();
  } finally {
    document.body.classList.remove('printing');
    sheet.remove();
  }
}

/** Monta a folha da auditoria e imprime. */
export async function printAudit(o: { title: string; intro: string; rows: Entry[]; seal?: SealRow; /** Logo do cliente. */ brand?: string | null }) {
  const row = (tag: string, cells: string[]) => el('tr', {}, ...cells.map((c) => el(tag, {}, c)));
  const logo = el('img', { src: './icon.svg', width: '46', height: '46', alt: '' });
  const sheet = el('div', { class: 'print-sheet' }, el('div', { class: 'print-head' }, logo, el('div', {}, el('h1', {}, o.title), el('p', {}, o.intro)), ...(o.brand ? [el('img', { src: o.brand, alt: '', class: 'print-brand' })] : [])));
  if (o.seal) {
    const s = o.seal;
    sheet.append(el('div', { class: 'print-seal' }, qr(linkOf(s.codigo)), el('div', {},
      el('b', {}, `Selo ${s.codigo}`),
      el('p', {}, `Emitido por ${s.gerado_por}, Syncronag Maps, em ${when(s.gerado_em)}.`),
      el('p', {}, `Para conferir se este documento é verdadeiro, aponte a câmera para o código ou abra ${linkOf(s.codigo)}`),
      el('p', { class: 'hash' }, `SHA-256 ${s.hash}`), ...(s.nota ? [el('p', {}, s.nota)] : []))));
  }
  sheet.append(el('table', {}, el('thead', {}, row('th', ['Data', 'Usuário', 'Função', 'Ação', 'Detalhes'])), el('tbody', {}, ...o.rows.map((e) => row('td', [when(e.em), e.por_nome, ROLE[e.papel] ?? e.papel, action(e), detail(e)])))));
  await printSheet(sheet);
}

export async function auditRows(company: string, from: string, to: string): Promise<Entry[]> {
  const out: Entry[] = [];
  for (;;) {
    const { data, error } = await cloud!.from('auditoria').select('id,em,por_nome,papel,tipo,alvo,antes,depois').eq('empresa', company).gte('em', from).lte('em', to).order('em').order('id').range(out.length, out.length + 999);
    if (error) throw error;
    out.push(...(data as Entry[]));
    if (data.length < 1000) return out;
  }
}

export async function printSeal(s: SealRow) {
  const [rows, brand] = await Promise.all([auditRows(s.empresa, s.de, s.ate), fetchLogo(s.empresa).catch(() => null)]);
  await printAudit({ title: 'Auditoria com selo de verificação', intro: `${s.empresa_nome}. Período de ${dateOnly(s.de)} a ${dateOnly(s.ate)}. ${s.qtd} registros.`, rows, seal: s, brand });
}

type Check = SealRow & { integro: boolean };

/** Página aberta, sem login, para conferir um selo: endereço ?selo=CÓDIGO. */
export function VerifyScreen({ code }: { code: string }) {
  const [value, setValue] = useState(code);
  const [result, setResult] = useState<Check | null | undefined>(undefined);
  const [state, setState] = useState<'' | 'busy' | 'error'>('');
  async function check(c: string) {
    if (!c.trim()) return;
    setState('busy');
    const { data, error } = await cloud!.rpc('verificar_selo', { p_codigo: c });
    setState(error ? 'error' : '');
    if (!error) setResult(data as Check | null);
  }
  useEffect(() => { check(code); }, []);
  return (
    <div className="login">
      <form className="wide" onSubmit={(e: FormEvent) => { e.preventDefault(); check(value); }}>
        <div className="terms-head"><img src="./icon.svg" alt="" width="44" height="44" /><h1>Conferir selo</h1></div>
        <label>Código do selo<input value={value} onChange={(e) => setValue(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" autoCapitalize="characters" maxLength={19} /></label>
        <button className="primary" disabled={state === 'busy'}>{state === 'busy' ? 'Conferindo' : 'Conferir'}</button>
        {state === 'error' && <p className="warn" role="alert">Não consegui conferir. Verifique a internet e tente de novo.</p>}
        {state === '' && result === null && <p className="warn" role="alert">Este selo não existe. Confira o código no documento.</p>}
        {state === '' && result && (
          <div className={result.integro ? 'verdict good' : 'verdict bad'} role="status">
            <h2>{result.integro ? 'Selo verdadeiro' : 'Os registros mudaram'}</h2>
            <p>{result.integro ? 'Os registros no sistema são exatamente os que foram selados.' : 'O selo existe, mas os registros do sistema não são mais os mesmos. Fale com o suporte.'}</p>
            <dl>
              <div><dt>Empresa</dt><dd>{result.empresa_nome ?? (result as any).empresa}</dd></div>
              <div><dt>Período</dt><dd>{dateOnly(result.de)} a {dateOnly(result.ate)}</dd></div>
              <div><dt>Registros</dt><dd>{result.qtd}</dd></div>
              <div><dt>Emitido</dt><dd>{when(result.gerado_em)}, por {result.gerado_por}</dd></div>
              <div><dt>SHA-256</dt><dd className="hash">{result.hash}</dd></div>
              {result.nota && <div><dt>Observação</dt><dd>{result.nota}</dd></div>}
            </dl>
            <p>Compare a quantidade, o período e o SHA-256 com o documento impresso.</p>
          </div>
        )}
        <a href={SITE}>Ir para o Syncronag Maps</a>
      </form>
    </div>
  );
}
