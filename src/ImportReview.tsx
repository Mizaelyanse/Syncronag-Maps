import { useState } from 'react';
import type { Polygon } from 'geojson';
import { intersect, polygon, featureCollection, area } from '@turf/turf';
import { Modal } from './Access';
import { sameNumber } from './archive';
import type { Imported } from './geo';
import type { Field } from './types';

export type Choice = 'contorno' | 'pular' | 'novo';
/** Um desenho do arquivo que já existe aqui, pelo número ou pelo lugar. */
export type Match = { item: Imported; old: Field };
/** Quanto do menor dos dois desenhos fica em cima do outro, de 0 a 1. */
function overlap(a: Polygon, b: Polygon): number {
  try { const x = intersect(featureCollection([polygon(a.coordinates), polygon(b.coordinates)])); return x ? area(x) / Math.min(area(a), area(b)) : 0; } catch { return 0; }
}
/** Separa o que é novo do que já existe. O número vale mais que o lugar, e cada talhão só é reconhecido uma vez. */
export function matchFields(found: Imported[], own: Field[]): { fresh: Imported[]; same: Match[] } {
  const used = new Set<string>(), same: Match[] = [], left: Imported[] = [], fresh: Imported[] = [];
  const list = [...own].sort((a, b) => +!!a.arquivado - +!!b.arquivado);
  for (const item of found) { const old = item.name ? list.find((f) => !used.has(f.id) && sameNumber(f.number, item.name)) : undefined; if (old) { used.add(old.id); same.push({ item, old }); } else left.push(item); }
  for (const item of left) {
    const old = list.filter((f) => !used.has(f.id) && !f.arquivado).map((f) => ({ f, n: overlap(item.geometry, f.geometry) })).filter((x) => x.n > 0.6).sort((a, b) => b.n - a.n)[0]?.f;
    if (old) { used.add(old.id); same.push({ item, old }); } else fresh.push(item);
  }
  return { fresh, same };
}

const LABEL: Record<Choice, string> = { contorno: 'Atualizar o contorno', pular: 'Deixar como está', novo: 'Colocar como talhão novo' };
/** O arquivo traz talhão que já existe: pergunta antes, para não ficar um em cima do outro. */
export function ImportReview({ same, fresh, onOk, onClose }: { same: Match[]; fresh: number; onOk: (c: Choice[]) => void; onClose: () => void }) {
  const [pick, setPick] = useState<Choice[]>(() => same.map(() => 'contorno'));
  const news = fresh > 0 && <p>{fresh === 1 ? 'Outro talhão do arquivo é novo e entra no mapa.' : `Outros ${fresh} do arquivo são novos e entram no mapa.`}</p>;
  if (same.length === 1) {
    const { old } = same[0];
    return (
      <Modal title={old.arquivado ? `Já existiu um ${old.number}` : `Você já tem o ${old.number} aqui`} onClose={onClose}>
        <p>{old.arquivado ? 'Ele está arquivado, com o histórico guardado.' : 'O que quer fazer com o desenho do arquivo?'}</p>
        <div className="choices">
          <button className="primary" onClick={() => onOk(['contorno'])}>{old.arquivado ? 'É o mesmo, continuar o histórico' : LABEL.contorno}</button>
          <button onClick={() => onOk(['pular'])}>{LABEL.pular}</button>
          <button onClick={() => onOk(['novo'])}>{LABEL.novo}</button>
        </div>
        {news}<p className="solo-soft">Atualizar troca só o desenho. O histórico continua.</p>
      </Modal>
    );
  }
  return (
    <Modal title={`${same.length} talhões do arquivo já existem aqui`} onClose={onClose}>
      <p>Atualizar troca só o desenho: ordens, custos e pinturas continuam.</p>
      <div className="row">{(['contorno', 'pular'] as Choice[]).map((c) => <button key={c} onClick={() => setPick(same.map(() => c))}>{LABEL[c]} em todos</button>)}</div>
      <ul className="import-list">{same.map((m, i) => <li key={i}><b>{m.old.number}{m.old.arquivado && <small>arquivado</small>}{m.item.name && !sameNumber(m.item.name, m.old.number) && <small>no arquivo, {m.item.name}</small>}</b><select aria-label={`O que fazer com o ${m.old.number}`} value={pick[i]} onChange={(e) => setPick(pick.map((c, k) => (k === i ? (e.target.value as Choice) : c)))}>{(Object.keys(LABEL) as Choice[]).map((c) => <option key={c} value={c}>{c === 'contorno' && m.old.arquivado ? 'É o mesmo, trazer de volta' : LABEL[c]}</option>)}</select></li>)}</ul>
      {news}
      <div className="row"><button className="primary" onClick={() => onOk(pick)}>Importar</button><button onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}
