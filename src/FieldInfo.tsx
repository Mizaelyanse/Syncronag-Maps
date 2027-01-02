import { leading } from './num';
import type { ReactNode } from 'react';
import type { Effective } from './planting';
import type { Crop, Field } from './types';
import { NO_CROP_COLOR } from './types';
import { formatHa, hectares, labelPoint } from './geo';
import { Icon } from './Icon';

type Props = { field: Field; planting: Effective; crop?: Crop; season: string; history: { season: string; crop: Crop; yield?: string }[]; onClose?: () => void; onNavigate?: () => void; /** A planta do talhão, em uma folha. */ onPrint?: () => void; /** Só para o Escritório, no celular. */ edit?: { form: () => void; shape: () => void; split: () => void }; /** Partes que vêm de plugins. */ extra?: ReactNode };

const date = (v?: string) => v?.split('-').reverse().join('/');

/** Ficha do talhão para consulta: de quem não edita, e do Escritório no celular, onde um toque sem querer não pode mudar nada. */
export function FieldInfo({ field, planting: p, crop, season, history, onClose, onNavigate, onPrint, edit, extra }: Props) {
  const ha = hectares(field.geometry);
  const perHa = leading(p.yield);
  const unit = crop?.unit ?? 'sc/ha';
  const [lng, lat] = labelPoint(field.geometry);
  const rows: [string, string | undefined][] = [
    ['Cultura', crop ? `${crop.name}${p.herdada ? `, perene, desde a ${p.herdada}` : ''}` : 'Sem cultura'], ['Variedade', p.variety], ['Situação', p.status], ['Plantio', date(p.planted)], ['Colheita', date(p.harvest)],
    ['Produtividade', p.yield && `${p.yield} ${unit}`], ['Produção total', perHa > 0 ? `${Math.round(perHa * ha).toLocaleString('pt-BR')} ${unit.split('/')[0]}` : ''],
    ['Solo', field.soil], ['Observações', p.notes],
  ];
  return (
    <div className="field">
      <div className="field-head" style={{ borderColor: crop?.color ?? NO_CROP_COLOR }}>
        {onClose && <button onClick={onClose}><Icon name="back" /> Voltar</button>}
        <h2>Talhão {field.number}</h2>
        <p>{field.name ? `${field.name} · ` : ''}{formatHa(ha)} · {season}</p>
        <div className="row">
          {onNavigate && <button className="primary visit-go" onClick={onNavigate}>Navegar pelo trajeto</button>}
          {onPrint && <button onClick={onPrint}><Icon name="print" />Imprimir</button>}
          <a className={onNavigate ? undefined : 'visit-go'} href={`https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`} target="_blank" rel="noreferrer">Abrir no Google Maps</a>
        </div>
      </div>
      {edit && <div className="row edit-row"><button onClick={edit.form}>Editar ficha</button><button onClick={edit.shape}>Contorno</button><button onClick={edit.split}>Dividir</button></div>}
      <dl>{rows.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {extra}
      {history.length > 0 && (
        <section>
          <h3>Outras safras</h3>
          <ul className="history">{history.map((h) => <li key={h.season}><i style={{ background: h.crop.color }} /><span>{h.season}</span><span>{h.crop.name}{h.yield ? `, ${h.yield} ${h.crop.unit}` : ''}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
