import { useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { herdFail, TURNS, type Milking } from '../pecuaria/store';
import { Pick, type Option } from './Pick';
import { DENSITY, type Tank, type TankKind } from './tanks';
import { cached, launch } from '../pecuaria/outbox';
import { tankFail } from './useTanks';

/** De onde veio o que entrou no tonel: talhão, empresa cadastrada ou, no leite, quem foi ordenhado. */
export type Origin = { tipo: 'talhao' | 'empresa' | 'fazenda' | 'lote' | 'curral' | 'vaca'; id: string; nome: string; dica: string; curral?: string; /** Quem está em carência hoje. */ presas?: string };
export type From = { id: string; /** Nada da lista serve: diz o que foi. */ other: boolean; turno: Milking['turno']; /** Separou o leite de quem está em carência. */ apart: boolean };
export const noFrom = (): From => ({ id: '', other: false, turno: new Date().getHours() < 12 ? 'manha' : 'tarde', apart: false });

/** Nulo enquanto carrega. */
export function useOrigins(tank: string, on: boolean, version = 0): Origin[] | null {
  const [list, setList] = useState<Origin[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true, t = 0;
    const load = async () => { const data = await cached<Origin[]>(`origens:${tank}`, () => cloud!.rpc('tonel_origens', { p_tonel: tank })); if (!live) return; if (!data) { t = window.setTimeout(load, 4000); return; } setList(data); };
    load();
    return () => { live = false; clearTimeout(t); };
  }, [tank, on, version]);
  return list;
}
const milked = (o?: Origin) => !!o && (o.tipo === 'lote' || o.tipo === 'curral' || o.tipo === 'vaca');
/** O que falta, em palavras. Vazio está certo. */
export function fromProblem(from: From, list: Origin[] | null, note: string): string {
  if (from.other) return note.trim() ? '' : 'Na observação, diga de onde veio.';
  const o = list?.find((x) => x.id === from.id);
  if (!o) return 'Diga de onde veio: escolha na lista.';
  if (o.tipo === 'vaca' && o.presas) return 'Esta vaca está em carência. O leite dela não pode ir para o tanque.';
  return milked(o) && o.presas && !from.apart ? 'Confirme que separou o leite de quem está em carência.' : '';
}

const ASK: Record<TankKind, [string, string]> = { leite: ['De quem é o leite', 'Lote, vaca ou empresa'], colheita: ['De qual talhão veio', 'Número do talhão ou empresa'], beneficiamento: ['De onde veio a ração', 'Talhão ou empresa'], combustivel: ['De qual empresa', 'Nome da empresa'] };
export function Source({ kind, list, value, onChange, onNew }: { kind: TankKind; list: Origin[] | null; value: From; onChange: (v: From) => void; /** O Escritório cadastra a empresa na hora. */ onNew?: () => void }) {
  const o = list?.find((x) => x.id === value.id), [label, ask] = ASK[kind], hint = kind === 'leite' && list && !list.some(milked) ? 'Fazenda ou empresa' : ask;
  if (value.other) return <div className="pick-box"><span className="os-label">Outra origem: diga qual na observação</span><button type="button" onClick={() => onChange({ ...value, other: false })}>Escolher da lista</button></div>;
  return <>
    <Pick id="in-from" label={label} placeholder={hint} eager none={onNew ? 'Nada cadastrado com este nome.' : 'Nada cadastrado com este nome. Quem cadastra é o Escritório.'} list={list && list.map((x): Option => ({ id: x.id, name: x.nome, hint: x.dica }))} value={value.id} onChange={(id) => onChange({ ...value, id, apart: false })} />
    {milked(o) && <div className="herd-pick" role="group" aria-label="Turno da ordenha">{(Object.keys(TURNS) as Milking['turno'][]).map((t) => <button type="button" key={t} aria-pressed={value.turno === t} onClick={() => onChange({ ...value, turno: t })}>{TURNS[t]}</button>)}</div>}
    {milked(o) && o!.presas && <div className="herd-stop" role="alert"><b>Em carência: {o!.presas}</b>{o!.tipo === 'vaca' ? <p>O leite dela não pode ir para o tanque. Registre como descarte na Pecuária.</p> : <><p>O leite deles não pode ir para o tanque.</p><label className="check"><input type="checkbox" checked={value.apart} onChange={(e) => onChange({ ...value, apart: e.target.checked })} />Separei o leite deles</label></>}</div>}
    <div className="op-links from-links">{onNew && <button type="button" onClick={onNew}>Cadastrar empresa</button>}<button type="button" onClick={() => onChange({ ...value, id: '', other: true })}>Outra origem</button></div>
  </>;
}

/** Grava a entrada. O leite de um lote ou de uma vaca é a própria ordenha: aparece igual na Pecuária. */
export async function enter(t: Tank, from: From, list: Origin[] | null, x: { id: string; kg: number; day: string; note: string; price?: number | null; bill?: string }): Promise<boolean> {
  const o = from.other ? undefined : list?.find((y) => y.id === from.id);
  if (milked(o)) { const r = await launch({ id: x.id, name: 'pecuaria_ordenha', text: `Ordenha, ${o!.nome}`, args: { p_curral: o!.curral, p_lote: o!.tipo === 'lote' ? o!.id : null, p_animal: o!.tipo === 'vaca' ? o!.id : null, p_data: x.day, p_turno: from.turno, p_litros: x.kg / DENSITY.leite!, p_destino: 'tanque', p_tonel: t.id, p_separadas: from.apart } }); herdFail(r.error); return r.kept; }
  const r = await launch({ id: x.id, name: 'tonel_mover', text: `Entrada em ${t.nome}`, args: { p_tonel: t.id, p_tipo: 'entrada', p_quilos: x.kg, p_data: x.day, p_observacao: x.note, p_preco: x.price ?? null, p_nota: x.bill ?? '', p_campo: o?.tipo === 'talhao' ? o.id : null, p_armazem: o?.tipo === 'empresa' ? o.id : null, p_origem: from.other ? 'Outra origem' : o?.nome ?? '' } });
  tankFail(r.error, t.tipo); return r.kept;
}
