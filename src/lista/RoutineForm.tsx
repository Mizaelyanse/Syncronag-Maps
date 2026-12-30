import { useState } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { check } from '../os/store';
import { useOperators } from '../servico/store';
import { everyDay, WEEK, type Routine, type Routines } from './store';

/** Serviço que volta sozinho, como ovos e trato. Um toque em Feito, sem hora. */
export function RoutineForm({ edit, onSaved, onClose }: { edit?: Routine; onSaved: (text: string) => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => edit?.id ?? crypto.randomUUID()), [nome, setNome] = useState(edit?.nome ?? ''), [local, setLocal] = useState(edit?.local ?? ''), [dias, setDias] = useState(edit?.dias ?? [0, 1, 2, 3, 4, 5, 6]), [who, setWho] = useState((edit?.pessoas ?? []).map((p) => p.id)), [tried, setTried] = useState(false);
  const people = useOperators(true), { busy, error, act } = useAction(async () => {}), missing = nome.trim().length < 2 ? 'Escreva o serviço.' : !dias.length ? 'Escolha pelo menos um dia.' : '';
  const save = (ativa: boolean) => act(async () => { check((await cloud!.rpc('rotina_salvar', { p_id: id, p: { nome: nome.trim(), local: local.trim() || null, campo: null, dias, pessoas: who, prioridade: null, ativa } })).error); await onSaved(ativa ? `Rotina ${nome.trim()} na lista.` : `Rotina ${nome.trim()} encerrada. O que já foi feito continua guardado.`); });
  return (
    <Modal title={edit ? 'Mudar a rotina' : 'Nova rotina'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!missing) save(true); }}>
        <label>O que fazer<input id="routine-name" value={nome} maxLength={60} placeholder="Recolher os ovos" onChange={(e) => setNome(e.target.value)} /></label>
        <label>Onde (opcional)<input value={local} maxLength={60} placeholder="Granja" onChange={(e) => setLocal(e.target.value)} /></label>
        <span className="os-label">Em que dias: {everyDay({ dias })}</span>
        <div className="chips" role="group" aria-label="Dias">{WEEK.map((d, i) => <button type="button" key={d} aria-pressed={dias.includes(i)} onClick={() => setDias(dias.includes(i) ? dias.filter((x) => x !== i) : [...dias, i])}>{d}</button>)}</div>
        <span className="os-label">Para quem</span>
        <div className="chips" role="group" aria-label="Para quem"><button type="button" aria-pressed={!who.length} onClick={() => setWho([])}>Quem puder</button>{(people ?? []).map((p) => <button type="button" key={p.id} aria-pressed={who.includes(p.id)} onClick={() => setWho(who.includes(p.id) ? who.filter((x) => x !== p.id) : [...who, p.id])}>{p.nome}</button>)}</div>
        {tried && missing && <p className="warn" role="alert">{missing}</p>}{error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar rotina'}</button>{edit && <button type="button" className="danger" disabled={busy} onClick={() => save(false)}>Encerrar rotina</button>}<button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** As rotinas de hoje, para o Escritório e a chefia: o que já foi feito e o que falta. */
export function RoutineList({ routines, day, onEdit, onNew }: { routines: Routines; day: string; onEdit: (r: Routine) => void; onNew: () => void }) {
  const live = routines.list.filter((r) => r.ativa);
  return <section className="routines"><div className="solo-title"><h3>Rotina</h3><button onClick={onNew}>Nova rotina</button></div>
    {live.length ? <ul>{live.map((r) => { const m = routines.marks.find((x) => x.rotina === r.id && x.dia === day), due = r.dias.includes(new Date(`${day}T12:00`).getDay()); return <li key={r.id}><div><b>{r.nome}</b><span>{[r.local, everyDay(r), r.pessoas?.length ? r.pessoas.map((p) => p.nome.split(' ')[0]).join(', ') : 'quem puder'].filter(Boolean).join(', ')}</span></div><em className={m?.feita ? 'ok' : ''}>{!due ? 'Hoje não tem' : m?.feita ? `Feito por ${m.por_nome?.split(' ')[0] ?? 'alguém'}` : 'Falta fazer'}</em><button onClick={() => onEdit(r)}>Mudar</button></li>; })}</ul> : <p className="solo-soft">O que se repete todo dia, como ovos e trato, entra aqui uma vez só e volta sozinho.</p>}
  </section>;
}
