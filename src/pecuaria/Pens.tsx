import { useState, type ReactNode } from 'react';
import { Modal } from '../Access';
import { formatHa, hectares } from '../geo';
import { PlaceIcon } from '../Places';
import { holdsAnimals, placeTitle } from '../placeTypes';
import type { Place } from '../types';
import type { HerdTab } from './HerdPage';
import { countHeads, heads, held, type Herd } from './store';

/** Fazenda agrícola ou curral: cada um com o seu mapa. */
export function NewFarmDialog({ onCreate, onClose }: { onCreate: (name: string, pen: boolean) => void; onClose: () => void }) {
  const [pen, setPen] = useState(false), [name, setName] = useState('');
  return (
    <Modal title="Criar novo mapa" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; onClose(); onCreate(name.trim(), pen); }}>
        <div className="farm-kind" role="group" aria-label="Tipo">
          <button type="button" aria-pressed={!pen} onClick={() => setPen(false)}><PlaceIcon type="sede" size={46} /><b>Agrícola</b><small>Talhões, culturas e safras</small></button>
          <button type="button" aria-pressed={pen} onClick={() => setPen(true)}><PlaceIcon type="curral" size={46} /><b>Curral, animais</b><small>Estábulos, piquetes e rebanho</small></button>
        </div>
        <label>{pen ? 'Nome do curral ou retiro' : 'Nome da fazenda'}<input autoFocus required maxLength={60} value={name} placeholder={pen ? 'Retiro do leite' : ''} onChange={(e) => setName(e.target.value)} /></label>
        <div className="row"><button className="primary">{pen ? 'Criar curral' : 'Criar fazenda'}</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Curral novo, na Pecuária: basta o nome. */
export function NewPen({ onCreate, onClose }: { onCreate: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  return <Modal title="Novo curral" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; onClose(); onCreate(name.trim()); }}><label>Nome do curral ou retiro<input autoFocus required maxLength={60} value={name} placeholder="Retiro do leite" onChange={(e) => setName(e.target.value)} /></label><p className="solo-soft">Não precisa desenhar. O mapa dele fica para depois, se quiser.</p><div className="row"><button className="primary">Criar curral</button><button type="button" onClick={onClose}>Cancelar</button></div></form></Modal>;
}

/** Painel do lado quando o mapa aberto é de curral. */
export function PenPanel({ herd, id, places, tanks, map, canDraw, onTurn, onPlace, onOpen }: { herd: Herd; id: string; places: Place[]; /** Silos e tonéis deste curral. */ tanks?: ReactNode; map: ReactNode; canDraw: boolean; onTurn: () => void; onPlace: (p: Place) => void; onOpen: (tab: HerdTab) => void }) {
  const n = countHeads(id, herd.animals, herd.lots), here = herd.animals.filter((a) => a.curral === id), sick = here.filter((a) => a.saude !== 'saudavel').length, stop = here.filter((a) => held(a)).length + herd.lots.filter((l) => l.curral === id && l.ativo && held(l)).reduce((k, l) => k + l.cabecas, 0), carry = here.filter((a) => a.prenhe).length, areas = places.filter(holdsAnimals), others = places.filter((p) => !holdsAnimals(p));
  const row = (p: Place) => { const c = n.area.get(p.id) ?? 0, on = holdsAnimals(p); return <li key={p.id}><button onClick={() => onPlace(p)}><PlaceIcon type={p.type} size={26} /><span>{placeTitle(p)}</span><span className={p.cabe && c > p.cabe ? 'over' : ''}>{on && herd.on ? (p.cabe ? `${c} de ${p.cabe}` : c || '') : p.geometry.type === 'Polygon' ? formatHa(hectares(p.geometry)) : ''}</span></button></li>; };
  return <>
    {herd.on && <section><h2>Rebanho</h2>
      <dl className="facts"><div><button onClick={() => onOpen('animais')}><dt>No curral</dt><dd>{heads(n.total)}</dd></button></div><div><button onClick={() => onOpen('saude')}><dt>Em cuidado</dt><dd className={sick ? 'over' : ''}>{sick}</dd></button></div><div><button onClick={() => onOpen('saude')}><dt>Leite em carência</dt><dd className={stop ? 'over' : ''}>{stop}</dd></button></div><div><button onClick={() => onOpen('saude')}><dt>Prenhes</dt><dd>{carry}</dd></button></div></dl>
      <div className="row"><button className="primary" onClick={() => onOpen('animais')}>Abrir Pecuária</button>{herd.launch && n.total > 0 && <button onClick={onTurn}>Girar animais</button>}</div></section>}
    {tanks}
    <section><h2>Áreas</h2>{areas.length ? <ul className="list spots">{areas.map(row)}</ul> : <p className="empty">{canDraw ? 'Nenhuma área ainda. Use Área para desenhar os estábulos, os piquetes e o bezerreiro.' : 'As áreas ainda não foram desenhadas. Quem desenha é o Escritório.'}</p>}</section>
    {others.length > 0 && <section><h2>Pontos e outras áreas</h2><ul className="list spots">{others.map(row)}</ul></section>}
    {map}
  </>;
}
