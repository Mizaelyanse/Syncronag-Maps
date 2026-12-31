import { SavedMark } from './SyncStatus';
import { useState, type ReactNode } from 'react';
import type { Place } from './types';
import { Modal } from './Access';
import { Icon } from './Icon';
import { formatHa, hectares } from './geo';
import { isPower, wireOf } from './power';
import { formatMeters, pathLength } from './route';
import { PLACE_LINES } from './placeLines';
import { EDGE, holdsAnimals, isArea, isEdge, PLACE_TYPES, placeCenter, placeTitle, placeType, typesFor } from './placeTypes';

export const PlaceIcon = ({ type, size = 34 }: { type: string; size?: number }) => <svg className="place-line" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={size > 40 ? 1.5 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PLACE_LINES[type] ?? PLACE_LINES.outro} /></svg>;

export function PlacePicker({ pen = false, onPick, onClose }: { /** Mapa de curral: os desenhos são os dele. */ pen?: boolean; onPick: (type: string, area: boolean) => void; onClose: () => void }) {
  const [area, setArea] = useState(true);
  return (
    <Modal title="Marcar no mapa" onClose={onClose}>
      <div className="picker">
        <div className="switch" role="radiogroup" aria-label="Forma">
          <button role="radio" aria-checked={area} onClick={() => setArea(true)}>{pen ? 'Uma área' : 'Uma área especial'}</button>
          <button role="radio" aria-checked={!area} onClick={() => setArea(false)}>Um ponto</button>
        </div>
        <ul>{typesFor(area, pen).map((t) => <li key={t.id}><button onClick={() => { onClose(); onPick(t.id, area); }}><PlaceIcon type={t.id} size={42} /><span>{t.name}</span></button></li>)}</ul>
      </div>
      <div className="row"><button onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}

/** Energia pode ser a rede, de poste em poste, ou a área de um painel. */
export function PowerPicker({ onPick, onClose }: { onPick: (area: boolean) => void; onClose: () => void }) {
  return (
    <Modal title="Energia elétrica" onClose={onClose}>
      <p>O que você vai marcar?</p>
      <div className="power-pick">
        <button onClick={() => onPick(false)}><svg viewBox="0 0 120 60" aria-hidden="true"><path d="M8 46L44 18L80 34L112 12" fill="none" stroke="#ffd21f" strokeWidth="4" strokeDasharray="9 6" /></svg><b>Linha</b><span>A rede, de poste em poste</span></button>
        <button onClick={() => onPick(true)}><svg viewBox="0 0 120 60" aria-hidden="true"><path d="M26 12H88L98 48H18Z" fill="#ffd21f" fillOpacity=".4" stroke="#ffd21f" strokeWidth="3" /></svg><b>Área</b><span>Painel, transformador, subestação</span></button>
      </div>
      <div className="row"><button onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}

type CardProps = { place: Place; onClose?: () => void; onNavigate?: () => void; /** Só para o Escritório, no celular. */ onEdit?: () => void; /** Animais que estão na área. */ extra?: ReactNode };

function Head({ place, onClose, onNavigate }: CardProps) {
  const t = placeType(place.type), [lng, lat] = placeCenter(place);
  return (
    <div className="field-head" style={{ borderColor: t.color }}>
      {onClose && <button onClick={onClose}><Icon name="back" /> Voltar</button>}
      <div className="place-title"><PlaceIcon type={place.type} size={42} /><h2>{placeTitle(place)}</h2></div>
      <p>{isEdge(place) ? 'Só uma linha, para o seu controle. Não vale como documento.' : `${t.name}${wireOf(place) ? ` · ${formatMeters(pathLength(wireOf(place)!))}` : place.geometry.type === 'Polygon' ? ` · ${formatHa(hectares(place.geometry))}` : ''}`}</p>
      {!isEdge(place) && <div className="row">
        {onNavigate && <button className="primary" onClick={onNavigate}>Navegar pelo trajeto</button>}
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`} target="_blank" rel="noreferrer">Abrir no Google Maps</a>
      </div>}
    </div>
  );
}

const tel = (v: string) => v.replace(/[^\d+]/g, '');

/** Ficha do local só para consulta, no celular e para técnicos e visitantes. */
export function PlaceInfo(p: CardProps) {
  const { place } = p;
  return (
    <div className="field">
      <Head {...p} />
      {p.onEdit && <div className="row edit-row"><button onClick={p.onEdit}>Editar</button></div>}
      <dl>
        {!!place.cabe && <div><dt>Cabem</dt><dd>{place.cabe === 1 ? '1 animal' : `${place.cabe.toLocaleString('pt-BR')} animais`}</dd></div>}
        {place.phone && <div><dt>Telefone</dt><dd><a href={`tel:${tel(place.phone)}`}>{place.phone}</a></dd></div>}
        {place.notes && <div><dt>Observações</dt><dd>{place.notes}</dd></div>}
      </dl>
      {p.extra}
    </div>
  );
}

type FormProps = CardProps & { onPatch: (p: Partial<Place>, tag: string) => void; onReshape: () => void; onDelete: () => void; pen?: boolean };

export function PlaceForm({ onPatch, onReshape, onDelete, pen = false, ...p }: FormProps) {
  const { place } = p;
  return (
    <div className="field">
      <Head {...p} />
      <fieldset>
        <label>Nome<input maxLength={60} placeholder={placeType(place.type).name} value={place.name} onChange={(e) => onPatch({ name: e.target.value }, place.id + 'name')} /></label>
        {!isEdge(place) && !isPower(place) && <label>{isArea(place) ? 'Tipo' : 'Símbolo'}<select value={place.type} onChange={(e) => onPatch({ type: e.target.value }, '')}>{PLACE_TYPES.filter((t) => t.id === place.type || (typesFor(isArea(place), pen).includes(t) && t.id !== EDGE && !(isArea(place) && t.id === 'energia'))).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
        {pen && holdsAnimals(place) && <label>Quantos animais cabem<input inputMode="numeric" maxLength={6} value={place.cabe ?? ''} onChange={(e) => onPatch({ cabe: Number(e.target.value.replace(/\D/g, '')) || undefined }, place.id + 'cabe')} /></label>}
        {!pen && !isEdge(place) && <label>Telefone<input type="tel" maxLength={30} value={place.phone} onChange={(e) => onPatch({ phone: e.target.value }, place.id + 'phone')} /></label>}
        <label>Observações<textarea rows={4} maxLength={2000} value={place.notes} onChange={(e) => onPatch({ notes: e.target.value }, place.id + 'notes')} /></label>
        <button onClick={onReshape}>{wireOf(place) ? 'Ajustar a linha' : isArea(place) ? 'Ajustar contorno' : 'Mudar de lugar'}</button>
      </fieldset>
      {p.extra}
      <div className="row foot"><SavedMark /><button className="danger" onClick={onDelete}>Excluir</button></div>
    </div>
  );
}
