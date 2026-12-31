import { useState } from 'react';
import { Modal } from '../Access';
import { Icon } from '../Icon';
import { parseNum } from '../num';
import { Pick } from '../painel/Pick';
import type { Support } from './store';

export type UsedLine = { item: string; quantidade: number };
/** Linhas de produto e quantidade, sem saldo nem preço. */
export function UsedLines({ list, value, onChange }: { list: Support['produtos']; value: { item: string; total: string }[]; onChange: (v: { item: string; total: string }[]) => void }) {
  const set = (i: number, p: Partial<{ item: string; total: string }>) => onChange(value.map((x, k) => (k === i ? { ...x, ...p } : x)));
  return <div className="used-lines">{value.map((l, i) => <div key={i}>{/* poucos: escolher é mais rápido. Muitos: escrever, vendo o que escreve */ list.length <= 8 ? <label>Produto<select value={l.item} onChange={(e) => set(i, { item: e.target.value })}><option value="" disabled>Escolha</option>{list.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label> : <Pick key={value.length} id={`used-item-${i}`} label="Produto" placeholder="Escreva o nome" eager none="Nenhum produto com este nome." list={list.map((p) => ({ id: p.id, name: p.nome, hint: p.unidade }))} value={l.item} onChange={(item) => set(i, { item })} />}<label>Quanto{l.item && ` (${list.find((p) => p.id === l.item)?.unidade ?? ''})`}<input inputMode="decimal" maxLength={9} value={l.total} onChange={(e) => set(i, { total: e.target.value })} /></label>{value.length > 1 && <button type="button" aria-label="Tirar este produto" onClick={() => onChange(value.filter((_, k) => k !== i))}><Icon name="close" /></button>}</div>)}
    <button type="button" className="os-link" onClick={() => onChange([...value, { item: '', total: '' }])}>Outro produto</button></div>;
}
export const usedOf = (v: { item: string; total: string }[]): UsedLine[] => v.flatMap((l) => { const n = parseNum(l.total); return l.item && n !== null && n > 0 ? [{ item: l.item, quantidade: n }] : []; });

/** Serviço com produto: a quantidade antes de encerrar. Sem ela, o serviço fica em "Falta o produto". */
export function AskProducts({ title, list, onSave, onSkip }: { title: string; list: Support['produtos']; onSave: (l: UsedLine[]) => void; onSkip: () => void }) {
  const [v, setV] = useState([{ item: '', total: '' }]), ok = usedOf(v);
  return (
    <Modal title="Quanto de produto usou?" onClose={onSkip}>
      <p>{title}. O Escritório precisa disso para finalizar.</p>
      {list.length ? <UsedLines list={list} value={v} onChange={setV} /> : <p className="warn">O Escritório ainda não cadastrou os produtos.</p>}
      <div className="row"><button className="primary" disabled={!ok.length || ok.length < v.length} onClick={() => onSave(ok)}>Salvar</button><button onClick={onSkip}>Não sei agora</button></div>
    </Modal>
  );
}
