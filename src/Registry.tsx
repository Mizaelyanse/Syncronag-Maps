import { withoutSeason } from './presence';
import { useState } from 'react';
import { Modal } from './Access';
import { mainFarm } from './archive';
import { formatHa, hectares } from './geo';
import { isPerennial } from './planting';
import { uid, type Crop, type Data, type Farm } from './types';

type Props = {
  /** Plugin Pecuária ativo: aqui também entram os currais. */
  herd: boolean;
  /** Safras com análise de solo ou ordem de serviço. */
  recorded: Set<string>;
  data: Data;
  change: (fn: (d: Data) => Data, tag?: string) => void;
  onNewFarm: () => void;
  onOpenFarm: (id: string) => void;
  onDeleteFarm: (id: string) => void;
  /** Fazendas que saíram do mapa com o histórico guardado. */
  archived: Farm[];
  onRestore: (id: string) => void;
  onClose: () => void;
};
const TABS = { farms: 'Fazendas', seasons: 'Safras', crops: 'Culturas' };

/** Propriedades: fazendas, safras e culturas. O nome da fazenda não muda depois de criado. */
export function Registry({ herd, data, recorded, change, onNewFarm, onOpenFarm, onDeleteFarm, archived, onRestore, onClose }: Props) {
  const [tab, setTab] = useState<keyof typeof TABS>('farms');
  const [note, setNote] = useState('');
  const used = (test: (cropId: string | undefined, seasonId: string) => boolean) => Object.entries(data.plantings).some(([k, p]) => p.cropId && test(p.cropId, k.split('|')[1]));
  const patchCrop = (id: string, patch: Partial<Crop>) => change((d) => ({ ...d, crops: d.crops.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), 'crop' + id + Object.keys(patch)[0]);

  function removeSeason(id: string) {
    if (used((_, s) => s === id)) return setNote('Esta safra tem talhões preenchidos e não pode ser excluída.');
    if (recorded.has(id)) return setNote('Esta safra tem análises de solo ou ordens de serviço e não pode ser excluída.');
    change((d) => withoutSeason(d, id));
  }
  function removeCrop(id: string) {
    if (used((c) => c === id)) return setNote('Esta cultura está em uso em algum talhão e não pode ser excluída.');
    change((d) => ({ ...d, crops: d.crops.filter((c) => c.id !== id) }));
  }

  return (
    <Modal title="Propriedades" onClose={onClose}>
      <div className="registry">
        <div className="tabs" role="tablist">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setNote(''); }}>{TABS[t]}</button>)}</div>
        {note && <p className="warn" role="alert">{note}</p>}
        {tab === 'farms' && <>
          <ul>{data.farms.map((f) => {
            const own = data.fields.filter((x) => x.farmId === f.id), pen = f.tipo === 'curral', spots = data.places.filter((p) => p.farmId === f.id).length;
            return <li key={f.id}><div><b>{f.name}</b><span>{pen ? `Curral, ${spots} ${spots === 1 ? 'área ou ponto' : 'áreas e pontos'}` : `${own.length} ${own.length === 1 ? 'talhão' : 'talhões'}, ${formatHa(own.reduce((s, x) => s + hectares(x.geometry), 0))}`}</span></div><button onClick={() => onOpenFarm(f.id)}>Abrir no mapa</button>{f.id === mainFarm(data) ? <span className="main-farm" title="É a fazenda do contrato: não pode ser excluída">Principal</span> : <button className="danger" disabled={!pen && data.farms.filter((x) => x.tipo !== 'curral').length < 2} onClick={() => onDeleteFarm(f.id)}>Excluir</button>}</li>;
          })}</ul>
          {archived.length > 0 && <><h3>Arquivadas</h3><ul>{archived.map((f) => <li key={f.id}><div><b>{f.name}</b><span>Com tudo guardado</span></div><button onClick={() => onRestore(f.id)}>Trazer de volta</button></li>)}</ul></>}
          <button onClick={onNewFarm}>{herd ? 'Nova fazenda ou curral' : 'Nova fazenda'}</button>
        </>}
        {tab === 'seasons' && <>
          <p>Os talhões, áreas especiais, locais e trajetos continuam em todas as safras. As culturas perenes também. Só as outras são escolhidas de novo.</p>
          <ul>{data.seasons.map((s) => <li key={s.id}><input aria-label="Nome da safra" maxLength={60} value={s.name} onChange={(e) => change((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) }), 'season' + s.id)} /><button disabled={data.seasons.length < 2} onClick={() => removeSeason(s.id)}>Excluir</button></li>)}</ul>
          <button onClick={() => change((d) => ({ ...d, seasons: [...d.seasons, { id: uid(), name: 'Nova safra' }] }))}>Nova safra</button>
        </>}
        {tab === 'crops' && <>
          <p>Perene é a que não se replanta todo ano, como café e citros. Ela segue sozinha para as próximas safras, até você trocar.</p>
          <ul>{data.crops.map((c) => (
            <li key={c.id}>
              <input type="color" aria-label={`Cor de ${c.name}`} value={c.color} onChange={(e) => patchCrop(c.id, { color: e.target.value })} />
              <input aria-label="Nome da cultura" maxLength={60} value={c.name} onChange={(e) => patchCrop(c.id, { name: e.target.value })} />
              <input aria-label={`Unidade de produtividade de ${c.name}`} className="unit" maxLength={12} value={c.unit} onChange={(e) => patchCrop(c.id, { unit: e.target.value })} />
              <label className="check"><input type="checkbox" checked={isPerennial(c)} onChange={(e) => patchCrop(c.id, { perene: e.target.checked })} />Perene</label>
              <button onClick={() => removeCrop(c.id)}>Excluir</button>
            </li>
          ))}</ul>
          <button onClick={() => change((d) => ({ ...d, crops: [...d.crops, { id: uid(), name: 'Nova cultura', color: '#c94f7c', unit: 'sc/ha' }] }))}>Nova cultura</button>
        </>}
      </div>
      <div className="row"><button className="primary" onClick={onClose}>Concluir</button></div>
    </Modal>
  );
}
