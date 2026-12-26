import { useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { Pick, type Option } from './Pick';
import { fleetName, type Fleet, type TankKind } from './tanks';

export type Depot = { id: string; nome: string; cidade: string; ativo: boolean };
/** Para onde saiu: diesel para uma frota, leite e colheita para um armazém, ração para um lugar da fazenda. */
export const goesTo = (k: TankKind): 'frota' | 'armazem' | 'lugar' => (k === 'combustivel' ? 'frota' : k === 'beneficiamento' ? 'lugar' : 'armazem');
export const LOSS = 'perda';

/** O que o campo sugere, conforme o tonel. Nulo enquanto carrega. */
export function useTargets(kind: TankKind, places: string[], version = 0): Option[] | null {
  const [list, setList] = useState<Option[] | null>(null), way = goesTo(kind), here = places.join('|');
  useEffect(() => {
    let live = true, t = 0;
    const load = async () => {
      const r = way === 'frota' ? await cloud!.rpc('frotas') : way === 'armazem' ? await cloud!.from('armazens').select('id,nome,cidade,ativo').eq('ativo', true).order('nome') : await cloud!.rpc('lugares_da_fazenda'), pens = way === 'lugar' ? await cloud!.rpc('pecuaria_destinos') : null;
      if (!live) return;
      if (r.error || pens?.error) { t = window.setTimeout(load, 4000); return; }
      if (way === 'frota') return setList((r.data as Fleet[]).map((f) => ({ id: f.id, name: fleetName(f), hint: f.tipo, also: f.identificacao })));
      if (way === 'armazem') return setList((r.data as Depot[]).map((d) => ({ id: d.id, name: d.nome, hint: d.cidade })));
      const herd = (pens!.data as { curral: string; lote: string | null; nome: string }[]).map((x): Option => ({ id: x.lote ?? x.curral, name: x.nome, hint: x.lote ? 'Lote' : 'Curral inteiro', pen: { curral: x.curral, lote: x.lote } })), known = new Set(herd.map((h) => h.name.toLowerCase()));
      const all = new Map<string, string>();
      for (const n of [...(r.data as { nome: string }[]).map((x) => x.nome), ...places]) if (!all.has(n.toLowerCase()) && !known.has(n.toLowerCase())) all.set(n.toLowerCase(), n);
      setList([...herd, ...[...all.values()].map((n) => ({ id: n, name: n }))]);
    };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [way, here, version]);
  return list;
}
/** O que falta, em palavras. Vazio está certo. */
export function targetProblem(kind: TankKind, value: string, note: string): string {
  if (value === LOSS) return note.trim() ? '' : 'Na observação, diga o que aconteceu.';
  const way = goesTo(kind);
  return value.trim() ? '' : way === 'frota' ? 'Escolha uma frota cadastrada: escreva o nome e toque nela.' : way === 'armazem' ? 'Escolha um armazém cadastrado: escreva o nome e toque nele.' : 'Diga para onde foi a ração.';
}
export const targetArgs = (kind: TankKind, value: string, list?: Option[] | null) => { const way = goesTo(kind), v = value === LOSS ? '' : value, pen = way === 'lugar' ? list?.find((o) => o.pen && o.name === v.trim())?.pen : undefined; return { ...(pen && { p_curral: pen.curral, p_lote: pen.lote }), p_maquina: way === 'frota' && v ? v : null, p_armazem: way === 'armazem' && v ? v : null, p_destino: way === 'lugar' ? v.trim() : '' }; };

/** O campo de destino. O Editor também pode lançar perda ou acerto. */
export function Target({ kind, list, value, onChange, loss = false }: { kind: TankKind; list: Option[] | null; value: string; onChange: (v: string) => void; loss?: boolean }) {
  const way = goesTo(kind);
  if (value === LOSS) return <div className="pick-box"><span className="os-label">Perda ou acerto, sem destino</span><button type="button" onClick={() => onChange('')}>Escolher o destino</button></div>;
  const text = way === 'frota' ? { label: 'Para qual frota', hint: 'Escreva o nome ou o número', none: list?.length ? 'Nenhuma frota cadastrada com este nome.' : 'Nenhuma frota cadastrada. O Editor cadastra em Cadastros.' }
    : way === 'armazem' ? { label: 'Para qual armazém', hint: 'Escreva o nome do armazém', none: list?.length ? 'Nenhum armazém cadastrado com este nome.' : 'Nenhum armazém cadastrado. O Editor cadastra em Silos e tonéis.' }
    : { label: 'Para onde foi, dentro da fazenda', hint: 'Curral, bezerreiro, cocheira', none: 'Lugar novo: pode continuar.' };
  return <><Pick key={way} id="out-to" label={text.label} placeholder={text.hint} none={text.none} free={way === 'lugar'} list={list} value={value} onChange={onChange} />{loss && <button type="button" className="os-link" onClick={() => onChange(LOSS)}>Foi perda ou acerto</button>}</>;
}
