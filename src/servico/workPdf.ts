import { isMobile } from '../native';
import { fetchLogo } from '../logo';
import { cloud } from '../cloud';
import { linkOf, modules } from '../Seal';
import { PAPER_BRAND, paperName } from '../paperBrand';
import { clean, png } from '../sealPdf';
import { clock } from '../ocorrencia/store';
import { fingerprint, type Seal } from '../os/reportPdf';
import { hourText, type WorkReport } from './workReport';
import type { OrderPart } from '../os/orderRows';

export type PaperInfo = { company: string; companyName: string; by: string; title: string; state: string; facts: [string, string][]; extra: string[]; /** A ordem inteira, em uma folha só dela, antes das outras. */ parts?: OrderPart[]; /** Os valores saem: só para quem os vê, e nunca na folha do mapa sozinha. */ costs?: boolean; /** Desenhos prontos, em SVG. Vazio: ordem sem pintura. */ map: string | null; /** O caminho vai por cima da pintura, e as horas embaixo. */ trail: boolean; /** A planta do talhão, em SVG: folha deitada, no fim. */ planta?: string | null; report?: WorkReport; days: boolean; /** Ordem finalizada: o documento sai com chave de autenticidade. */ order?: string };
const image = (svg: string) => png(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, 1100);
const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`);

/** Uma ou duas folhas A4 em pé. */
export async function workPdf(p: PaperInfo): Promise<Uint8Array> {
  // sem a chave o documento sai do mesmo jeito, só que sem o código de conferência
  const seal = p.order ? ((await cloud!.rpc('relatorio_emitir', { p_ids: [p.order], p_filtros: `${p.map || p.planta ? 'Relatório do serviço' : 'Ordem de serviço'}, ${p.title}`, p_custos: !!p.costs })).data as Seal | null) : null;
  const [{ jsPDF }, { autoTable }, brand, mark, map, planta] = await Promise.all([import('jspdf'), import('jspdf-autotable'), fetchLogo(p.company).catch(() => null), PAPER_BRAND ? png('./marca-clara.svg', 240) : null, p.map ? image(p.map) : null, p.planta ? png(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.planta)}`, isMobile ? 1754 : 2480) : null]);
  if ((p.map && !map) || (p.planta && !planta)) throw new Error('Não consegui montar o mapa. Tente de novo.');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true }), W = 210, M = 12, sheets = +!!p.parts?.length + +!!p.map + +!!p.planta, logo = brand && (await png(brand, 300));
  const say = (t: string, x: number, y: number, size: number, bold = false, color = 40) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(clean(t), x, y); };
  doc.setProperties({ title: `Relatório do serviço, ${clean(p.title)}`, author: PAPER_BRAND ? 'Syncronag' : clean(p.companyName), creator: PAPER_BRAND ? 'Syncronag' : clean(p.companyName), subject: clean(p.companyName) });
  const head = (title: string, n: number) => {
    const w = logo ? Math.min(24, 20 * logo.ratio) : 0, x = logo ? M + w + 5 : M;
    if (logo) doc.addImage(logo.data, 'PNG', M, 10, w, w / logo.ratio);
    say(p.companyName, x, 17, 15, true, 25); say(title, x, 24, 12, true, 60);
    say(`${p.title}, folha ${n} de ${sheets}`, x, 29.5, 9, false, 100);
    if (seal && PAPER_BRAND) { const code = modules(linkOf(seal.codigo)), q = 19 / code.length; doc.setFillColor(0, 0, 0); code.forEach((l, y) => l.forEach((on, k) => { if (on) doc.rect(W - M - 19 + k * q, 9 + y * q, q + 0.02, q + 0.02, 'F'); })); doc.setFont('courier', 'bold'); doc.setFontSize(7); doc.setTextColor(40); doc.text(seal.codigo, W - M - 9.5, 31, { align: 'center' }); }
    doc.setDrawColor(200); doc.line(M, 34, W - M, 34);
  };
  /** O desenho inteiro dentro da caixa. */
  const draw = (img: { data: string; ratio: number }, top: number, maxH: number) => { const w = Math.min(W - 2 * M, maxH * img.ratio), h = w / img.ratio; doc.addImage(img.data, 'PNG', (W - w) / 2, top, w, h); return top + h; };
  const styles = { font: 'helvetica', fontSize: 9, cellPadding: 1.7, lineColor: 215, textColor: 40 } as const, headStyles = { fillColor: [240, 138, 26] as [number, number, number], textColor: [31, 18, 6] as [number, number, number] };
  const last = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  let y = 38, sheet = 0;
  if (p.parts?.length) {
    head('Ordem de serviço', ++sheet);
    for (const part of p.parts) {
      autoTable(doc, { startY: y, margin: { left: M, right: M, top: 16, bottom: 18 }, theme: 'grid', styles, headStyles, rowPageBreak: 'avoid', head: [[{ content: clean(part.title), colSpan: 2 }]], body: part.rows.map(([k, v]) => [clean(k), v.split('\n').map(clean).join('\n')]), columnStyles: { 0: { cellWidth: 46, textColor: 110 }, 1: { fontStyle: 'bold' } } });
      y = last() + 4;
    }
    y += 4; if (y > 275) { doc.addPage(); y = 20; }
    say(p.state, M, y, 11, true, 60);
  }
  if (map) {
  if (sheet) doc.addPage();
  head(p.trail ? 'Mapa pintado e trajeto do trator' : 'Mapa pintado', ++sheet);
  y = draw(map, 38, p.trail ? 104 : 135) + 5;
  autoTable(doc, { startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', styles, body: p.facts.reduce<string[][]>((l, [k, v], i) => { if (i % 2) l[l.length - 1].push(clean(k), clean(v)); else l.push([clean(k), clean(v)]); return l; }, []), columnStyles: { 0: { cellWidth: 32, textColor: 110 }, 1: { cellWidth: 61, fontStyle: 'bold' }, 2: { cellWidth: 32, textColor: 110 }, 3: { fontStyle: 'bold' } } });
  y = last() + 7;
  if (p.extra.length) { autoTable(doc, { startY: y - 2, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', styles, headStyles, head: [['Ocorrências, tempo parado e mudanças'].map(clean)], body: p.extra.map((x) => [clean(x)]) }); y = last() + 7; }
  if (y > 275) { doc.addPage(); y = 20; }
  say(p.state, M, y, 11, true, 60); y += 7;
  if (p.trail && p.report) {
    const r = p.report;
    if (y > 250) { doc.addPage(); y = 20; }
    if (r.trips.length) {
      autoTable(doc, { startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', styles, headStyles, head: [['', 'Trecho', 'Distância', 'Pontos', 'Precisão'].map(clean)], columnStyles: { 0: { cellWidth: 9 } },
        body: [...r.trips.map((t) => ['', hourText(t.a, t.b, p.days), km(t.m), String(t.points), `${Math.round(t.acc / t.points)} m`]), ...(r.plainM ? [['', 'Sem hora guardada', km(r.plainM), '', '']] : []), ['', 'Soma', km(r.m), String(r.points), `${Math.round(r.acc)} m`]].map((l) => l.map(clean)),
        didDrawCell: (c) => { const t = r.trips[c.row.index]; if (c.section === 'body' && c.column.index === 0 && t) { doc.setFillColor(t.color); doc.rect(c.cell.x + 2, c.cell.y + c.cell.height / 2 - 0.8, 5, 1.6, 'F'); } } });
      y = last() + 6;
      if (r.holes.length) autoTable(doc, { pageBreak: r.holes.length < 20 ? 'avoid' : 'auto', startY: y, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', styles, headStyles, head: [['Sem andar', 'Quando', 'Tempo', 'Motivo'].map(clean)], body: r.holes.map((x) => [x.kind === 'falha' ? 'Sem gravar' : 'Parado', hourText(x.a, x.b, p.days), clock(Math.max(1, Math.round((x.b - x.a) / 60))), x.why].map(clean)) });
    } else say('Serviço de antes de o sistema guardar a hora. Aparece só o caminho.', M, y, 9.5, false, 80);
  }
  }
  /** A planta já vem com moldura, legenda e escala: ocupa a folha inteira, deitada. */
  let wide = 0;
  if (planta) { if (sheet) doc.addPage('a4', 'landscape'); else { doc.addPage('a4', 'landscape'); doc.deletePage(1); } doc.addImage(planta.data, 'PNG', 0, 0, 297, 210, undefined, 'FAST'); wide = doc.getNumberOfPages(); }
  const pages = doc.getNumberOfPages(), at = new Date(seal?.gerado_em ?? Date.now()).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  for (let n = 1; n <= pages; n++) { if (n === wide) continue; doc.setPage(n); if (mark) doc.addImage(mark.data, 'PNG', M, 285.6, 4.6, 4.6); say(`Emitido em ${at} por ${p.by}${paperName()}${seal ? `. Chave ${seal.codigo}` : ''}`, mark ? M + 6.5 : M, 289, 8, false, 110); say(`Página ${n} de ${pages}`, W - M - 20, 289, 8, false, 110); }
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  if (seal) { const { data: ok } = await cloud!.rpc('relatorio_selar', { p_codigo: seal.codigo, p_arquivo: await fingerprint(bytes) }); if (!ok) throw new Error('Não consegui registrar a chave do relatório. Verifique a internet e tente de novo.'); }
  return bytes;
}
/** Folha para a pessoa assinar antes de a foto aparecer na TV. */
export async function consentPdf(company: string, person: string): Promise<Uint8Array> {
  const { jsPDF } = await import('jspdf'), doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const say = (t: string, y: number, size = 12, bold = false) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); const l = doc.splitTextToSize(clean(t), 170) as string[]; doc.text(l, 20, y); return y + l.length * size * 0.45 + 5; };
  let y = say('Autorização de uso de foto na TV da fazenda', 30, 17, true) + 6;
  y = say(`Eu, ${person}, autorizo ${company} a mostrar a minha foto na TV da fazenda${paperName(', no ')}, enquanto eu estiver fazendo um serviço.`, y);
  y = say('A foto aparece só na tela da TV, ao lado do serviço que está em andamento. Meu nome, meu salário e o custo do serviço não aparecem. A foto não será usada para outra finalidade.', y);
  y = say('Eu autorizo por vontade própria e posso cancelar quando quiser, sem prejuízo: basta avisar o Escritório, que retira a foto na hora.', y) + 16;
  y = say('Local e data: ______________________________________________', y) + 14;
  say('Assinatura: ________________________________________________', y);
  return new Uint8Array(doc.output('arraybuffer'));
}
