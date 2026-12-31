import { Failed } from '../Failed';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import type { User } from '../session';
import { br, num } from '../solo/store';
import { KindArt } from '../servico/Kinds';
import { covers, HAND_COLOR, handsOn, kindOf, pct, quietFor, quietText, type Service } from '../servico/store';
import { Flags, useFuel } from './Fuel';
import { UsedLines, usedOf } from '../lista/ProductsUsed';
import { check, FUEL, jobName, MEDICINE, days, firsts, parseNum, span, beforeOf, teamOf, today, useSetup, type Order, type Setup } from './store';
import { farmDate } from '../zone';

type Props = { order: Order; /** Como se chama o talhão. */ field: string; /** A pintura desta ordem. */ work?: Service; /** Plantio de cultura perene: quantas mudas cabem no talhão, pelas linhas. Zero: o talhão não tem linhas. */ fits?: number; onDone: (text: string) => Promise<void>; onClose: () => void };

/** Segunda etapa da ordem: a chefia confere o que foi feito e põe só a data e o horímetro finais. */
export function CloseOrder({ user, ...p }: Props & { user: User }) {
  const { setup, failed, load } = useSetup(user);
  return <Modal title={`Finalizar a OS ${p.order.numero}`} onClose={p.onClose}>{setup ? <Body {...p} setup={setup} /> : failed ? <><Failed onRetry={load} /><div className="row"><button onClick={p.onClose}>Voltar</button></div></> : <p>Carregando.</p>}</Modal>;
}

function Body({ order: o, field, work, fits, setup, onDone, onClose }: Props & { setup: Setup }) {
  // o operador pode ter começado antes do dia programado
  const began = work?.inicio_em ? farmDate(work.inicio_em) : '';
  // conta no dia em que o operador disse que terminou, e não no dia em que foi conferido
  const ended = work?.terminou_em ? farmDate(work.terminou_em) : '';
  const [end, setEnd] = useState(ended || (work?.bracal && began ? began : today())), [meter, setMeter] = useState(''), [worked, setWorked] = useState(''), [tried, setTried] = useState(false), [plants, setPlants] = useState(fits ? String(fits) : ''), many = parseNum(plants);
  /** Cronograma com horário: as horas já conferidas, sem o almoço. */
  const [timed, setTimed] = useState<number | null>(null);
  useEffect(() => { if (!o.por_dia && o.hor_inicial === null && work && !work.bracal) cloud!.rpc('horas_da_ordem', { p_ordem: o.id }).then(({ data }) => { if (typeof data === 'number' && data > 0) { setTimed(data); setWorked((v) => v || num(data, 1)); } }); }, [o.id]);
  const { busy, error, act } = useAction(async () => {});
  // feito antes do dia sem tocar em iniciar: vale a data em que terminou
  const start = began ? (began < o.data ? began : o.data) : end && end < o.data ? end : o.data;
  const machine = setup.machines.find((m) => m.id === o.maquina), byMeter = o.hor_inicial !== null, last = parseNum(meter);
  const run = byMeter ? (last === null ? null : last - o.hor_inicial!) : parseNum(worked), fuel = useFuel(setup.items, setup.barrels, o)(machine, byMeter ? run : null);
  /** Da Lista: por dia, sem hora. O horímetro é opcional, e o produto que faltou entra aqui. */
  const daily = !!o.por_dia, [used, setUsed] = useState([{ item: '', total: '' }]), needs = daily && !!o.falta_produto, products = usedOf(used);
  const wrong = needs && (!products.length || products.length < used.length) ? 'Informe o produto e a quantidade usada.' : !end ? 'Escolha a data final.' : end < start ? `A data final não pode ser antes do início, que foi em ${br(start)}.` : end > today() ? 'A data final não pode ser no futuro.'
    : daily && (byMeter ? !meter.trim() : !worked.trim()) ? '' : run === null || Number.isNaN(run) ? (byMeter ? 'Preencha o horímetro final.' : 'Informe quantas horas foram trabalhadas.') : run < 0 ? 'O horímetro final não pode ser menor que o inicial.' : run > 5000 ? 'São horas demais. Confira o número.' : fuel.wrong, wrongPlants = fits !== undefined && many !== null && !(Number.isInteger(many) && many > 0 && many <= 2e7);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong || wrongPlants) return;
    act(async () => {
      check((await cloud!.rpc('ordem_fechar', { p_id: o.id, p: { data_final: end, ...(daily && last === null ? {} : { hor_final: byMeter ? last : null }), horas: byMeter ? null : run, ...fuel.send, ...(needs && { produtos: products }) } })).error);
      if (fits !== undefined && many) await cloud!.rpc('mudas_informar', { p_ordem: o.id, p_quantidade: many });
      await onDone(`OS ${o.numero} finalizada.`);
    });
  }
  return (
    <form className="os-close" onSubmit={send} noValidate>
      {work && quietFor(work) > 0 && <p className="warn">O celular do operador está {quietText(quietFor(work))}. Pode finalizar: a pintura que faltar entra sozinha quando o sinal voltar.</p>}
      <p>{field}, {jobName(o).toLowerCase()}, com {teamOf(o).join(', ')}{beforeOf(o).length > 0 && ` (antes ${beforeOf(o).join(', ')})`}. {began && !work?.bracal ? `Começou em ${br(start)}.` : `Programada para ${br(o.data)}.`}</p>
      {work && <p className="os-work"><KindArt kind={work.tipo} hand={work.bracal} color={work.bracal ? HAND_COLOR : kindOf(work.tipo).color} /><span>{work.bracal ? (work.feito >= 100 ? `${work.pediu ?? 'O operador'} terminou em ${br(ended || began)}. Confira e finalize.` : `${handsOn(work).length ? `${firsts(handsOn(work).map((x) => x.nome))} ${handsOn(work).length > 1 ? 'ainda estão' : 'ainda está'} fazendo.` : 'Ninguém disse que terminou ainda.'} Finalizar tira o serviço do cronograma deles.`) : work.status === 'programado' ? 'O operador não iniciou. O serviço sai da lista dele.' : `${covers(work) ? `Pintura ${pct(work.feito)} feita.` : 'O operador executou.'} ${work.status === 'andando' ? 'O operador ainda está trabalhando: finalizar encerra para ele.' : 'Ela fica guardada como está.'}`}</span></p>}
      <label>Data final<input type="date" min={began ? start : undefined} max={today()} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      {byMeter ? <label>Horímetro final{daily && ' (opcional)'}<input inputMode="decimal" maxLength={10} value={meter} placeholder={`Começou em ${num(o.hor_inicial!, 1)}`} onChange={(e) => setMeter(e.target.value)} /></label>
        : daily ? <p className="solo-soft">Serviço da Lista: conta por dia, sem hora.</p> : <label>Horas trabalhadas{o.equipe?.length ? ' (de cada pessoa)' : ''}<input inputMode="decimal" maxLength={8} value={worked} onChange={(e) => setWorked(e.target.value)} />{timed !== null && <small>{num(timed, 1)} h pelas horas conferidas, sem o almoço.</small>}</label>}
      {(run ?? 0) > 0 && end >= start && <p className="os-total"><b>{span(run!)}</b> de trabalho em {days(start, end)}{fuel.guess !== null && fuel.gasto !== null && `, com ${num(fuel.gasto, 1)} L de diesel`}.</p>}
      {(run ?? 0) > 24 * (Date.parse(end) - Date.parse(start) + 864e5) / 864e5 && <p className="warn">São mais horas do que cabem nesses dias. Confira o horímetro e as datas.</p>}
      {fuel.fields && <details><summary>Diesel e abastecimento (opcional)</summary><div className="os-fuel">{fuel.fields}</div></details>}
      {needs && <fieldset className="os-products"><legend>Falta o produto</legend><UsedLines list={setup.items.filter((i) => i.ativo && i.categoria !== FUEL && i.categoria !== MEDICINE)} value={used} onChange={setUsed} /></fieldset>}
      {fits !== undefined && <label>Mudas plantadas<input inputMode="numeric" maxLength={12} value={plants} onChange={(e) => setPlants(e.target.value)} /><small>{fits ? `Pelas linhas, cabem ${fits.toLocaleString('pt-BR')}. Corrija se plantou outra quantidade.` : 'Fica guardado na ficha e na pasta do talhão.'}</small></label>}
      {tried && wrongPlants && <p className="warn" role="alert">Confira a quantidade de mudas.</p>}
      <Flags list={run !== null ? fuel.flagged : []} />
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Finalizando' : 'Finalizar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  );
}
