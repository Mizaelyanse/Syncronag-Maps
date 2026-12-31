import { useState } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { tellOperators } from '../servico/alerts';
import { covers, pct, useHerdOnly, useOperators, type Service } from '../servico/store';
import { check, jobName, teamOf, type Order } from './store';

const REASONS = ['Acidente', 'Passou mal', 'Faltou', 'Mudou de serviço'];
/** Passa a ordem para outro operador: a pintura e o que já foi feito vão junto. Escolhe, confere o nome e só então passa. */
export function HandOver({ order: o, work, place, onDone, onClose }: { order: Order; work?: Service; place: string; onDone: (text: string) => Promise<void>; onClose: () => void }) {
  const list = useOperators(true), herd = useHerdOnly(true), [to, setTo] = useState(''), [why, setWhy] = useState(''), [sure, setSure] = useState(false), { busy, error, act } = useAction(async () => {});
  const now = work?.operador ?? null, from = o.funcionario_nome || teamOf(o)[0] || 'quem puder', options = (list ?? []).filter((x) => x.id !== now && !herd.includes(x.id)), name = options.find((x) => x.id === to)?.nome ?? '';
  const painted = !!work && !work.bracal && !!work.inicio_em, done = painted ? (covers(work) && work.feito > 0 ? `A pintura feita (${pct(work.feito)}) vai junto` : 'O que já foi feito vai junto') : '';
  const go = () => act(async () => {
    const { data, error: e } = await cloud!.rpc('ordem_transferir', { p_id: o.id, p_para: to, p_motivo: why.trim() });
    check(e);
    if (data) tellOperators([data as string]);
    await onDone(`OS ${o.numero} transferida para ${name}.`);
  });
  if (sure) return (
    <Modal title={`Transferir para ${name}?`} onClose={busy ? undefined : onClose}>
      <p><b>{jobName(o)}, {place}</b>, OS {o.numero}.</p>
      <p>Sai do celular de {from} e aparece no de {name}. {done && `${done}, e ele continua de onde parou.`}</p>
      {work?.status === 'andando' && <p className="warn">{from} está com este serviço em andamento agora. Ao transferir, ele para no celular dele.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy} onClick={go}>{busy ? 'Transferindo' : 'Sim, transferir'}</button><button disabled={busy} onClick={() => setSure(false)}>Voltar</button></div>
    </Modal>
  );
  return (
    <Modal title={`Transferir a OS ${o.numero}`} onClose={onClose}>
      <form className="tank-form" onSubmit={(e) => { e.preventDefault(); setSure(true); }}>
        <p>{jobName(o)}, {place}. Hoje está com <b>{from}</b>.{done && ` ${done}.`}</p>
        <label>Quem vai continuar<select id="hand-to" value={to} required onChange={(e) => setTo(e.target.value)}><option value="" disabled>{list ? 'Escolha o operador' : 'Carregando'}</option>{options.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        {list && !options.length && <p className="warn">Não há outro operador para receber. Crie o acesso em Usuários da empresa.</p>}
        <span className="os-label">Por quê (opcional)</span>
        <div className="chips" role="group" aria-label="Motivo">{REASONS.map((r) => <button type="button" key={r} aria-pressed={why === r} onClick={() => setWhy(why === r ? '' : r)}>{r}</button>)}</div>
        <div className="row"><button className="primary" disabled={!to}>Continuar</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
