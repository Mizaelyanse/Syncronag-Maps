import { Modal } from './Access';
import { formatHa, hectares } from './geo';
import { STATUS, type Field, type Planting } from './types';

export type CropTotal = { id: string; name: string; color: string; ha: number; n: number };
const share = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%');

/** Os números que o dono pergunta: quanto há de cada cultura e em que fase está. */
export function Summary({ farm, season, legend, fields, plantingOf, herd, onClose }: { /** A chefia vê os dois setores juntos. */ herd?: { heads: number; sick: number; held: number; pens: number }; farm: string; season: string; legend: CropTotal[]; fields: Field[]; plantingOf: (f: Field) => Planting; onClose: () => void }) {
  const crops = legend.filter((c) => c.n), total = crops.reduce((s, c) => s + c.ha, 0);
  const planted = crops.filter((c) => c.id !== 'none'), bare = total - planted.reduce((s, c) => s + c.ha, 0);
  const most = Math.max(...crops.map((c) => c.ha), 1);
  // a fase só faz sentido onde há cultura
  const sown = fields.filter((f) => plantingOf(f).cropId);
  const stages = [...STATUS, 'Sem fase informada'].map((name, i) => {
    const list = sown.filter((f) => (STATUS.includes(plantingOf(f).status ?? '') ? plantingOf(f).status === name : i === STATUS.length));
    return { name, i, n: list.length, ha: list.reduce((s, f) => s + hectares(f.geometry), 0) };
  });
  const sownHa = stages.reduce((s, x) => s + x.ha, 0), shown = stages.filter((s) => s.n);
  const count = (n: number) => `${n} ${n === 1 ? 'talhão' : 'talhões'}`;
  return (
    <Modal title={`Resumo de ${farm}`} onClose={onClose}>
      <p>{season}</p>
      <dl className="tiles">
        <div><dt>Área mapeada</dt><dd>{formatHa(total)}</dd></div>
        <div><dt>Talhões</dt><dd>{fields.length}</dd></div>
        <div><dt>Culturas</dt><dd>{planted.length}</dd></div>
        <div><dt>Sem cultura</dt><dd>{formatHa(bare)}</dd></div>
      </dl>
      {herd && <><h3>Pecuária</h3><dl className="tiles"><div><dt>Animais</dt><dd>{herd.heads.toLocaleString('pt-BR')}</dd></div><div><dt>{herd.pens === 1 ? 'Curral' : 'Currais'}</dt><dd>{herd.pens}</dd></div><div><dt>Em cuidado</dt><dd>{herd.sick}</dd></div><div><dt>Leite em carência</dt><dd>{herd.held}</dd></div></dl><h3>Lavoura</h3></>}
      {!fields.length ? <p className="empty">Nenhum talhão desenhado ainda.</p> : <>
        <h3>Área por cultura</h3>
        <ul className="bars">
          {crops.map((c) => (
            <li key={c.id} title={`${c.name}: ${formatHa(c.ha)} em ${count(c.n)}, ${share(c.ha, total)} da área`}>
              <span>{c.name}</span><div><i style={{ width: `${(c.ha / most) * 100}%`, background: c.color }} /></div><b>{formatHa(c.ha)}</b><small>{share(c.ha, total)}</small>
            </li>
          ))}
        </ul>
        {sownHa > 0 && <>
          <h3>Fase da lavoura</h3>
          <div className="stages" aria-hidden="true">{shown.map((s) => <i key={s.name} className={`st${s.i}`} style={{ flexGrow: s.ha }} title={`${s.name}: ${formatHa(s.ha)}, ${share(s.ha, sownHa)}`} />)}</div>
          <ul className="bars keys">
            {shown.map((s) => <li key={s.name}><i className={`st${s.i}`} /><span>{s.name}</span><b>{formatHa(s.ha)}</b><small>{share(s.ha, sownHa)}</small></li>)}
          </ul>
        </>}
      </>}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
