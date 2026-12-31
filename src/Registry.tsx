import { tabStrip } from './tabStrip';
import { withoutSeason } from './presence';
import { useState } from 'react';
import { NameInput } from './NameInput';
import { freeColor } from './cropColor';
import { Modal } from './Access';
import { formatHa, hectares } from './geo';
import { isPerennial } from './planting';
import { uid, type Crop, type Data, type Farm } from './types';

type Props = {
  /** A fazenda do contrato: nome e exclusão são com o suporte. */
  main: string;
  onRename: (id: string, name: string) => void;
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
  /** Volta a última ação. */
  onUndo: () => void;
  onClose: () => void;
};
const TABS = { farms: 'Fazendas', seasons: 'Safras', crops: 'Culturas' };

/** Propriedades: fazendas, safras e culturas. O nome da principal, a do contrato, só o suporte muda. */
export function Registry({ onUndo, main, onRename, herd, data, recorded, change, onNewFarm, onOpenFarm, onDeleteFarm, archived, onRestore, onClose }: Props) {
  const [tab, setTab] = useState<keyof typeof TABS>('farms');
  const [note, setNote] = useState(''), /** Acabou de excluir: dá para voltar. */ [gone, setGone] = useState('');
  const onSay = (text: string) => { setNote(''); setGone(text); };
  const [naming, setNaming] = useState<{ id: string; name: string } | null>(null), same = (n: string) => n.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const nameBad = naming ? (!naming.name.trim() ? 'Escreva o nome.' : [...data.farms, ...archived].some((f) => f.id !== naming.id && same(f.name) === same(naming.name)) ? 'Já existe uma propriedade com este nome.' : '') : '';
  const used = (test: (cropId: string | undefined, seasonId: string) => boolean) => Object.entries(data.plantings).some(([k, p]) => p.cropId && test(p.cropId, k.split('|')[1]));
  const patchCrop = (id: string, patch: Partial<Crop>) => change((d) => ({ ...d, crops: d.crops.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), 'crop' + id + Object.keys(patch)[0]);

  const numbered = (base: string, list: { name: string }[]) => { let name = base; for (let n = 2; list.some((x) => same(x.name) === same(name)); n++) name = `${base} ${n}`; return name; };

  function removeSeason(id: string) {
    if (used((_, s) => s === id)) return setNote('Esta safra tem talhões preenchidos e não pode ser excluída.');
    if (recorded.has(id)) return setNote('Esta safra tem análises de solo ou ordens de serviço e não pode ser excluída.');
    const name = data.seasons.find((s) => s.id === id)?.name;
    change((d) => withoutSeason(d, id));
    onSay(`${name} excluída.`);
  }
  function removeCrop(id: string) {
    if (used((c) => c === id)) return setNote('Esta cultura está em uso em algum talhão e não pode ser excluída.');
    const name = data.crops.find((c) => c.id === id)?.name;
    change((d) => ({ ...d, crops: d.crops.filter((c) => c.id !== id) }));
    onSay(`${name} excluída.`);
  }

  return (
    <Modal title="Propriedades" onClose={onClose}>
      <div className="registry">
        <div className="tabs" role="tablist" ref={tabStrip}>{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setNote(''); setGone(''); }}>{TABS[t]}</button>)}</div>
        {note && <p className="warn" role="alert">{note}</p>}
        {tab === 'farms' && <>
          <ul>{data.farms.map((f) => {
            const own = data.fields.filter((x) => x.farmId === f.id), pen = f.tipo === 'curral', spots = data.places.filter((p) => p.farmId === f.id).length;
            return <li key={f.id}><div><b>{f.name}</b><span>{pen ? `Curral, ${spots} ${spots === 1 ? 'área ou ponto' : 'áreas e pontos'}` : `${own.length} ${own.length === 1 ? 'talhão' : 'talhões'}, ${formatHa(own.reduce((s, x) => s + hectares(x.geometry), 0))}`}</span></div><button onClick={() => onOpenFarm(f.id)}>Abrir no mapa</button>{f.id === main ? <button className="main-farm" title="É a fazenda do contrato" onClick={() => setNote(`${f.name} é a fazenda principal, a mesma do contrato. Para mudar o nome ou excluir, fale com o suporte.`)}>Principal</button> : <button onClick={() => setNaming({ id: f.id, name: f.name })}>Mudar o nome</button>}{f.id !== main && <button className="danger" disabled={!pen && data.farms.filter((x) => x.tipo !== 'curral').length < 2} onClick={() => onDeleteFarm(f.id)}>Excluir</button>}</li>;
          })}</ul>
          {archived.length > 0 && <><h3>Arquivadas</h3><ul>{archived.map((f) => <li key={f.id}><div><b>{f.name}</b><span>Com tudo guardado</span></div><button onClick={() => onRestore(f.id)}>Trazer de volta</button></li>)}</ul></>}
          <button onClick={onNewFarm}>{herd ? 'Nova fazenda ou curral' : 'Nova fazenda'}</button>
        </>}
        {tab === 'seasons' && <>
          <p>Os talhões, áreas especiais, locais e trajetos continuam em todas as safras. As culturas perenes também. Só as outras são escolhidas de novo.</p>
          <ul>{data.seasons.map((s) => <li key={s.id}><NameInput aria-label="Nome da safra" maxLength={60} value={s.name} empty={(old) => `A safra precisa de um nome. Até escrever, continua ${old}.`} taken={(v) => (data.seasons.some((x) => x.id !== s.id && same(x.name) === same(v)) ? 'Já existe uma safra com este nome.' : '')} onSave={(name) => change((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === s.id ? { ...x, name } : x)) }), 'season' + s.id)} /><button disabled={data.seasons.length < 2} onClick={() => removeSeason(s.id)}>Excluir</button></li>)}</ul>
          <button onClick={() => { setGone(''); change((d) => ({ ...d, seasons: [...d.seasons, { id: uid(), name: numbered('Nova safra', d.seasons) }] })); }}>Nova safra</button>
        </>}
        {tab === 'crops' && <>
          <p>Perene é a que não se replanta todo ano, como café e citros. Ela segue sozinha para as próximas safras, até você trocar.</p>
          <ul>{data.crops.map((c) => (
            <li key={c.id}>
              <input type="color" aria-label={`Cor de ${c.name}`} value={c.color} onChange={(e) => patchCrop(c.id, { color: e.target.value })} />
              <NameInput aria-label="Nome da cultura" maxLength={60} value={c.name} empty={(old) => `A cultura precisa de um nome. Até escrever, continua ${old}.`} taken={(v) => (data.crops.some((x) => x.id !== c.id && same(x.name) === same(v)) ? 'Esta cultura já existe.' : '')} onSave={(name) => patchCrop(c.id, { name })} />
              <input aria-label={`Unidade de produtividade de ${c.name}`} className="unit" maxLength={12} value={c.unit} onChange={(e) => patchCrop(c.id, { unit: e.target.value })} />
              <label className="check"><input type="checkbox" checked={isPerennial(c)} onChange={(e) => patchCrop(c.id, { perene: e.target.checked })} />Perene</label>
              <button onClick={() => removeCrop(c.id)}>Excluir</button>
            </li>
          ))}</ul>
          <button onClick={() => { setGone(''); change((d) => ({ ...d, crops: [...d.crops, { id: uid(), name: numbered('Nova cultura', d.crops), color: freeColor(d.crops), unit: 'sc/ha' }] })); }}>Nova cultura</button>
        </>}
      </div>
      {gone && <p className="done retry" role="status"><span>{gone}</span><button onClick={() => { setGone(''); onUndo(); }}>Desfazer</button></p>}
      <div className="row"><button className="primary" onClick={onClose}>Concluir</button></div>
      {naming && <Modal title="Mudar o nome" onClose={() => setNaming(null)}><form onSubmit={(e) => { e.preventDefault(); if (nameBad) return; const old = data.farms.find((f) => f.id === naming.id)?.name, name = naming.name.trim(); if (name !== old) onRename(naming.id, name); setNaming(null); }}><label>Nome<input value={naming.name} maxLength={60} autoFocus onChange={(e) => setNaming({ ...naming, name: e.target.value })} /></label><p>Talhões, animais e ordens continuam ligados. O nome antigo fica na auditoria.</p>{nameBad && <p className="warn" role="alert">{nameBad}</p>}<div className="row"><button className="primary" disabled={!!nameBad}>Mudar</button><button type="button" onClick={() => setNaming(null)}>Cancelar</button></div></form></Modal>}
    </Modal>
  );
}
