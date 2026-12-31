import { badYear } from './os/store';
import { NameInput } from './NameInput';
import { SavedMark } from './SyncStatus';
import { leading } from './num';
import type { ReactNode } from 'react';
import type { Effective } from './planting';
import type { Crop, Field, Planting } from './types';
import { NO_CROP_COLOR, STATUS } from './types';
import { formatHa, hectares, labelPoint } from './geo';
import { Icon } from './Icon';

type Props = {
  field: Field;
  planting: Effective;
  crops: Crop[];
  season: string;
  history: { season: string; crop: Crop; yield?: string }[];
  duplicate: boolean;
  /** Já existiu um com este número, e está arquivado. */
  older?: { number: string; text: string; onSame: () => void; onOther: () => void };
  onNavigate?: () => void;
  onField: (p: Partial<Field>, tag: string) => void;
  onPlanting: (p: Partial<Planting>, tag: string) => void;
  onClose: () => void;
  onDelete: () => void;
  /** Partes que vêm de plugins. */
  extra?: ReactNode; /** A planta do talhão, em uma folha. */ onPrint?: () => void;
};

export function FieldForm({ field, planting, crops, season, history, duplicate, older, onNavigate, onPrint, onField, onPlanting, onClose, onDelete, extra }: Props) {
  const crop = crops.find((c) => c.id === planting.cropId);
  const ha = hectares(field.geometry);
  const perHa = leading(planting.yield);
  const [lng, lat] = labelPoint(field.geometry);
  const set = (k: keyof Planting) => (e: { target: { value: string } }) => onPlanting({ [k]: e.target.value }, field.id + k);

  return (
    <div className="field">
      <div className="field-head" style={{ borderColor: crop?.color ?? NO_CROP_COLOR }}>
        <button onClick={onClose}><Icon name="back" /> Voltar</button>
        <h2>Talhão {field.number}</h2>
        <p>{formatHa(ha)} · {crop?.name ?? 'Sem cultura'}</p>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`} target="_blank" rel="noreferrer">Abrir no Google Maps</a>
        {(onNavigate || onPrint) && <div className="row">{onNavigate && <button onClick={onNavigate}>Navegar pelo trajeto</button>}{onPrint && <button onClick={onPrint}><Icon name="print" />Imprimir</button>}</div>}
      </div>
      {extra}
      <fieldset>
        <legend>Talhão</legend>
        <div className="two">
          <label>Número<NameInput maxLength={8} value={field.number} empty={(old) => `O talhão precisa de um número. Até escrever, continua ${old}.`} onSave={(number) => onField({ number }, field.id + 'number')} /></label>
          <label>Nome<input maxLength={60} value={field.name} onChange={(e) => onField({ name: e.target.value }, field.id + 'name')} /></label>
        </div>
        {duplicate && <p className="warn">Outro talhão desta fazenda já usa este número.</p>}
        {older && <div className="older" role="alert"><b>Já existiu um {older.number}</b><p>Está arquivado, com {older.text}.</p><button type="button" className="primary" onClick={older.onSame}>É o mesmo, continuar o histórico</button><button type="button" onClick={older.onOther}>É outro talhão</button></div>}
        <label>Solo<input maxLength={80} placeholder="Tipo, textura, última análise" value={field.soil} onChange={(e) => onField({ soil: e.target.value }, field.id + 'soil')} /></label>
      </fieldset>
      <fieldset>
        <legend>{season}</legend>
        <label>Cultura
          <select value={crop?.id ?? ''} onChange={(e) => onPlanting({ cropId: e.target.value || undefined }, '')}>
            <option value="">Sem cultura</option>
            {crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {planting.herdada && <p className="calc">Cultura perene, continua da {planting.herdada}.</p>}
        <label>Variedade ou híbrido<input maxLength={80} value={planting.variety ?? ''} onChange={set('variety')} /></label>
        <label>Situação
          <select value={planting.status ?? ''} onChange={set('status')}>
            <option value="">Não informada</option>
            {STATUS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <div className="two">
          <label>Plantio<input type="date" value={planting.planted ?? ''} onChange={set('planted')} /></label>
          <label>Colheita<input type="date" value={planting.harvest ?? ''} onChange={set('harvest')} /></label>
        </div>
        <label>Produtividade ({crop?.unit ?? 'sc/ha'})<input inputMode="decimal" maxLength={10} value={planting.yield ?? ''} onChange={set('yield')} /></label>
        {(badYear(planting.planted) || badYear(planting.harvest)) && <p className="warn">{badYear(planting.planted) || badYear(planting.harvest)}</p>}
        {planting.planted && planting.harvest && planting.harvest < planting.planted && <p className="warn">A colheita está antes do plantio. Confira as datas.</p>}
        {!!planting.yield?.trim() && !/^\s*[\d.,]*\d/.test(planting.yield) && <p className="warn">Escreva a produtividade em número.</p>}
        {perHa > 0 && <p className="calc">Produção total: <b>{Math.round(perHa * ha).toLocaleString('pt-BR')} {(crop?.unit ?? 'sc/ha').split('/')[0]}</b></p>}
        <label>Observações<textarea rows={4} maxLength={2000} value={planting.notes ?? ''} onChange={set('notes')} /></label>
      </fieldset>
      {history.length > 0 && (
        <section>
          <h3>Outras safras</h3>
          <ul className="history">{history.map((h) => <li key={h.season}><i style={{ background: h.crop.color }} /><span>{h.season}</span><span>{h.crop.name}{h.yield ? `, ${h.yield} ${h.crop.unit}` : ''}</span></li>)}</ul>
        </section>
      )}
      <div className="row foot"><SavedMark /><button className="danger" onClick={onDelete}>Arquivar ou excluir</button></div>
    </div>
  );
}
