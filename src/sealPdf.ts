import { action, detail, when } from './auditLog';
import { fetchLogo } from './logo';
import { auditRows, linkOf, modules, type SealRow } from './Seal';
import { ROLE } from './session';

/** As letras do PDF não têm seta nem emoji. */
export const clean = (s: string) => s.replace(/→/g, 'para').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/[^\n\x20-\x7e\xa0-\xff]/g, '');
const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
export const sealFile = (s: SealRow) => `auditoria-${s.empresa}-${s.codigo}.pdf`;

/** Desenha uma imagem qualquer em PNG, com o fundo branco do papel. */
export async function png(src: string, h: number): Promise<{ data: string; ratio: number } | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const ratio = (img.naturalWidth || 1) / (img.naturalHeight || 1), c = document.createElement('canvas');
    c.height = h;
    c.width = Math.round(h * ratio);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/png'), ratio };
  } catch { return null; }
}

/** O documento da auditoria com selo, pronto para baixar, enviar ou mostrar no aplicativo. */
export async function sealPdf(s: SealRow): Promise<Uint8Array> {
  const [{ jsPDF }, { autoTable }, rows, brand, mark] = await Promise.all([import('jspdf'), import('jspdf-autotable'), auditRows(s.empresa, s.de, s.ate), fetchLogo(s.empresa).catch(() => null), png('./marca-clara.svg', 240)]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = 297, M = 14;
  const say = (t: string, x: number, y: number, size: number, bold = false, color = 40) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(clean(t), x, y); };
  doc.setProperties({ title: `Auditoria com selo ${s.codigo}`, author: 'Syncronag Maps' });
  if (mark) doc.addImage(mark.data, 'PNG', M, 11, 13, 13);
  say('Auditoria com selo de verificação', M + 17, 17, 16, true);
  say(`${s.empresa_nome}. Período de ${day(s.de)} a ${day(s.ate)}. ${s.qtd === 1 ? '1 registro' : `${s.qtd} registros`}.`, M + 17, 23, 10, false, 90);
  const logo = brand && await png(brand, 240);
  if (logo) { const h = Math.min(14, 46 / logo.ratio); doc.addImage(logo.data, 'PNG', W - M - h * logo.ratio, 10, h * logo.ratio, h); }

  doc.setDrawColor(200); doc.setFillColor(247, 244, 239); doc.roundedRect(M, 29, W - 2 * M, 32, 2, 2, 'FD');
  const code = modules(linkOf(s.codigo)), size = 26 / code.length;
  doc.setFillColor(255, 255, 255); doc.rect(M + 2, 31, 28, 28, 'F'); doc.setFillColor(0, 0, 0);
  code.forEach((line, y) => line.forEach((on, x) => { if (on) doc.rect(M + 3 + x * size, 32 + y * size, size + 0.02, size + 0.02, 'F'); }));
  say(`Selo ${s.codigo}`, M + 35, 37, 13, true);
  say(`Emitido por ${s.gerado_por}, Syncronag Maps, em ${when(s.gerado_em)}.`, M + 35, 43, 9);
  say(`Para conferir, aponte a câmera para o código ou abra ${linkOf(s.codigo)}`, M + 35, 48, 9);
  say(`SHA-256 ${s.hash}`, M + 35, 53, 7.5, false, 110);
  if (s.nota) say(s.nota, M + 35, 57.5, 7.5, false, 110);

  autoTable(doc, {
    startY: 66, margin: { left: M, right: M, bottom: 14 }, theme: 'grid', styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, overflow: 'linebreak', lineColor: 215, textColor: 40 }, headStyles: { fillColor: [58, 50, 44], textColor: 255 },
    columnStyles: { 0: { cellWidth: 29 }, 1: { cellWidth: 38 }, 2: { cellWidth: 26 }, 3: { cellWidth: 82 } }, rowPageBreak: 'avoid',
    head: [['Data', 'Usuário', 'Função', 'Ação', 'Detalhes']], body: rows.map((e) => [when(e.em), e.por_nome, ROLE[e.papel] ?? e.papel, action(e), detail(e)].map(clean)),
  });
  const pages = doc.getNumberOfPages();
  for (let n = 1; n <= pages; n++) { doc.setPage(n); say(`Selo ${s.codigo}`, M, 203, 8, false, 120); say(`Página ${n} de ${pages}`, W - M - 22, 203, 8, false, 120); }
  return new Uint8Array(doc.output('arraybuffer'));
}

export function save(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
