import { useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction, values } from '../Access';
import { cloud } from '../cloud';
import { Icon } from '../Icon';
import { status } from './interpret';
import { br, check, latest, num, type SoilRow, type Treatment } from './store';

const KINDS: [group: string, kinds: string[]][] = [
  ['Tratamento do solo', ['Calagem', 'Gessagem', 'Adubação de plantio', 'Adubação de cobertura', 'Adubação orgânica', 'Preparo do solo']],
  ['Trato cultural', ['Plantio', 'Adubação foliar', 'Herbicida', 'Fungicida', 'Inseticida', 'Irrigação', 'Poda', 'Roçada ou capina', 'Colheita', 'Outro']],
];
const UNITS = ['kg/ha', 't/ha', 'L/ha', 'mL/ha', 'g/ha', 'mm'];
const UNIT_OF: Record<string, string> = { Calagem: 't/ha', Gessagem: 'kg/ha', 'Adubação orgânica': 't/ha', Herbicida: 'L/ha', Fungicida: 'L/ha', Inseticida: 'L/ha', 'Adubação foliar': 'L/ha', 'Irrigação': 'mm' };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** "2 t/ha, 36 t no talhão" */
const doseOf = (t: Treatment, ha: number) => (t.dose === null ? '' : `${num(t.dose)} ${t.unidade}${t.unidade.endsWith('/ha') ? `, ${num(t.dose * ha, 1)} ${t.unidade.split('/')[0]} no talhão` : ''}`);

export function TreatmentForm({ campo, title, edit, onSaved, onClose }: { campo: string; title: string; edit?: Treatment; onSaved: () => Promise<void>; onClose: () => void }) {
  const [tipo, setTipo] = useState(edit?.tipo ?? 'Calagem');
  const [unidade, setUnidade] = useState(edit?.unidade || UNIT_OF[edit?.tipo ?? 'Calagem'] || 'kg/ha');
  const { busy, error, act } = useAction(async () => {});
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const v = values(e);
    act(async () => {
      const typed = v.dose.trim(), dose = typed ? +(typed.includes(',') ? typed.replace(/\./g, '').replace(',', '.') : typed) : null;
      if (dose !== null && !(dose >= 0)) throw new Error('Confira a dose: use só números.');
      const row = { campo, tipo, data: v.data, produto: v.produto.trim(), dose, unidade: dose === null ? '' : unidade, observacao: v.observacao.trim() };
      check((edit ? await cloud!.from('solo_tratos').update(row).eq('id', edit.id) : await cloud!.from('solo_tratos').insert(row)).error);
      await onSaved();
      onClose();
    });
  }
  return (
    <Modal title={edit ? 'Corrigir registro' : `Registrar no ${title}`} onClose={busy ? undefined : onClose}>
      <form onSubmit={send} className="solo-treat">
        <label>O que foi feito<select value={tipo} onChange={(e) => { setTipo(e.target.value); if (UNIT_OF[e.target.value]) setUnidade(UNIT_OF[e.target.value]); }}>{KINDS.map(([g, list]) => <optgroup key={g} label={g}>{list.map((k) => <option key={k}>{k}</option>)}</optgroup>)}</select></label>
        <label>Quando<input type="date" name="data" defaultValue={edit?.data ?? today()} required /></label>
        <label>Produto<input name="produto" maxLength={120} defaultValue={edit?.produto} placeholder="Calcário dolomítico, NPK 04-14-08" /></label>
        <div className="solo-grid solo-lime"><label>Dose<input name="dose" inputMode="decimal" maxLength={12} defaultValue={edit?.dose != null ? String(edit.dose).replace('.', ',') : ''} /></label><label>Unidade<select value={unidade} onChange={(e) => setUnidade(e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label></div>
        <label>Observação<textarea name="observacao" rows={3} maxLength={1000} defaultValue={edit?.observacao} /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Tudo o que aconteceu com a terra do talhão, do mais novo para o mais antigo: análises e tratos juntos. */
export function History({ campo, title, ha, rows, treatments, canLog, reload, onAnalysis, limit }: { campo: string; title: string; ha: number; rows: SoilRow[]; treatments: Treatment[]; canLog: boolean; reload: () => Promise<void>; /** Abre a análise daquela data. */ onAnalysis?: (date: string) => void; limit?: number }) {
  const [form, setForm] = useState<{ edit?: Treatment } | null>(null);
  const [removing, setRemoving] = useState<Treatment | null>(null);
  const [all, setAll] = useState(false);
  const { busy, error, act } = useAction(reload);
  const dates = [...new Set(rows.filter((r) => r.campo === campo).map((r) => r.data))];
  type Line = { data: string; key: string; t?: Treatment };
  const lines: Line[] = [...dates.map((data): Line => ({ data, key: `a${data}` })), ...treatments.filter((t) => t.campo === campo).map((t): Line => ({ data: t.data, key: t.id, t }))].sort((a, b) => b.data.localeCompare(a.data) || (a.t ? 1 : 0) - (b.t ? 1 : 0));
  const shown = limit && !all ? lines.slice(0, limit) : lines;
  if (!lines.length && !canLog) return null;
  return (
    <section className="solo-history">
      <h3>Histórico do talhão</h3>
      {canLog && <button onClick={() => setForm({})}><Icon name="tool" />Registrar trato</button>}
      {lines.length ? <ol>{shown.map(({ data, key, t }) => {
        if (t) return (
          <li key={key}><i className="k-trato" /><div><b>{t.tipo}</b><span>{br(data)}{t.por_nome && `, ${t.por_nome}`}</span>{(t.produto || t.dose !== null) && <p>{[t.produto, doseOf(t, ha)].filter(Boolean).join(': ')}</p>}{t.observacao && <p>{t.observacao}</p>}</div>
            {canLog && <div className="acts"><button disabled={busy} onClick={() => setForm({ edit: t })}>Corrigir</button><button className="danger" disabled={busy} onClick={() => setRemoving(t)}>Excluir</button></div>}</li>
        );
        const l = latest(rows, campo, data)!, s = status(l.main);
        return <li key={key}><i className={`k-solo v-${s.tone}`} /><div><b>Análise de solo</b><span>{br(data)}{l.laboratorio.trim() && `, ${l.laboratorio.trim()}`}</span><p>{s.title}. {s.text}</p></div>{onAnalysis && <div className="acts"><button onClick={() => onAnalysis(data)}>Ver</button></div>}</li>;
      })}</ol> : <p className="solo-soft">Nada registrado ainda. Anote calagem, adubação, pulverização e os outros tratos.</p>}
      {!!limit && lines.length > limit && <button className="from" onClick={() => setAll(!all)}>{all ? 'Mostrar menos' : `Ver os ${lines.length} registros`}</button>}
      {error && <p className="warn" role="alert">{error}</p>}
      {form && <TreatmentForm campo={campo} title={title} edit={form.edit} onSaved={reload} onClose={() => setForm(null)} />}
      {removing && <Confirm title="Excluir este registro?" text={`${removing.tipo}, de ${br(removing.data)}. Não dá para desfazer.`} ok="Excluir" onYes={() => act(async () => check((await cloud!.from('solo_tratos').delete().eq('id', removing.id)).error))} onClose={() => setRemoving(null)} />}
    </section>
  );
}
