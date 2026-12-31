import { truth } from './blame';
import { useState } from 'react';
import { Modal, values } from './Access';
import { formatHa, hectares } from './geo';
import type { Snapshot } from './MapView';
import { CREDIT } from './satellite';
import { el, printSheet } from './Seal';
import { PAPER_BRAND, paperName } from './paperBrand';
import type { CropTotal } from './Summary';
import type { Crop, Field, Planting } from './types';

/** Medidas da área útil, em mm, e tamanho do desenho em pontos de tela: maior no A3, para a foto não borrar. */
const PAPER = { A4: { w: 281, h: 194, side: 58, px: 1600 }, A3: { w: 404, h: 281, side: 74, px: 2200 } };
const round = (m: number) => { const p = 10 ** Math.floor(Math.log10(m)); return [5, 2, 1].map((k) => k * p).find((v) => v <= m)!; };
const distance = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('pt-BR')} km` : `${m} m`);

export function PrintMapDialog(p: {
  title: string; season: string; legend: CropTotal[]; fields: Field[]; logo: string | null;
  plantingOf: (f: Field) => Planting; cropOf: (f: Field) => Crop | undefined;
  snapshot: (w: number, h: number) => Promise<Snapshot>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function print(title: string, size: keyof typeof PAPER, list: boolean) {
    setBusy(true);
    setError('');
    try {
      const k = PAPER[size], width = k.w - k.side - 5, h = Math.round((k.px * k.h) / width);
      const shot = await p.snapshot(k.px, h);
      const crops = p.legend.filter((c) => c.n), total = crops.reduce((s, c) => s + c.ha, 0);
      const meters = round(shot.metersPerPixel * k.px * 0.22);
      const north = el('div', { class: 'north' }, 'N');
      const scale = el('div', { class: 'scale' }, distance(meters));
      scale.style.width = `${(meters / shot.metersPerPixel / k.px) * 100}%`;
      const map = el('div', { class: 'pm-map' }, el('img', { src: shot.url, alt: '' }), north, scale);
      map.style.width = `${width}mm`;
      map.style.height = `${k.h}mm`;
      const swatch = (color: string) => { const i = el('i'); i.style.background = color; return i; };
      const side = el('div', { class: 'pm-side' },
        ...(p.logo ? [el('img', { src: p.logo, alt: '', class: 'pm-logo' })] : []),
        el('h1', {}, title), el('p', {}, p.season),
        el('ul', {}, ...crops.map((c) => el('li', {}, swatch(c.color), el('span', {}, c.name), el('b', {}, formatHa(c.ha))))),
        el('p', {}, el('b', {}, formatHa(total)), ` em ${p.fields.length} ${p.fields.length === 1 ? 'talhão' : 'talhões'}`),
        el('p', { class: 'pm-foot' }, ...(PAPER_BRAND ? [el('img', { src: './marca-clara.svg', alt: '', class: 'pm-mark' })] : []), `Emitido em ${new Date().toLocaleDateString('pt-BR')}${paperName(' no ')}. ${CREDIT}.`));
      side.style.width = `${k.side}mm`;
      const sheet = el('div', { class: 'print-sheet print-map' }, el('div', { class: 'pm-page' }, map, side));
      if (list) {
        const row = (tag: string, cells: string[]) => el('tr', {}, ...cells.map((c) => el(tag, {}, c)));
        sheet.append(el('div', { class: 'pm-list' }, el('h1', {}, `Talhões de ${title}`), el('p', {}, p.season),
          el('table', {}, el('thead', {}, row('th', ['Talhão', 'Nome', 'Cultura', 'Variedade', 'Área'])),
            el('tbody', {}, ...p.fields.map((f) => row('td', [f.number, f.name, p.cropOf(f)?.name ?? 'Sem cultura', p.plantingOf(f).variety ?? '', formatHa(hectares(f.geometry))]))))));
      }
      await printSheet(sheet, `size: ${size} landscape; margin: 8mm`);
      p.onClose();
    } catch {
      setError(truth('Não consegui montar o mapa. Verifique a internet e tente de novo.'));
      setBusy(false);
    }
  }
  return (
    <Modal loose title="Imprimir mapa" onClose={busy ? undefined : p.onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); print(v.titulo.trim() || p.title, v.papel as keyof typeof PAPER, !!v.lista); }}>
        <p>Monta a folha com legenda, áreas, escala e norte. Na janela de impressão, dá para salvar em PDF.</p>
        <label>Título<input name="titulo" defaultValue={p.title} maxLength={60} /></label>
        <label>Papel<select name="papel" defaultValue="A4"><option value="A4">A4 deitado</option><option value="A3">A3 deitado, para parede</option></select></label>
        <label className="check"><input type="checkbox" name="lista" />Incluir a lista de talhões em outra página</label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Montando o mapa' : 'Imprimir'}</button><button type="button" disabled={busy} onClick={p.onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
