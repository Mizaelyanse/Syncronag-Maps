import { amountOf, fullness, isLow, tankOf, type Filled } from './tanks';
import { Vessel } from './Vessel';

/** Um tonel com o que tem, o que entrou e o que saiu. Sem `onOpen`, é só para olhar. */
export function TankCard({ filled: f, onOpen }: { filled: Filled; onOpen?: () => void }) {
  const low = isLow(f), body = <><Vessel kind={f.tank.tipo} color={tankOf(f.tank.tipo).color} level={f.level} label={`${f.tank.nome}, ${Math.floor(f.level * 100)}% cheio`} />
    <span className="silo-text"><b>{f.tank.nome}</b>{f.tank.cultura && <span className="crop">{f.tank.cultura}</span>}<strong>{f.lost ? 'Sem produto ligado' : amountOf(f.amount, f.tank.tipo)}</strong>{!f.lost && <span className="pct">{fullness(f.level)}</span>}{low && <em className="low">{f.tank.tipo === 'combustivel' ? 'Diesel baixo, comprar' : 'Ração acabando, repor'}</em>}<span>Cabem {amountOf(Number(f.tank.capacidade), f.tank.tipo)}</span>{f.tank.origem === 'manual' ? <span className="flow"><i className="in">{amountOf(Number(f.tank.entrou), f.tank.tipo)}</i><i className="out">{amountOf(Number(f.tank.saiu), f.tank.tipo)}</i></span> : <span>Pelo estoque</span>}</span></>;
  return onOpen ? <button className={`silo${low ? ' is-low' : ''}`} onClick={onOpen}>{body}</button> : <div className={`silo${low ? ' is-low' : ''}`}>{body}</div>;
}
