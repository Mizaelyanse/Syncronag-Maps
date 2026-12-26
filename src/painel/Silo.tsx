import { formatHa } from '../geo';
import type { Silo as Data } from './silos';
import { kilos, type Filled } from './tanks';
import { Vessel } from './Vessel';

const hex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#c9a227');

/** O silo automático da cultura: o grão sobe conforme a colheita anda, e cai de cima enquanto alguém está colhendo. */
export function Silo({ silo: s, onOpen }: { silo: Data; /** Só no painel do administrador. */ onOpen?: () => void }) {
  const pct = Math.floor(s.level * 100), body = <><Vessel kind="colheita" color={hex(s.crop.color)} level={s.level} filling={s.filling} label={`Silo de ${s.crop.name}, ${pct}% da área colhida`} />
    <span className="silo-text"><b>{s.crop.name}</b><strong>{s.amount ? `${Math.round(s.amount).toLocaleString('pt-BR')} ${s.unit}` : 'Sem entrada'}</strong><span>{formatHa(s.reaped)} de {formatHa(s.planted)}</span></span></>;
  return onOpen ? <button className="silo" onClick={onOpen} title="Mudar ou tirar do painel">{body}</button> : <div className="silo">{body}</div>;
}

/** Silo ou tonel que o administrador criou. */
export function TankCard({ filled: f, onOpen }: { filled: Filled; onOpen: () => void }) {
  return (
    <button className="silo" onClick={onOpen} title="Mudar ou excluir">
      <Vessel kind={f.tank.tipo} color={hex(f.color)} level={f.level} filling={f.filling} label={`${f.tank.nome}, ${Math.floor(f.level * 100)}% cheio`} />
      <span className="silo-text"><b>{f.tank.nome}</b><strong>{f.lost ? 'Confira a origem' : kilos(f.amount)}</strong><span>{f.over ? 'Passou do que cabe: ' : 'Cabem '}{kilos(Number(f.tank.capacidade))}</span></span>
    </button>
  );
}
