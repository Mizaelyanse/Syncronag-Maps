import { cloud } from '../cloud';
import { MAIL, PHONE } from '../contact';
import { fetchLogo } from '../logo';
import { linkOf, modules } from '../Seal';
import { clean, png } from '../sealPdf';
import { br, num } from '../solo/store';
import { hours, money, span, sumCosts, teamOf, type Order } from './store';

export type Report = { company: string; companyName: string; /** O que foi filtrado, em palavras. */ filters: string[]; by: string; /** Só o administrador vê valores. */ costs: boolean; orders: Order[]; placeOf: (o: Order) => string };
const fuel = (o: Order) => o.diesel_gasto ?? o.abastecido ?? 0, litres = (n: number) => `${num(n, 1)} L`, cost = (o: Order) => (o.ordens_custos ? sumCosts([o]).total : null);
const gear = (o: Order) => (o.bracal ? 'Braçal' : [o.maquina_nome, o.implemento_nome].filter(Boolean).join(', '));
const dates = (o: Order) => (o.data_final && o.data_final !== o.data ? `${br(o.data)} a ${br(o.data_final)}` : br(o.data));
const HEAD = ['Data', 'OS', 'Talhão ou lugar', 'Serviço', 'Funcionário', 'Máquina e implemento', 'Horas', 'Horímetro', 'Diesel', 'Produtos', 'Observação'];
const row = (r: Report, o: Order) => [dates(o), o.numero, r.placeOf(o), o.tipo, teamOf(o).join(', '), gear(o), span(hours(o)), o.hor_inicial === null ? '' : `${num(o.hor_inicial, 1)} a ${num(o.hor_final!, 1)}`, fuel(o) ? litres(fuel(o)) : '', o.ordens_produtos.map((p) => `${p.nome}: ${num(p.quantidade)} ${p.unidade}`).join('; '), o.observacao];
export const reportFile = (r: Report, end: string) => `relatorio-os-${r.company}-${new Date().toLocaleDateString('sv')}.${end}`;

/** Pede a chave ao servidor, monta o PDF e grava a impressão digital do arquivo pronto. */
export async function sealedReport(r: Report): Promise<{ bytes: Uint8Array; code: string }> {
  const { data, error } = await cloud!.rpc('relatorio_emitir', { p_ids: r.orders.map((o) => o.id), p_filtros: r.filters.join('. '), p_custos: r.costs });
  if (error) throw new Error(error.message.includes('REL_MUDOU') ? 'Alguma ordem mudou agora há pouco. Feche esta janela e exporte de novo.' : error.message.includes('REL_LIMITE') ? 'Muitos relatórios foram emitidos hoje. Tente amanhã ou fale com o suporte.' : 'Não consegui gerar a chave do relatório. Verifique a internet e tente de novo.');
  const seal = data as Seal, bytes = await reportPdf(r, seal).catch(() => { throw new Error('Não consegui montar o PDF. Verifique a internet e tente de novo.'); });
  const { data: ok } = await cloud!.rpc('relatorio_selar', { p_codigo: seal.codigo, p_arquivo: await fingerprint(bytes) });
  // sem esta gravação a conferência não reconheceria o documento
  if (!ok) throw new Error('Não consegui registrar a chave do relatório. Verifique a internet e tente de novo.');
  return { bytes, code: seal.codigo };
}
export async function fingerprint(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export type Seal = { codigo: string; conteudo: string; gerado_em: string };

/** Folha A4 deitada: a empresa em destaque, e a autenticação da Syncronag, menor, no canto direito. */
export async function reportPdf(r: Report, seal: Seal): Promise<Uint8Array> {
  const [{ jsPDF }, { autoTable }, brand, mark] = await Promise.all([import('jspdf'), import('jspdf-autotable'), fetchLogo(r.company).catch(() => null), png('./marca-clara.svg', 300)]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = 297, M = 12;
  const say = (t: string, x: number, y: number, size: number, bold = false, color = 40, font = 'helvetica') => { doc.setFont(font, bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(clean(t), x, y); };
  doc.setProperties({ title: `Relatório de ordens de serviço ${seal.codigo}`, author: 'Syncronag', subject: r.companyName });
  // a empresa
  const logo = brand && (await png(brand, 480)), lw = logo ? Math.min(58, 32 * logo.ratio) : 0, lh = logo ? lw / logo.ratio : 0, tx = logo ? M + lw + 7 : M;
  if (logo) doc.addImage(logo.data, 'PNG', M, 10 + (32 - lh) / 2, lw, lh);
  const BOX = 101, bx = W - M - BOX, room = bx - tx - 6;
  let size = 24;
  doc.setFont('helvetica', 'bold');
  while (size > 13 && doc.setFontSize(size).getTextWidth(clean(r.companyName)) > room) size--;
  const name = (doc.setFontSize(size).splitTextToSize(clean(r.companyName), room) as string[]).slice(0, 2), ny = name.length > 1 ? 18 : 22;
  name.forEach((t, i) => say(t, tx, ny + i * size * 0.42, size, true, 25));
  say('Relatório de ordens de serviço', tx, ny + (name.length - 1) * size * 0.42 + 8, 13, false, 70);
  say(`Emitido em ${new Date(seal.gerado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}, por ${r.by}`, tx, ny + (name.length - 1) * size * 0.42 + 14, 9, false, 110);
  // a autenticação, menor, no canto
  doc.setDrawColor(205, 196, 184); doc.setFillColor(251, 249, 245); doc.roundedRect(bx, 10, BOX, 32, 2, 2, 'FD');
  const code = modules(linkOf(seal.codigo)), q = 24 / code.length, qx = bx + BOX - 27.5, qy = 12.2;
  doc.setFillColor(255, 255, 255); doc.rect(qx - 1, qy - 1, 26, 26, 'F'); doc.setFillColor(0, 0, 0);
  code.forEach((line, y) => line.forEach((on, x) => { if (on) doc.rect(qx + x * q, qy + y * q, q + 0.02, q + 0.02, 'F'); }));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(95); doc.text('Aponte a câmera', qx + 12, 40, { align: 'center' });
  if (mark) doc.addImage(mark.data, 'PNG', bx + 3, 12, 9, 9);
  say('Syncronag', bx + 14, 15.8, 10.5, true); say('Responsável pela emissão deste relatório', bx + 14, 19.8, 7, false, 95);
  say('Chave de autenticidade', bx + 3, 25.6, 7, false, 95); say(seal.codigo, bx + 3, 30.4, 11.5, true, 20, 'courier');
  say(`E-mail: ${MAIL}`, bx + 3, 35.4, 7.5, false, 60); say(`WhatsApp: ${PHONE}`, bx + 3, 39.2, 7.5, false, 60);
  const lines = doc.setFont('helvetica', 'normal').setFontSize(9.5).splitTextToSize(clean(r.filters.join('.  ')), W - 2 * M) as string[];
  doc.setTextColor(80); doc.text(lines, M, 49);
  // os totais, em caixas
  const sum = sumCosts(r.orders), total = r.orders.reduce((n, o) => n + hours(o), 0), diesel = r.orders.reduce((n, o) => n + fuel(o), 0), top = 48 + lines.length * 4.4;
  const boxes: [string, string][] = [['Ordens', String(r.orders.length)], ['Horas de serviço', span(total)], ['Diesel gasto', litres(diesel)], ...(r.costs ? [['Mão de obra', money(sum.mao)], ['Custo do diesel', money(sum.diesel)], ['Produtos', money(sum.produtos)], ['Custo total', money(sum.total)]] as [string, string][] : [])];
  const w = (W - 2 * M - (boxes.length - 1) * 3) / boxes.length;
  boxes.forEach(([name, v], i) => { const x = M + i * (w + 3), last = r.costs && i === boxes.length - 1; doc.setDrawColor(last ? 240 : 215, last ? 138 : 208, last ? 26 : 198); doc.setFillColor(last ? 254 : 249, last ? 243 : 247, last ? 229 : 243); doc.roundedRect(x, top, w, 15, 1.6, 1.6, 'FD'); say(name, x + 3, top + 5.2, 8.5, false, 95); say(v, x + 3, top + 11.6, 12.5, true); });
  const styles = { font: 'helvetica', fontSize: 8, cellPadding: 1.5, overflow: 'linebreak', lineColor: 215, textColor: 40 } as const, head = { fillColor: [240, 138, 26], textColor: [31, 18, 6] } as { fillColor: [number, number, number]; textColor: [number, number, number] };
  autoTable(doc, {
    startY: top + 20, margin: { left: M, right: M, bottom: 14 }, theme: 'grid', styles, headStyles: head, alternateRowStyles: { fillColor: [249, 247, 243] }, rowPageBreak: 'avoid',
    columnStyles: { 0: { cellWidth: 19 }, 1: { cellWidth: 14 }, 2: { cellWidth: 21 }, 3: { cellWidth: 25 }, 4: { cellWidth: 29 }, 5: { cellWidth: 31 }, 6: { cellWidth: 16 }, 7: { cellWidth: 20 }, 8: { cellWidth: 15 }, 9: { cellWidth: r.costs ? 32 : 40 }, ...(r.costs && { 11: { cellWidth: 22, halign: 'right' as const } }) },
    head: [[...HEAD, ...(r.costs ? ['Custo'] : [])].map(clean)], body: r.orders.map((o) => [...row(r, o), ...(r.costs ? [cost(o) === null ? '' : money(cost(o)!)] : [])].map(clean)),
  });
  // resumo por lugar
  const places = [...new Set(r.orders.map(r.placeOf))].map((name) => ({ name, of: r.orders.filter((o) => r.placeOf(o) === name) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  if (places.length > 1) {
    let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    if (y > 178) { doc.addPage(); y = 18; }
    say('Resumo por talhão ou lugar', M, y, 12, true);
    autoTable(doc, { startY: y + 3, margin: { left: M, right: M, bottom: 14 }, theme: 'grid', tableWidth: r.costs ? 170 : 125, styles, headStyles: head, head: [['Talhão ou lugar', 'Ordens', 'Horas', 'Diesel', ...(r.costs ? ['Custo'] : [])].map(clean)],
      body: places.map((p) => [p.name, String(p.of.length), span(p.of.reduce((n, o) => n + hours(o), 0)), litres(p.of.reduce((n, o) => n + fuel(o), 0)), ...(r.costs ? [money(sumCosts(p.of).total)] : [])].map(clean)) });
  }
  // como conferir, no fim do documento
  let end = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (end > 172) { doc.addPage(); end = 16; }
  doc.setDrawColor(205, 196, 184); doc.setFillColor(251, 249, 245); doc.roundedRect(M, end, W - 2 * M, 23.5, 2, 2, 'FD');
  say('Como conferir se este relatório é verdadeiro', M + 4, end + 5.6, 9.5, true);
  say(`Aponte a câmera para o código do início, ou abra ${linkOf(seal.codigo)}. A página mostra os totais originais e diz se o arquivo foi alterado.`, M + 4, end + 10.4, 8, false, 70);
  say(`Se preferir, envie a chave para ${MAIL} ou para o WhatsApp ${PHONE}, e nós conferimos para você.`, M + 4, end + 15, 8, false, 70);
  say(`Impressão digital do conteúdo (SHA-256): ${seal.conteudo}`, M + 4, end + 19.6, 7.5, false, 110);
  const pages = doc.getNumberOfPages();
  for (let n = 1; n <= pages; n++) { doc.setPage(n); if (mark) doc.addImage(mark.data, 'PNG', M, 199.6, 4.6, 4.6); say(`Syncronag. Chave ${seal.codigo}. ${MAIL}, WhatsApp ${PHONE}`, M + 6.5, 203, 8, false, 110); say(`Página ${n} de ${pages}`, W - M - 22, 203, 8, false, 110); }
  return new Uint8Array(doc.output('arraybuffer'));
}

/** A mesma lista para abrir no Excel. */
export function reportCsv(r: Report): string {
  const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`, n = (v: number) => String(+v.toFixed(2)).replace('.', ',');
  const lines = [['Data de início', 'Data final', ...HEAD.slice(1, 6), 'Horas', 'Horímetro inicial', 'Horímetro final', 'Diesel (L)', 'Produtos', 'Observação', ...(r.costs ? ['Mão de obra (R$)', 'Diesel (R$)', 'Produtos (R$)', 'Total (R$)'] : [])],
    ...r.orders.map((o) => { const x = row(r, o), c = o.ordens_custos; return [br(o.data), br(o.data_final ?? o.data), ...x.slice(1, 6), n(hours(o)), o.hor_inicial === null ? '' : n(o.hor_inicial), o.hor_inicial === null ? '' : n(o.hor_final!), fuel(o) ? n(fuel(o)) : '', x[9], x[10], ...(r.costs ? [c?.mao_obra, c?.diesel, c?.produtos, c && sumCosts([o]).total].map((v) => (v == null ? '' : n(Number(v)))) : [])]; })];
  return '\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n');
}
