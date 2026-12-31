import { useCallback, useEffect, useState } from 'react';
import { cloud } from '../cloud';
import { FIRMS } from './Depots';
import { usual, type Depot } from './Exit';
import { Pick, type Option } from './Pick';
import { PARTNER, tankOf, type TankKind } from './tanks';

export type With = { armazem: string; proprio: boolean };
/** As empresas em uso, com as do tipo certo primeiro. */
export function useFirms() {
  const [list, setList] = useState<Depot[] | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('armazens').select('id,nome,cidade,ativo,tipo').order('nome'); if (data) setList(data as Depot[]); }, []);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}
/** Primeiro a empresa, depois o tonel. Quem não compra nem vende diz que é da própria fazenda. */
export function Partner({ kind, value, onChange, firms, onAdd }: { kind: TankKind; value: With; onChange: (v: With) => void; firms: ReturnType<typeof useFirms>; /** Abre o cadastro fora do formulário do tonel: um formulário dentro do outro recarregava a página. */ onAdd: () => void }) {
  const w = PARTNER[kind], all = firms.list, live = (all ?? []).filter((d) => d.ativo || d.id === value.armazem), kinds = usual(kind);
  const list: Option[] | null = all && [...live].sort((a, b) => +(b.tipo === kinds) - +(a.tipo === kinds)).map((d) => ({ id: d.id, name: d.nome, hint: [d.tipo && FIRMS[d.tipo], d.cidade].filter(Boolean).join(', ') }));
  return <fieldset className="partner"><legend>{w.ask}</legend>
    {w.own && <div className="partner-own" role="group" aria-label={w.ask}>
      <button type="button" aria-pressed={!value.proprio} onClick={() => onChange({ armazem: value.armazem, proprio: false })}><b>{kind === 'leite' ? 'Vendido para uma empresa' : 'De uma empresa'}</b><span>{kind === 'leite' ? 'Laticínio ou cooperativa' : 'Comprada ou recebida de fora'}</span></button>
      <button type="button" aria-pressed={value.proprio} onClick={() => onChange({ armazem: '', proprio: true })}><b>{w.own}</b><span>{w.ownHint}</span></button></div>}
    {!value.proprio && (all && !live.length ? <div className="partner-none"><p><b>Nenhuma empresa cadastrada ainda.</b> Cadastre primeiro a empresa. Depois o tonel já nasce ligado a ela.</p><button type="button" className="primary" onClick={onAdd}>Cadastrar empresa</button></div> : <>
      <Pick id="tank-firm" label="Empresa" placeholder={w.hint} eager none="Nenhuma empresa com este nome. Cadastre primeiro." list={list} value={value.armazem} onChange={(armazem) => onChange({ armazem, proprio: false })} />
      <button type="button" className="os-link" onClick={onAdd}>Cadastrar outra empresa</button></>)}
  </fieldset>;
}
/** "Vem de Posto Central", "Produção própria". Vazio: ainda falta dizer. */
export const partnerText = (t: { tipo: TankKind; armazem?: string | null; proprio?: boolean }, firms: Depot[] | null) => (t.proprio ? PARTNER[t.tipo].own ?? tankOf(t.tipo).name : t.armazem ? `${PARTNER[t.tipo].is} ${firms?.find((d) => d.id === t.armazem)?.nome ?? '...'}` : '');
