import { useState } from 'react';
import { num } from '../solo/store';
import { flags, FUEL, money, parseNum, typed, type Barrel, type Item, type Machine, type Order } from './store';

export const OUT = 'fora';

/** Diesel de uma ordem: o gasto, de onde veio e se a máquina foi abastecida. Igual ao fechar e ao corrigir. */
export function useFuel(items: Item[], barrels: Barrel[], edit?: Order) {
  const [v, setV] = useState({
    /** Vazio de propósito é ''. Nulo é o que ninguém mexeu, e mostra o calculado. */ gasto: (edit && !edit.aberta ? typed(edit.diesel_gasto) : null) as string | null,
    refuel: !!edit?.abastecido, litros: (edit?.abastecido ? typed(edit.abastecido) : null) as string | null, tanque: edit && !edit.aberta ? edit.tanque ?? OUT : '', preco: typed(edit?.diesel_preco),
  });
  const set = (patch: Partial<typeof v>) => setV((o) => ({ ...o, ...patch }));
  const tanks = items.filter((i) => i.categoria === FUEL && i.unidade === 'L' && (i.ativo || i.id === edit?.tanque)), tank = v.tanque || (barrels[0] && `tonel:${barrels[0].id}`) || tanks[0]?.id || OUT, /** Do tonel vem só o preço: quem abasteceu já deu a saída lá. */ barrel = barrels.find((b) => `tonel:${b.id}` === tank);
  /** O que dá com esta máquina e estas horas de motor. */
  return (machine: Machine | undefined, run: number | null) => {
    const on = !!machine && machine.tipo !== 'Drone', guess = on && machine.consumo && (run ?? 0) > 0 ? machine.consumo * run! : null, shown = guess === null ? '' : typed(+guess.toFixed(1));
    const gastoText = v.gasto ?? shown, litrosText = v.litros ?? shown, gasto = on ? parseNum(gastoText) : null, litros = on && v.refuel && !barrel ? parseNum(litrosText) : null, preco = parseNum(v.preco), used = on && ((gasto ?? 0) > 0 || v.refuel);
    return {
      guess, gasto,
      wrong: !on ? '' : gasto !== null && !(gasto >= 0) ? 'Confira o diesel gasto.' : v.refuel && !barrel && !((litros ?? 0) > 0) ? 'Informe quantos litros foram abastecidos.' : preco !== null && !(preco >= 0) ? 'Confira o preço do diesel.' : '',
      flagged: on || edit ? flags({ gasto, litros }, guess, edit) : [],
      send: { diesel_gasto: gasto, abastecido: litros, tanque: used && tank !== OUT && !barrel ? tank : null, diesel_preco: !used ? null : barrel ? +barrel.custo.toFixed(4) : tank === OUT ? preco : null },
      fields: !on ? null : <>
        <label>Diesel gasto (L)<input inputMode="decimal" maxLength={10} value={gastoText} onChange={(e) => set({ gasto: e.target.value })} /></label>
        <label>De onde é o diesel<select value={tank} onChange={(e) => set({ tanque: e.target.value })}>{barrels.map((b) => <option key={b.id} value={`tonel:${b.id}`}>{b.nome}, {money(b.custo)} o litro</option>)}{tanks.map((t) => <option key={t.id} value={t.id}>{t.nome}, tem {num(t.saldo)} L</option>)}<option value={OUT}>Posto ou outro lugar</option></select></label>
        {barrel ? <p className="os-wide">{(gasto ?? 0) > 0 ? `${money(gasto! * barrel.custo)} de diesel nesta ordem, pelo preço médio do tonel. ` : ''}O abastecimento é a saída lançada no tonel, com a frota.</p> : <label className="check os-wide"><input type="checkbox" checked={v.refuel} onChange={(e) => set({ refuel: e.target.checked })} />A máquina foi reabastecida</label>}
        {v.refuel && !barrel && <label>Litros abastecidos<input inputMode="decimal" maxLength={10} value={litrosText} onChange={(e) => set({ litros: e.target.value })} /></label>}
        {tank === OUT && <label>Preço do litro (R$)<input inputMode="decimal" maxLength={10} value={v.preco} onChange={(e) => set({ preco: e.target.value })} /></label>}
      </>,
    };
  };
}

export const Flags = ({ list }: { list: string[] }) => (list.length ? <div className="warn os-flag" role="status"><b>Isto será sinalizado na auditoria, com o seu nome:</b><ul>{list.map((f) => <li key={f}>{f}</li>)}</ul></div> : null);
