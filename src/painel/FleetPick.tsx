import { fleetName, type Fleet } from './tanks';

/** Para qual frota saiu. Poucas viram botões grandes; muitas, uma lista. */
export function FleetPick({ list, value, onChange, loss }: { list: Fleet[] | null; value: string; onChange: (id: string) => void; /** O Editor também lança perda ou acerto, sem frota. */ loss?: boolean }) {
  if (!list) return <p className="solo-soft">Carregando as frotas.</p>;
  if (!list.length && !loss) return <p className="warn" role="alert">Nenhuma frota cadastrada. O Editor cadastra em Cadastros, Máquinas.</p>;
  const all = [...list.map((f) => ({ id: f.id, name: fleetName(f), hint: f.tipo })), ...(loss ? [{ id: 'perda', name: 'Sem frota', hint: 'Perda ou acerto' }] : [])];
  return <div className="fleet-pick"><span className="os-label">Para qual frota</span>
    {all.length <= 8 ? <div role="group" aria-label="Frota">{all.map((f) => <button type="button" key={f.id} aria-pressed={value === f.id} onClick={() => onChange(f.id)}><b>{f.name}</b><small>{f.hint}</small></button>)}</div>
      : <select aria-label="Frota" value={value} onChange={(e) => onChange(e.target.value)}><option value="" disabled>Escolha a frota</option>{all.map((f) => <option key={f.id} value={f.id}>{f.name}, {f.hint.toLowerCase()}</option>)}</select>}
  </div>;
}
