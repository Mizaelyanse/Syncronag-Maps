import { fetchLogo } from '../logo';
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

/** O relatório das ordens filtradas, com o nosso logo e o da empresa. */
export async function reportPdf(r: Report): Promise<Uint8Array> {
  const [{ jsPDF }, { autoTable }, brand, mark] = await Promise.all([import('jspdf'), import('jspdf-autotable'), fetchLogo(r.company).catch(() => null), png('./marca-clara.svg', 300)]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = 297, M = 12;
  const say = (t: string, x: number, y: number, size: number, bold = false, color = 40) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(clean(t), x, y); };
  doc.setProperties({ title: 'Relatório de ordens de serviço', author: 'Syncronag Maps' });
  if (mark) doc.addImage(mark.data, 'PNG', M, 9, 16, 16);
  say('Relatório de ordens de serviço', M + 20, 15.5, 17, true);
  say(r.companyName, M + 20, 22, 11, false, 80);
  const logo = brand && (await png(brand, 240));
  if (logo) { const h = Math.min(16, 50 / logo.ratio); doc.addImage(logo.data, 'PNG', W - M - h * logo.ratio, 9, h * logo.ratio, h); }
  const lines = doc.setFont('helvetica', 'normal').setFontSize(9.5).splitTextToSize(clean(r.filters.join('.  ')), W - 2 * M) as string[];
  doc.setTextColor(80); doc.text(lines, M, 32);
  // os totais, em caixas
  const sum = sumCosts(r.orders), total = r.orders.reduce((n, o) => n + hours(o), 0), diesel = r.orders.reduce((n, o) => n + fuel(o), 0), top = 32 + lines.length * 4.4;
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
  const pages = doc.getNumberOfPages();
  for (let n = 1; n <= pages; n++) { doc.setPage(n); say(`Syncronag Maps. Emitido por ${r.by} em ${new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`, M, 203, 8, false, 120); say(`Página ${n} de ${pages}`, W - M - 22, 203, 8, false, 120); }
  return new Uint8Array(doc.output('arraybuffer'));
}

/** A mesma lista para abrir no Excel. */
export function reportCsv(r: Report): string {
  const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`, n = (v: number) => String(+v.toFixed(2)).replace('.', ',');
  const lines = [['Data de início', 'Data final', ...HEAD.slice(1, 6), 'Horas', 'Horímetro inicial', 'Horímetro final', 'Diesel (L)', 'Produtos', 'Observação', ...(r.costs ? ['Mão de obra (R$)', 'Diesel (R$)', 'Produtos (R$)', 'Total (R$)'] : [])],
    ...r.orders.map((o) => { const x = row(r, o), c = o.ordens_custos; return [br(o.data), br(o.data_final ?? o.data), ...x.slice(1, 6), n(hours(o)), o.hor_inicial === null ? '' : n(o.hor_inicial), o.hor_inicial === null ? '' : n(o.hor_final!), fuel(o) ? n(fuel(o)) : '', x[9], x[10], ...(r.costs ? [c?.mao_obra, c?.diesel, c?.produtos, c && sumCosts([o]).total].map((v) => (v == null ? '' : n(Number(v)))) : [])]; })];
  return '\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n');
}
