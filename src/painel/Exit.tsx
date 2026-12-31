import { cached } from '../pecuaria/outbox';
import { useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { Pick, type Option } from './Pick';
import { fleetName, type Fleet, type TankKind } from './tanks';

export type Depot = { id: string; nome: string; cidade: string; ativo: boolean; criado_em?: string; /** Vazio em quem foi cadastrado antes da ficha completa. */ tipo?: 'posto' | 'laticinio' | 'cooperativa' | 'armazem' | 'fornecedor' | 'oficina' | 'veterinario' | 'outro' | null };
/** Quem costuma vender para este tonel, ou comprar dele. */
export const usual = (k: TankKind): NonNullable<Depot['tipo']> => (k === 'combustivel' ? 'posto' : k === 'leite' ? 'laticinio' : k === 'beneficiamento' ? 'fornecedor' : 'armazem');
/** Para onde saiu: diesel para uma frota, leite e colheita para um armazém, ração para um lugar da fazenda. */
export const goesTo = (k: TankKind): 'frota' | 'armazem' | 'lugar' => (k === 'combustivel' ? 'frota' : k === 'beneficiamento' ? 'lugar' : 'armazem');
export const LOSS = 'perda';
/** Lugar da fazenda que não está na lista: a observação diz qual. */
export const ELSEWHERE = 'outro-lugar';

/** O que o campo sugere, conforme o tonel. Nulo enquanto carrega. */
export function useTargets(kind: TankKind, places: string[], version = 0): Option[] | null {
  const [list, setList] = useState<Option[] | null>(null), way = goesTo(kind), here = places.join('|');
  useEffect(() => {
    let live = true, t = 0;
    const load = async () => {
      const r = { data: await cached(`destinos:${way}`, () => (way === 'frota' ? cloud!.rpc('frotas') : way === 'armazem' ? cloud!.from('armazens').select('id,nome,cidade,ativo,tipo').eq('ativo', true).order('nome') : cloud!.rpc('lugares_da_fazenda'))) }, pens = way === 'lugar' ? { data: await cached('destinos:currais', () => cloud!.rpc('pecuaria_destinos')) } : null;
      if (!live) return;
      if (!r.data || (pens && !pens.data)) { t = window.setTimeout(load, 4000); return; }
      if (way === 'frota') return setList((r.data as Fleet[]).map((f) => ({ id: f.id, name: fleetName(f), hint: f.tipo, also: f.identificacao })));
      if (way === 'armazem') return setList([...(r.data as Depot[])].sort((a, b) => +(b.tipo === usual(kind)) - +(a.tipo === usual(kind))).map((d) => ({ id: d.id, name: d.nome, hint: d.cidade })));
      const herd = (pens!.data as { curral: string; lote: string | null; nome: string }[]).map((x): Option => ({ id: x.lote ?? x.curral, name: x.nome, hint: x.lote ? 'Lote' : 'Curral inteiro', pen: { curral: x.curral, lote: x.lote } })), known = new Set(herd.map((h) => h.name.toLowerCase()));
      const all = new Map<string, string>();
      for (const n of [...(r.data as { nome: string }[]).map((x) => x.nome), ...places]) if (!all.has(n.toLowerCase()) && !known.has(n.toLowerCase())) all.set(n.toLowerCase(), n);
      setList([...herd, ...[...all.values()].map((n) => ({ id: n, name: n }))]);
    };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [way, kind, here, version]);
  return list;
}
/** O que falta, em palavras. Vazio está certo. */
export function targetProblem(kind: TankKind, value: string, note: string): string {
  if (value === LOSS) return note.trim() ? '' : 'Na observação, diga por que o número mudou.';
  if (value === ELSEWHERE) return note.trim() ? '' : 'Na observação, diga para onde foi.';
  const way = goesTo(kind);
  return value.trim() ? '' : way === 'frota' ? 'Escolha uma frota cadastrada: escreva o nome e toque nela.' : way === 'armazem' ? 'Escolha uma empresa cadastrada: escreva o nome e toque nela.' : 'Escolha na lista para onde foi a ração.';
}
export const targetArgs = (kind: TankKind, value: string, list?: Option[] | null, note = '') => { const way = goesTo(kind), v = value === LOSS ? '' : value === ELSEWHERE ? note.trim() : value, pen = way === 'lugar' ? list?.find((o) => o.pen && o.id === v)?.pen : undefined; return { ...(pen && { p_curral: pen.curral, p_lote: pen.lote }), p_maquina: way === 'frota' && v ? v : null, p_armazem: way === 'armazem' && v ? v : null, p_destino: value === LOSS ? '(acerto)' : way === 'lugar' && !pen ? v.trim().slice(0, 80) : '' }; };

/** O campo de destino. O Escritório também pode acertar a contagem: corrigir número não é perda. */
export function Target({ kind, list, value, onChange, loss = false }: { kind: TankKind; list: Option[] | null; value: string; onChange: (v: string) => void; loss?: boolean }) {
  const way = goesTo(kind);
  if (value === LOSS) return <div className="pick-box"><span className="os-label">Acerto de contagem, sem destino</span><button type="button" onClick={() => onChange('')}>Escolher o destino</button></div>;
  if (value === ELSEWHERE) return <div className="pick-box"><span className="os-label">Outro lugar: diga qual na observação</span><button type="button" onClick={() => onChange('')}>Escolher da lista</button></div>;
  const text = way === 'frota' ? { label: 'Para qual frota', hint: 'Escreva o nome ou o número', none: list?.length ? 'Nenhuma frota cadastrada com este nome.' : 'Nenhuma frota cadastrada. O Escritório cadastra em Cadastros.' }
    : way === 'armazem' ? { label: 'Para qual empresa ou armazém', hint: 'Escreva o nome', none: list?.length ? 'Nenhuma empresa cadastrada com este nome.' : 'Nenhuma empresa cadastrada. O Escritório cadastra em Silos e tonéis.' }
    : { label: 'Para onde foi, dentro da fazenda', hint: 'Curral, bezerreiro, cocheira', none: 'Não está na lista. Use Outro lugar.' };
  return <><Pick key={way} id="out-to" label={text.label} placeholder={text.hint} none={text.none} eager list={list} value={value} onChange={onChange} />{way === 'lugar' && <button type="button" className="os-link" onClick={() => onChange(ELSEWHERE)}>Outro lugar</button>}{loss && <button type="button" className="os-link" onClick={() => onChange(LOSS)}>É acerto de contagem</button>}</>;
}
