import { PAPER_BRAND } from '../paperBrand';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, useAction } from '../Access';
import { isApp, SITE } from '../native';
import { clean, save } from '../sealPdf';
import { PdfView } from '../solo/PdfView';
import { kindName, type Animal } from './heads';
import { perPage, SIZES, tagLink, tagModules, type Size } from './tag';

type Tag = Pick<Animal, 'id' | 'numero' | 'nome' | 'especie' | 'sexo' | 'nascimento'>;
/** Bezerro cresce, a placa fica: nela vai o nome da espécie adulta. */
const under = (a: Tag, company: string) => [a.nome || kindName({ ...a, nascimento: null }), company];
const file = (a: Tag) => `qr-${a.numero}`.replace(/[^\w-]+/g, '-').toLowerCase();

/** Só o código, em tela. */
export function TagCode({ id }: { id: string }) {
  const m = useMemo(() => tagModules(tagLink(SITE, id)), [id]);
  return <svg viewBox={`0 0 ${m.length} ${m.length}`} shapeRendering="crispEdges" aria-hidden="true"><path fill="#000" d={m.flatMap((r, y) => r.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')} /></svg>;
}

/** A placa inteira em um desenho de 1.000 por 1.400 pontos: fura em cima, número grande, código e nome. */
function draw(c: HTMLCanvasElement, a: Tag, company: string) {
  const g = c.getContext('2d')!, fit = (t: string, size: number, weight = 700) => { do g.font = `${weight} ${size}px Arial, sans-serif`; while (g.measureText(t).width > 900 && (size -= 4) > 24); };
  c.width = 1000; c.height = 1400;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 1000, 1400); g.strokeStyle = '#000'; g.lineWidth = 6; g.strokeRect(3, 3, 994, 1394);
  g.lineWidth = 3; g.beginPath(); g.arc(500, 75, 32, 0, 7); g.stroke();
  g.fillStyle = '#000'; g.textAlign = 'center'; fit(a.numero, 250, 800); g.textBaseline = 'middle'; g.fillText(a.numero, 500, 250);
  const m = tagModules(tagLink(SITE, a.id)), s = Math.floor(800 / m.length), at = Math.round((1000 - s * m.length) / 2);
  m.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect(at + x * s, 395 + y * s, s, s); }));
  const [name, farm] = under(a, company); fit(name, 74); g.fillText(name, 500, 1262); fit(farm, 44, 400); g.fillText(farm, 500, 1336);
}

/** As placas em folha A4, com linha de corte. */
async function sheet(list: Tag[], company: string, s: Size): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf'), doc = new jsPDF({ unit: 'mm', format: 'a4' }), { cols, rows, n } = perPage(s), k = s.w / 100, left = (210 - cols * (s.w + 4) + 4) / 2, top = (297 - rows * (s.h + 4) + 4) / 2;
  doc.setProperties({ title: 'QR Code dos animais', ...(PAPER_BRAND && { author: 'Syncronag Maps' }) });
  list.forEach((a, i) => {
    if (i && i % n === 0) doc.addPage();
    const x = left + (i % cols) * (s.w + 4), y = top + Math.floor((i % n) / cols) * (s.h + 4), mid = x + s.w / 2;
    const say = (t: string, at: number, mm: number, bold: boolean) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); let size = mm * k * 2.835; doc.setFontSize(size); while (doc.getTextWidth(t) > s.w * 0.9 && size > 5) doc.setFontSize(size -= 0.5); doc.text(t, mid, y + at * k, { align: 'center', baseline: 'middle' }); };
    doc.setDrawColor(0); doc.setLineWidth(0.25); doc.rect(x, y, s.w, s.h); doc.circle(mid, y + 7.5 * k, 3.2 * k);
    doc.setTextColor(0); doc.setFillColor(0, 0, 0); say(clean(a.numero), 25, 25, true);
    const m = tagModules(tagLink(SITE, a.id)), q = (80 * k) / m.length;
    // junta os quadrados vizinhos: o arquivo fica menor e sem frestas
    m.forEach((row, r) => { for (let c = 0; c < row.length; c++) if (row[c]) { let e = c; while (row[e + 1]) e++; doc.rect(x + 10 * k + c * q, y + 39.5 * k + r * q, (e - c + 1) * q, q + 0.02, 'F'); c = e; } });
    const [name, farm] = under(a, company); say(clean(name), 126.2, 7.4, true); say(clean(farm), 133.6, 4.4, false);
  });
  return new Uint8Array(doc.output('arraybuffer'));
}

/** QR Code de um animal ou de vários, para baixar e imprimir. */
export function TagDialog({ list, company, fresh, onClose }: { list: Tag[]; company: string; /** Acabou de ser cadastrado. */ fresh?: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [size, setSize] = useState<Size>(SIZES[1]), [view, setView] = useState<Uint8Array | null>(null), { busy, error, act } = useAction(async () => {}), one = list.length === 1 ? list[0] : null, page = perPage(size), pages = Math.ceil(list.length / page.n);
  useEffect(() => { if (canvas.current && list[0]) draw(canvas.current, list[0], company); }, [list, company]);
  const image = () => act(async () => { const blob = await new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, 'image/png')); if (!blob) throw new Error('Não consegui gerar a imagem. Tente o PDF.'); const url = URL.createObjectURL(blob); Object.assign(document.createElement('a'), { href: url, download: `${file(one!)}.png` }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000); });
  const pdf = () => act(async () => { const bytes = await sheet(list, company, size); if (isApp) setView(bytes); else save(bytes, `${one ? file(one) : `qr-${list.length}-animais`}.pdf`); });
  return (
    <Modal title={fresh ? `${one!.numero} cadastrado` : one ? `QR Code: ${one.numero}` : `QR Code de ${list.length} animais`} onClose={onClose}>
      <div className="tag-box"><canvas ref={canvas} role="img" aria-label={`Placa com o QR Code do animal ${list[0]?.numero}`} />
        <div><p>{one ? 'Imprima e coloque na placa ou no brinco. Quem apontar a câmera do celular abre a ficha dele.' : 'Uma placa para cada animal, como esta, em folhas A4 para cortar.'} Só vê os dados quem tem acesso ao sistema.</p>
          <span className="os-label">Tamanho no papel</span><div className="herd-pick" role="group" aria-label="Tamanho">{SIZES.map((s) => <button type="button" key={s.id} aria-pressed={size.id === s.id} onClick={() => setSize(s)}>{s.name}<small>{s.w / 10} x {String(s.h / 10).replace('.', ',')} cm</small></button>)}</div>
          {!one && <p>{pages} {pages === 1 ? 'folha' : 'folhas'} A4, {page.n} por folha.</p>}</div></div>
      {error && <p className="warn" role="alert">{error}</p>}
      {isApp && <p>Para baixar e imprimir, abra o Syncronag Maps no navegador ou no computador. Aqui no aplicativo dá para ver a folha.</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={pdf}>{isApp ? 'Ver a folha' : busy ? 'Gerando' : 'Baixar PDF para imprimir'}</button>{one && !isApp && <button disabled={busy} onClick={image}>Baixar imagem</button>}<button onClick={onClose}>Fechar</button></div>
      {view && <PdfView bytes={view} name="QR Code dos animais" onClose={() => setView(null)} />}
    </Modal>
  );
}
