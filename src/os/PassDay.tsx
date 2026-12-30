import { useState } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { REASONS } from '../servico/situation';
import type { Service } from '../servico/store';
import { br } from '../solo/store';
import { check, plus, teamOf, today, type Order } from './store';

/** O que não terminou vai para outro dia inteiro: número, pessoa, máquina, produtos e a pintura já feita. */
export function PassDay({ order: o, place, work, onDone, onClose }: { order: Order; place: string; work?: Service; onDone: (text: string) => Promise<void>; onClose: () => void }) {
  const now = today(), next = plus(now, 1), [day, setDay] = useState(o.data > now ? plus(o.data, 1) : next), [why, setWhy] = useState(REASONS.find((r) => r === work?.parou_motivo) ?? work?.parou_motivo ?? ''), { busy, error, act } = useAction(async () => {});
  const quick: [string, string][] = [['Hoje', now], ['Amanhã', next], ['Depois de amanhã', plus(now, 2)]], times = o.mudancas?.length ?? 0;
  return (
    <Modal title={`Passar a OS ${o.numero} para outra data`} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={(e) => { e.preventDefault(); act(async () => { check((await cloud!.rpc('ordem_passar', { p_id: o.id, p_dia: day, p_motivo: why.trim() || null })).error); await onDone(`OS ${o.numero} passou para ${br(day)}.`); }); }}>
        <p>{o.tipo}, {place}, com {teamOf(o).join(', ')}. Está para {br(o.data)}. Vai inteira{work?.inicio_em && !work.bracal ? ', com a pintura já feita' : ''}, e o custo não dobra.</p>
        {times >= 2 && <p className="warn">Este serviço já mudou de dia {times} vezes. Vale a pena ver o que está segurando.</p>}
        <div className="chips" role="group" aria-label="Dia">{quick.filter(([, d]) => d !== o.data).map(([name, d]) => <button type="button" key={d} aria-pressed={day === d} onClick={() => setDay(d)}>{name}</button>)}</div>
        <label>Para o dia<input id="pass-day" type="date" min={now} max={plus(now, 60)} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <span className="os-label">Por quê (opcional)</span>
        <div className="chips" role="group" aria-label="Motivo">{REASONS.map((r) => <button type="button" key={r} aria-pressed={why === r} onClick={() => setWhy(why === r ? '' : r)}>{r}</button>)}</div>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy || !day || day === o.data || day < now}>{busy ? 'Passando' : 'Passar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
