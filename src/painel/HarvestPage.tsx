import { useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { hectares } from '../geo';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { today, typed } from '../os/store';
import { plantingAt } from '../planting';
import type { Service } from '../servico/store';
import { FieldSelect } from '../solo/Review';
import { br, num } from '../solo/store';
import type { Data, Field, Planting } from '../types';
import { reapedIn, unitOf, type Load } from './silos';
import { fillOf, kiloOf, kilos, type Stocked, type Tank } from './tanks';
import { tankFail } from './useTanks';

const FAIL: Record<string, string> = { COLHEITA_ACESSO: 'Só o Editor dá entrada de colheita.', COLHEITA_DATA: 'A data não pode ser no futuro.', SOLO_TALHAO: 'Este talhão não existe mais. Escolha outro.' };
const check = (e: { message: string } | null) => { if (e) throw new Error(Object.entries(FAIL).find(([k]) => e.message.includes(k))?.[1] ?? 'Não consegui gravar. Verifique a internet e tente de novo.'); };

/** O Editor dá entrada do que foi colhido, por carga ou de uma vez. */
export function HarvestPage({ tanks, data, fields, loads, services, first, order, reload, onDone, onPlanting, onBack }: { tanks: { list: Tank[]; stock: Stocked[]; load: () => Promise<void> }; data: Data; fields: Field[]; loads: Load[]; services: Service[]; /** Talhão da ordem que acabou de ser fechada. */ first?: string; order?: string; reload: () => Promise<void>; onDone: (text: string) => void; onPlanting: (campo: string, p: Partial<Planting>) => void; onBack: () => void }) {
  const cropOf = (id: string) => data.crops.find((c) => c.id === plantingAt(data, id, data.seasonId).cropId);
  const able = fields.filter((f) => cropOf(f.id)), here = { ...data, fields: able };
  const entered = (id: string) => loads.filter((l) => l.campo === id && l.safra === data.seasonId);
  /** O que a pintura já mostra colhido e ainda não teve entrada; sem pintura, o que falta do talhão. */
  const guess = (id: string) => { const f = able.find((x) => x.id === id); if (!f) return ''; const ha = hectares(f.geometry), done = entered(id).reduce((s, l) => s + Number(l.area), 0), painted = reapedIn({ ...data, plantings: {} }, f, [], services) - done; return typed(+Math.max(0.1, painted > 0.05 ? painted : ha - done).toFixed(1)); };
  const [campo, setCampo] = useState(first && able.some((f) => f.id === first) ? first : ''), [amount, setAmount] = useState(''), [area, setArea] = useState(() => (first ? guess(first) : '')), [day, setDay] = useState(today), [done, setDone] = useState(!!first), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [removing, setRemoving] = useState<Load | null>(null), [silo, setSilo] = useState('');
  const { busy, error, act } = useAction(async () => { await Promise.all([reload(), tanks.load()]); });
  const field = able.find((f) => f.id === campo), crop = campo ? cropOf(campo) : undefined, unit = unitOf(crop), ha = field ? hectares(field.geometry) : 0, q = parseNum(amount), a = parseNum(area), before = entered(campo);
  const able2 = tanks.list.filter((t) => t.origem === 'manual' && (t.tipo === 'colheita' || t.tipo === 'beneficiamento')), into = able2.find((t) => t.id === silo), k = kiloOf(unit), kg = into && k && q ? q * k : 0, room = into ? Number(into.capacidade) - fillOf(into, tanks.stock).amount : 0;
  const wrong = !field ? 'Escolha o talhão.' : !((q ?? 0) > 0) ? 'Informe a quantidade colhida.' : !((a ?? 0) > 0) ? 'Informe quantos hectares esta entrada representa.' : a! > ha * 1.05 ? `O talhão tem ${num(ha, 1)} ha. Confira a área.` : !day || day > today() ? 'A data não pode ser no futuro.' : kg > room + 0.05 ? `No ${into!.nome} só cabem mais ${kilos(room)}. Escolha outro, ou deixe sem silo.` : '';
  const sum = before.reduce((s, l) => s + Number(l.quantidade), 0) + (q ?? 0);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      const { error: e2 } = await cloud!.rpc('colheita_lancar', { p_id: id, p: { campo, safra: data.seasonId, cultura: crop!.id, quantidade: q, unidade: unit, area: a, data: day, ordem: order && campo === first ? order : null, ...(kg > 0 && { tonel: into!.id, quilos: kg }) } });
      if (e2?.message.includes('TONEL_')) tankFail(e2);
      check(e2);
      if (done) onPlanting(campo, { status: 'Colhido', harvest: day, yield: typed(+(sum / ha).toFixed(1)) });
      onDone(`Entrada de ${num(q!)} ${unit} de ${crop!.name.toLowerCase()} registrada.`);
      setId(crypto.randomUUID()); setAmount(''); setTried(false); setCampo(''); setArea(''); setDone(false);
    });
  }
  const list = loads.filter((l) => l.safra === data.seasonId && data.fields.some((f) => f.id === l.campo)), nameOf = (l: Load) => data.fields.find((f) => f.id === l.campo)?.number;
  return (
    <Page icon="box" title="Entrada da colheita" back="Mapa" onBack={onBack}>
      <form className="os-form sheetless" onSubmit={send} noValidate>
        <fieldset><legend>O que foi colhido</legend>
          <label>Talhão<FieldSelect data={here} value={campo} label="Talhão" onChange={(c) => { setCampo(c); setArea(guess(c)); }} /></label>
          <label>Data<input type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label>Quantidade{crop && ` de ${crop.name.toLowerCase()}`} ({unit})<input inputMode="decimal" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label>Área colhida nesta entrada (ha)<input inputMode="decimal" maxLength={10} value={area} onChange={(e) => setArea(e.target.value)} /></label>
          {field && before.length > 0 && <p className="os-wide">Este talhão já teve {before.length === 1 ? 'uma entrada' : `${before.length} entradas`}, somando {num(sum - (q ?? 0))} {unit}.</p>}
          <label className="check os-wide"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />Terminou a colheita deste talhão</label>
          {able2.length > 0 && k && <label className="os-wide">Guardar em qual silo<select id="silo" value={silo} onChange={(e) => setSilo(e.target.value)}><option value="">Nenhum, só registrar a colheita</option>{able2.map((t) => <option key={t.id} value={t.id}>{t.nome}, cabem mais {kilos(Number(t.capacidade) - fillOf(t, tanks.stock).amount)}</option>)}</select></label>}
          {kg > 0 && <p className="os-wide">{num(q!)} {unit} são {kilos(kg)}, que entram no {into!.nome}.</p>}
          {done && field && <p className="os-wide">O talhão fica como colhido{sum > 0 && `, com ${num(sum / ha, 1)} ${unit} por hectare`}.</p>}
        </fieldset>
        {!able.length && <p className="warn">Nenhum talhão desta safra tem cultura. Escolha a cultura do talhão primeiro.</p>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy || !able.length}>{busy ? 'Salvando' : 'Dar entrada'}</button><button type="button" disabled={busy} onClick={onBack}>Voltar</button></div>
      </form>
      {list.length > 0 && <section><h3>Entradas</h3><ul className="os-list">{list.map((l) => <li key={l.id}><div><b>{num(Number(l.quantidade))} {l.unidade} de {data.crops.find((c) => c.id === l.cultura)?.name.toLowerCase() ?? 'cultura excluída'}</b><span>Talhão {nameOf(l)}, {br(l.data)}, {num(Number(l.area), 1)} ha, por {l.por_nome}</span></div><div className="acts"><button className="danger" disabled={busy} onClick={() => setRemoving(l)}>Excluir</button></div></li>)}</ul></section>}
      {removing && <Confirm title="Excluir esta entrada?" text={`Saem ${num(Number(removing.quantidade))} ${removing.unidade} da colheita, e do silo, se foi para um. A situação do talhão não muda.`} ok="Excluir" onClose={() => setRemoving(null)} onYes={() => act(async () => { const { error: e2 } = await cloud!.rpc('colheita_excluir', { p_id: removing.id }); if (e2?.message.includes('TONEL_FALTA')) throw new Error('Parte desta colheita já saiu do silo. Exclua a saída antes.'); check(e2); })} />}
    </Page>
  );
}
