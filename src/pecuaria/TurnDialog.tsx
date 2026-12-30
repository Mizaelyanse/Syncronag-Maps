import { useState } from 'react';
import { Modal, useAction } from '../Access';
import { holdsAnimals, placeTitle } from '../placeTypes';
import type { Place } from '../types';
import { launch } from './outbox';
import { animalTitle, countHeads, groupsAt, heads, herdFail, type Animal, type Group, type Herd, type Turn } from './store';

const NOWHERE = 'sem-lugar', keyOf = (g: Group) => g.lot?.id ?? 'soltos';
type Choice = { ids: string[]; loose: number };
/** Giro: escolhe de onde, para onde e quantos. Os de número entram na ordem, e dá para trocar quais. */
export function TurnDialog({ herd, pen, places, from: first, who, onDone, onClose }: { herd: Herd; pen: string; places: Place[]; /** Área de onde saem. */ from?: string | null; /** Veio da ficha dele: já entra escolhido. */ who?: Animal; onDone: (t: Turn, text: string) => void; onClose: () => void }) {
  const areas = places.filter((p) => p.farmId === pen && holdsAnimals(p)), n = countHeads(pen, herd.animals, herd.lots), lost = n.total - [...n.area.entries()].filter(([k]) => areas.some((a) => a.id === k)).reduce((s, [, q]) => s + q, 0);
  const starts = areas.filter((a) => n.area.get(a.id)), [from, setFrom] = useState(first && n.area.get(first) ? first : first === null && lost ? NOWHERE : starts[0]?.id ?? (lost ? NOWHERE : '')), [to, setTo] = useState(''), [picked, setPicked] = useState<Record<string, Choice>>(() => (who ? { [who.lote ?? 'soltos']: { ids: [who.id], loose: 0 } } : {})), [id] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), { busy, error, act } = useAction(herd.load);
  const groups = from ? groupsAt(pen, from === NOWHERE ? null : from, herd.animals, herd.lots) : [], of = (g: Group): Choice => { const c = picked[keyOf(g)]; return c ? { ids: c.ids.filter((x) => g.animals.some((a) => a.id === x)), loose: Math.min(c.loose, g.loose) } : { ids: [], loose: 0 }; }, size = (g: Group) => g.animals.length + g.loose, many = (g: Group) => { const c = of(g); return c.ids.length + c.loose; };
  const total = groups.reduce((s, g) => s + many(g), 0), target = areas.find((a) => a.id === to), name = (x: string) => { const p = areas.find((a) => a.id === x); return p ? placeTitle(p) : 'sem lugar definido'; }, after = (n.area.get(to) ?? 0) + total, put = (g: Group, c: Choice) => setPicked({ ...picked, [keyOf(g)]: c });
  const amount = (g: Group, q: number) => { const k = Math.max(0, Math.min(size(g), Math.floor(q) || 0)), ids = g.animals.slice(0, k).map((a) => a.id); put(g, { ids, loose: k - ids.length }); };
  const wrong = !to ? 'Escolha para onde vão.' : !total ? 'Informe quantos animais vão.' : '';
  function send() {
    setTried(true);
    if (wrong) return;
    act(async () => {
      const de = from === NOWHERE ? null : from;
      const r = await launch({ id, name: 'pecuaria_girar', text: `Giro, ${heads(total)} para ${name(to)}`, args: { p_curral: pen, p_de: de, p_para: to, p_animais: groups.flatMap((g) => of(g).ids), p_cabecas: Object.fromEntries(groups.filter((g) => g.lot && of(g).loose).map((g) => [g.lot!.id, of(g).loose])) } });
      herdFail(r.error);
      onClose(); onDone({ id, curral: pen, de, para: to, quantidade: total }, r.kept ? 'Giro guardado neste celular. Vai sozinho quando o sinal voltar.' : `${total === 1 ? '1 animal foi' : `${total} animais foram`} para ${name(to)}.`);
    });
  }
  const pickArea = (label: string, value: string, list: [string, string, string][], set: (v: string) => void) => <><span className="os-label">{label}</span><div className="herd-pick" role="group" aria-label={label}>{list.map(([k, t, hint]) => <button type="button" key={k} aria-pressed={value === k} onClick={() => set(k)}>{t}<small>{hint}</small></button>)}</div></>;
  return (
    <Modal title="Girar animais" onClose={busy ? undefined : onClose}>
      {areas.length < 2 ? <><p>Para girar, o curral precisa de pelo menos dois lugares. O Escritório cria só com o nome, ou desenha no mapa.</p><div className="row"><button onClick={onClose}>Fechar</button></div></> : !from ? <><p>Nenhum animal neste curral ainda. Cadastre os animais ou um lote antes.</p><div className="row"><button onClick={onClose}>Fechar</button></div></> :
        <form className="tank-form herd-form turn" noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>
          {pickArea('De onde saem', from, [...starts.map((a): [string, string, string] => [a.id, placeTitle(a), heads(n.area.get(a.id)!)]), ...(lost > 0 ? [[NOWHERE, 'Sem lugar', heads(lost)] as [string, string, string]] : [])], (v) => { setFrom(v); setPicked({}); if (v === to) setTo(''); })}
          {pickArea('Para onde vão', to, areas.filter((a) => a.id !== from).map((a) => [a.id, placeTitle(a), a.cabe ? `${n.area.get(a.id) ?? 0} de ${a.cabe}` : heads(n.area.get(a.id) ?? 0)]), setTo)}
          <span className="os-label">Quantos</span>
          {groups.map((g) => { const c = of(g); return <div key={keyOf(g)} className="turn-group"><div><b>{g.lot?.nome ?? 'Sem lote'}</b><small>{heads(size(g))} aqui</small></div>
            <div className="turn-qty"><button type="button" aria-label={`Menos em ${g.lot?.nome ?? 'sem lote'}`} disabled={!many(g)} onClick={() => amount(g, many(g) - 1)}>−</button><input inputMode="numeric" maxLength={6} aria-label={`Quantos de ${g.lot?.nome ?? 'sem lote'}`} value={many(g) || ''} placeholder="0" onChange={(e) => amount(g, Number(e.target.value.replace(/\D/g, '')))} /><button type="button" aria-label={`Mais em ${g.lot?.nome ?? 'sem lote'}`} disabled={many(g) >= size(g)} onClick={() => amount(g, many(g) + 1)}>+</button><button type="button" onClick={() => amount(g, size(g))}>Todos</button></div>
            {g.animals.length > 0 && <details><summary>Escolher pelo número{c.ids.length > 0 && ` (${c.ids.length})`}</summary><div className="chips">{g.animals.map((a) => { const on = c.ids.includes(a.id); return <button type="button" key={a.id} aria-pressed={on} onClick={() => put(g, { ...c, ids: on ? c.ids.filter((x) => x !== a.id) : [...c.ids, a.id] })}>{animalTitle(a)}</button>; })}</div></details>}</div>; })}
          {target && total > 0 && <p className={target.cabe && after > target.cabe ? 'warn' : 'turn-sum'}>{name(from)}: ficam {(from === NOWHERE ? lost : n.area.get(from) ?? 0) - total}. {name(to)}: {after}{target.cabe ? ` de ${target.cabe}${after > target.cabe ? ', acima do que cabe' : ''}` : ''}.</p>}
          {tried && wrong && <p className="warn" role="alert">{wrong}</p>}{error && <p className="warn" role="alert">{error}</p>}
          <div className="row"><button className="primary" disabled={busy}>{busy ? 'Enviando' : total ? `Girar ${heads(total)}` : 'Girar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
        </form>}
    </Modal>
  );
}
