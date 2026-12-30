import { useRef, useState } from 'react';
import type { Polygon } from 'geojson';
import { Modal } from './Access';
import { closeLine, MAP_FILES, readMapFile } from './files';
import { cleanPolygon, hectares } from './geo';
import { isMobile } from './native';
import { simplify } from '@turf/turf';

type Found = { name: string; geometry: Polygon };
/** Só o contorno de fora, e sem pontos demais: é uma linha para olhar, não um documento. */
export function edgeOf(g: Polygon): Polygon | null {
  const outer: Polygon = { type: 'Polygon', coordinates: [g.coordinates[0]] };
  return cleanPolygon(outer.coordinates[0].length > 600 ? simplify(outer, { tolerance: 0.00002, highQuality: true }) : outer) ?? cleanPolygon(simplify(outer, { tolerance: 0.00003, highQuality: true }));
}

/** O desenho da fazenda com a divisa em volta, para conferir antes de salvar. */
function Preview({ edge, fields }: { edge: Polygon; fields: { geometry: Polygon; color: string }[] }) {
  const pts = [edge, ...fields.map((f) => f.geometry)].flatMap((g) => g.coordinates[0]), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y1 = Math.max(...ys), k = Math.cos((y1 * Math.PI) / 180), w = Math.max((Math.max(...xs) - x0) * k, 1e-6), h = Math.max(y1 - Math.min(...ys), 1e-6), s = 300 / Math.max(w, h);
  const d = (g: Polygon) => `${g.coordinates[0].map((p, i) => `${i ? 'L' : 'M'}${((p[0] - x0) * k * s).toFixed(1)} ${((y1 - p[1]) * s).toFixed(1)}`).join('')}Z`;
  return <svg className="edge-view" viewBox={`-12 -12 ${w * s + 24} ${h * s + 24}`} role="img" aria-label="A divisa em volta dos talhões">{fields.map((f, i) => <path key={i} d={d(f.geometry)} fill={f.color} stroke="#3a322c" strokeWidth="1" />)}<path d={d(edge)} fill="none" stroke="#1d1712" strokeWidth="4" strokeDasharray="15 7" /><path d={d(edge)} fill="none" stroke="#fff" strokeWidth="2.200" strokeDasharray="15 7" /></svg>;
}

/** Divisa da propriedade: desenhada no mapa, ou tirada de um arquivo. Do arquivo só se aproveita o limite: nunca vira talhão. */
export function DivisaDialog({ has, fields, onDraw, onSave, onRemove, onClose }: { /** A fazenda já tem uma. */ has: boolean; fields: { geometry: Polygon; color: string }[]; onDraw: () => void; onSave: (g: Polygon) => void; onRemove: () => void; onClose: () => void }) {
  const [list, setList] = useState<Found[] | null>(null), [one, setOne] = useState<Polygon | null>(null), [error, setError] = useState(''), input = useRef<HTMLInputElement>(null);
  async function open(f: File) {
    setError('');
    try {
      const { found, lines } = await readMapFile(f);
      const all = [...found, ...lines.flatMap((l) => { const g = closeLine(l); return g ? [{ name: '', geometry: g }] : []; })].flatMap((x) => { const g = edgeOf(x.geometry); return g ? [{ name: x.name, geometry: g }] : []; }).sort((a, b) => hectares(b.geometry) - hectares(a.geometry));
      if (!all.length) return setError('Não achei nenhum contorno fechado neste arquivo.');
      all.length > 1 ? setList(all.slice(0, 60)) : setOne(all[0].geometry);
    } catch { setError('Não consegui ler o arquivo. Use KML, KMZ, GPX ou GeoJSON.'); }
  }
  if (one) return (
    <Modal title="É esta a divisa?" onClose={onClose}>
      <Preview edge={one} fields={fields} />
      {has && <p>A divisa que está no mapa será trocada por esta.</p>}
      <div className="choices"><button className="primary" onClick={() => onSave(one)}>Salvar divisa</button><button onClick={() => setOne(null)}>Voltar</button></div>
    </Modal>
  );
  if (list) return (
    <Modal title="Qual destas é a divisa?" onClose={onClose}>
      <p>O resto do arquivo fica de fora.</p>
      <div className="choices">{list.map((x, i) => <button key={i} className="edge-pick" onClick={() => setOne(x.geometry)}><b>{x.name || `Contorno ${i + 1}`}{i === 0 && <em>Parece esta</em>}</b><small>{i === 0 ? 'A maior, em volta de tudo' : 'Fica de fora, se você não escolher'}</small></button>)}<button onClick={() => setList(null)}>Voltar</button></div>
    </Modal>
  );
  return (
    <Modal title="Divisa da propriedade" onClose={onClose}>
      <p>Mostra mais ou menos até onde vai a fazenda. É só uma linha, para o seu controle: não vale como documento.</p>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="choices">
        <button className="primary" onClick={onDraw}>{has ? 'Ajustar a que está no mapa' : 'Desenhar no mapa'}</button>
        <button onClick={() => input.current?.click()}>Importar arquivo</button>
        {has && <button className="danger" onClick={onRemove}>Apagar a divisa</button>}
        <button onClick={onClose}>Cancelar</button>
      </div>
      <input ref={input} type="file" accept={isMobile ? undefined : MAP_FILES} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f); }} />
    </Modal>
  );
}
