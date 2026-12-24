import { useState, type FormEvent } from 'react';
import { Modal, useAction, values } from '../Access';
import { FieldSelect } from '../solo/Review';
import type { Data } from '../types';
import { clock, SERVICES, span, hours, today, type Draft, type Order, type Orders } from './store';

const UNITS = ['kg/ha', 't/ha', 'L/ha', 'mL/ha', 'g/ha', 'mm'];

/** Registrar uma OS: talhão, serviço, data e horário. O número sai do servidor. */
export function OrderForm({ data, orders, field, edit, onDone, onClose }: { data: Data; orders: Orders; field?: string; edit?: Order; onDone: (text: string) => void; onClose: () => void }) {
  const [campo, setCampo] = useState(edit?.campo ?? field ?? '');
  const [tipo, setTipo] = useState(edit?.tipo ?? '');
  const [inicio, setInicio] = useState(edit?.inicio?.slice(0, 5) ?? '');
  const [fim, setFim] = useState(edit?.fim?.slice(0, 5) ?? '');
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const known = SERVICES.some(([, l]) => l.includes(tipo)), time = hours({ inicio, fim });
  function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTried(true);
    if (!campo || !tipo) return;
    const v = values(e);
    act(async () => {
      const typed = v.dose.trim(), dose = typed ? +(typed.includes(',') ? typed.replace(/\./g, '').replace(',', '.') : typed) : null;
      if (dose !== null && !(dose >= 0)) throw new Error('Confira a dose: use só números.');
      const d: Draft = { campo, tipo, data: v.data, inicio: inicio || null, fim: fim || null, produto: v.produto.trim(), dose, unidade: dose === null ? '' : v.unidade, observacao: v.observacao.trim() };
      if (edit) { await orders.change(edit.id, d); onDone(`OS ${edit.numero} corrigida.`); } else {
        const numero = await orders.create(d);
        onDone(numero ? `OS ${numero} registrada.` : 'Sem internet. A OS está guardada neste aparelho e vai sozinha quando o sinal voltar.');
      }
      onClose();
    });
  }
  return (
    <Modal title={edit ? `Corrigir a OS ${edit.numero}` : 'Registrar OS'} onClose={busy ? undefined : onClose}>
      <form onSubmit={send} className="os-form" noValidate={false}>
        <label className={tried && !campo ? 'missing' : ''}>Talhão<FieldSelect data={data} value={campo} label="Talhão" onChange={setCampo} /></label>
        <label className={tried && !tipo ? 'missing' : ''}>Serviço<select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="" disabled>Escolha o serviço</option>{tipo && !known && <option>{tipo}</option>}{SERVICES.map(([g, list]) => <optgroup key={g} label={g}>{list.map((s) => <option key={s}>{s}</option>)}</optgroup>)}</select></label>
        <label>Data<input type="date" name="data" defaultValue={edit?.data ?? today()} max={today()} required /></label>
        <div className="os-time">
          <label>Início<input type="time" value={inicio} required={!edit} onChange={(e) => setInicio(e.target.value)} /></label>
          <label>Fim<input type="time" value={fim} required={!edit} onChange={(e) => setFim(e.target.value)} /></label>
          {!edit && <button type="button" onClick={() => (inicio ? setFim(clock()) : setInicio(clock()))}>Agora</button>}
        </div>
        {time > 0 && <p>{span(time)} de serviço{fim < inicio && ', virando a noite'}.</p>}
        <details open={!!edit && !!(edit.produto || edit.dose !== null)}><summary>Produto e dose, se teve</summary>
          <label>Produto<input name="produto" maxLength={120} defaultValue={edit?.produto} placeholder="Calcário, NPK, herbicida" /></label>
          <div className="os-time"><label>Dose<input name="dose" inputMode="decimal" maxLength={12} defaultValue={edit?.dose != null ? String(edit.dose).replace('.', ',') : ''} /></label><label>Unidade<select name="unidade" defaultValue={edit?.unidade || 'L/ha'}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></label></div>
        </details>
        <label>Observação{tipo === 'Outro serviço' ? '' : ' (opcional)'}<textarea name="observacao" rows={2} maxLength={1000} defaultValue={edit?.observacao} required={tipo === 'Outro serviço'} placeholder={tipo === 'Outro serviço' ? 'Diga qual foi o serviço' : undefined} /></label>
        {tried && (!campo || !tipo) && <p className="warn" role="alert">{!campo ? 'Escolha o talhão.' : 'Escolha o serviço.'}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : edit ? 'Salvar' : 'Registrar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
