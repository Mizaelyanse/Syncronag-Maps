import { useState, type FormEvent } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import type { User } from '../session';
import { br, num } from '../solo/store';
import { KindArt } from '../servico/Kinds';
import { kindOf, pct, type Service } from '../servico/store';
import { Flags, useFuel } from './Fuel';
import { check, days, parseNum, span, today, useSetup, type Order, type Setup } from './store';

type Props = { order: Order; /** Como se chama o talhão. */ field: string; /** A pintura desta ordem. */ work?: Service; onDone: (text: string) => Promise<void>; onClose: () => void };

/** Segunda etapa da ordem: o administrador confere o que foi feito e põe só a data e o horímetro finais. */
export function CloseOrder({ user, ...p }: Props & { user: User }) {
  const { setup, failed } = useSetup(user);
  return <Modal title={`Fechar a OS ${p.order.numero}`} onClose={p.onClose}>{setup ? <Body {...p} setup={setup} /> : failed ? <><p className="warn">Não consegui carregar. Verifique a internet.</p><div className="row"><button onClick={p.onClose}>Voltar</button></div></> : <p>Carregando.</p>}</Modal>;
}

function Body({ order: o, field, work, setup, onDone, onClose }: Props & { setup: Setup }) {
  const [end, setEnd] = useState(today() < o.data ? '' : today()), [meter, setMeter] = useState(''), [worked, setWorked] = useState(''), [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const machine = setup.machines.find((m) => m.id === o.maquina), byMeter = o.hor_inicial !== null, last = parseNum(meter);
  const run = byMeter ? (last === null ? null : last - o.hor_inicial!) : parseNum(worked), fuel = useFuel(setup.items, o)(machine, byMeter ? run : null);
  const wrong = !end ? 'Escolha a data final.' : end < o.data ? `A data final não pode ser antes do início, que foi em ${br(o.data)}.` : end > today() ? 'A data final não pode ser no futuro.'
    : run === null || Number.isNaN(run) ? (byMeter ? 'Preencha o horímetro final.' : 'Informe quantas horas foram trabalhadas.') : run < 0 ? 'O horímetro final não pode ser menor que o inicial.' : run > 5000 ? 'São horas demais. Confira o número.' : fuel.wrong;
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      check((await cloud!.rpc('ordem_fechar', { p_id: o.id, p: { data_final: end, hor_final: byMeter ? last : null, horas: byMeter ? null : run, ...fuel.send } })).error);
      await onDone(`OS ${o.numero} fechada.`);
    });
  }
  return (
    <form className="os-close" onSubmit={send} noValidate>
      <p>{field}, {o.tipo.toLowerCase()}, com {o.funcionario_nome}. Começou em {br(o.data)}.</p>
      {work && <p className="os-work"><KindArt kind={work.tipo} color={kindOf(work.tipo).color} /><span>{work.status === 'programado' ? 'O operador não iniciou. O serviço sai da lista dele.' : `Pintura ${pct(work.feito)} feita. ${work.status === 'andando' ? 'O operador ainda está trabalhando: fechar encerra para ele.' : 'Ela fica guardada como está.'}`}</span></p>}
      <label>Data final<input type="date" min={o.data} max={today()} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      {byMeter ? <label>Horímetro final<input inputMode="decimal" maxLength={10} value={meter} placeholder={`Começou em ${num(o.hor_inicial!, 1)}`} onChange={(e) => setMeter(e.target.value)} /></label>
        : <label>Horas trabalhadas<input inputMode="decimal" maxLength={8} value={worked} onChange={(e) => setWorked(e.target.value)} /></label>}
      {(run ?? 0) > 0 && end >= o.data && <p className="os-total"><b>{span(run!)}</b> de trabalho em {days(o.data, end)}{fuel.guess !== null && fuel.gasto !== null && `, com ${num(fuel.gasto, 1)} L de diesel`}.</p>}
      {(run ?? 0) > 24 * (Date.parse(end) - Date.parse(o.data) + 864e5) / 864e5 && <p className="warn">São mais horas do que cabem nesses dias. Confira o horímetro e as datas.</p>}
      {fuel.fields && <details><summary>Diesel e abastecimento (opcional)</summary><div className="os-fuel">{fuel.fields}</div></details>}
      <Flags list={run !== null ? fuel.flagged : []} />
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Fechando' : 'Fechar OS'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  );
}
