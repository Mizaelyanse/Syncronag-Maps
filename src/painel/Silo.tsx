import { isLow, kilos, tankOf, type Filled } from './tanks';
import { Vessel } from './Vessel';

/** Um tonel com o que tem, o que entrou e o que saiu. Sem `onOpen`, é só para olhar. */
export function TankCard({ filled: f, onOpen }: { filled: Filled; onOpen?: () => void }) {
  const low = isLow(f), body = <><Vessel kind={f.tank.tipo} color={tankOf(f.tank.tipo).color} level={f.level} label={`${f.tank.nome}, ${Math.floor(f.level * 100)}% cheio`} />
    <span className="silo-text"><b>{f.tank.nome}</b><strong>{f.lost ? 'Sem produto ligado' : kilos(f.amount)}</strong>{low && <em className="low">Diesel baixo, comprar</em>}<span>Cabem {kilos(Number(f.tank.capacidade))}</span>{f.tank.origem === 'manual' ? <span className="flow"><i className="in">{kilos(Number(f.tank.entrou))}</i><i className="out">{kilos(Number(f.tank.saiu))}</i></span> : <span>Pelo estoque</span>}</span></>;
  return onOpen ? <button className={`silo${low ? ' is-low' : ''}`} onClick={onOpen}>{body}</button> : <div className={`silo${low ? ' is-low' : ''}`}>{body}</div>;
}
