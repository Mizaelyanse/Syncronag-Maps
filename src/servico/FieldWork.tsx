import { useState } from 'react';
import { Confirm, useAction } from '../Access';
import { Page } from '../os/Page';
import { days, hours, span, type Order } from '../os/store';
import type { Crop } from '../types';
import { KindArt } from './Kinds';
import { covers, doneIn, titleOf, pct, call, colorOf, daysOf, isOpen, KINDS, stateOf, type Service, type Services, type Working } from './store';

/** Encerrar, reabrir e excluir, iguais em todo lugar. Só a chefia e o Escritório têm. */
export function Manage({ s, services, number }: { s: Service; services: Services; number: string }) {
  const [asking, setAsking] = useState<'end' | 'drop' | null>(null);
  const { busy, error, act } = useAction(services.load), order = services.orderOf?.(s);
  const end = (done: boolean) => act(() => call('servico_encerrar', { p_id: s.id, p_feito: done }), 'Serviço encerrado. Está na pasta do talhão.');
  return <>
    {order?.aberta && services.closeOrder ? <button className="primary" disabled={busy} onClick={() => services.closeOrder!(order)}>Finalizar</button> : isOpen(s) ? <button disabled={busy} onClick={() => setAsking('end')}>Encerrar</button> : <button disabled={busy} onClick={() => end(false)}>Reabrir</button>}
    <button className="danger" disabled={busy} onClick={() => setAsking('drop')}>Excluir</button>
    {error && <p className="warn" role="alert">{error}</p>}
    {asking === 'end' && <Confirm title={`Encerrar ${titleOf(s).toLowerCase()} do talhão ${number}?`} text={`Sai da lista do operador${covers(s) ? `, com ${pct(s.feito)} feito` : ''}. A pintura fica guardada no talhão, em Serviços, e dá para reabrir.`} ok="Encerrar" onYes={() => end(true)} onClose={() => setAsking(null)} />}
    {asking === 'drop' && <Confirm title={`Excluir ${titleOf(s).toLowerCase()} do talhão ${number}?`} text={s.feito ? `${covers(s) ? `A pintura, com ${pct(s.feito)} feito,` : 'O registro do que foi feito'} é apagad${covers(s) ? 'a' : 'o'} e não entra no histórico. Para guardar, use Encerrar.` : 'Sai da lista do operador.'} ok="Excluir" onYes={() => act(() => call('servico_excluir', { p_id: s.id }), 'Serviço excluído.')} onClose={() => setAsking(null)} />}
  </>;
}

/** A ordem que mandou o serviço, em uma linha. */
const summary = (o?: Order) => (o ? <><br />{[`OS ${o.numero}`, o.funcionario_nome, [o.maquina_nome, o.implemento_nome].filter(Boolean).join(' com '), o.aberta ? 'falta finalizar' : `${span(hours(o))}${o.data_final ? ` em ${days(o.data, o.data_final)}` : ''}`].filter(Boolean).join(', ')}</> : null);

/** Os serviços em aberto do talhão tocado, com os controles à mão. */
export function OpenWork({ list, services, crops, working, number }: { list: Service[]; services: Services; crops: Crop[]; working: Working | null; number: string }) {
  return <>{list.map((s) => (
    <div key={s.id} className="sv-line">
      <div><KindArt kind={s.tipo} hand={s.bracal} color={colorOf(s, crops)} /><span>{titleOf(s)}, {stateOf(s).toLowerCase()}</span><b>{s.status === 'programado' ? '' : doneIn(s, working?.service.id === s.id ? working.percent : s.feito)}</b></div>
      {services.manage && <div className="row"><Manage s={s} services={services} number={number} />{s.ruas && services.streets && <button onClick={() => services.streets!(s)}>Ver as ruas</button>}</div>}
    </div>
  ))}</>;
}

/** Pasta Serviços do talhão: tudo o que foi feito na safra, por tipo. Tocar em um pinta o mapa como ficou. */
export function PastWork({ list, services, crops, title, season, number, onSee, onBack }: { list: Service[]; services: Services; crops: Crop[]; title: string; season: string; number: string; onSee: (s: Service) => Promise<void>; onBack: () => void }) {
  const { busy, error, act } = useAction(async () => {});
  return (
    <Page icon="pin" title="Serviços" back="Voltar" onBack={onBack}>
      <h2>{title}</h2><p className="solo-soft">{season}. Toque em um serviço para ver no mapa o que foi feito.</p>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="sv-past">
        {KINDS.map((k) => ({ k, of: list.filter((s) => s.tipo === k.id) })).filter((x) => x.of.length).map(({ k, of }) => (
          <section key={k.id}>
            <h3><KindArt kind={k.id} color={colorOf(of[0], crops)} />{k.name}</h3>
            <ul>{of.map((s) => (
              <li key={s.id}>
                <button disabled={busy || s.status === 'programado'} onClick={() => act(() => onSee(s))}><span>{daysOf(s)}<br /><small>{s.nome && `${s.nome}, `}{s.nome ? stateOf(s).toLowerCase() : stateOf(s)}{s.tipo === 'plantio' && `, ${crops.find((c) => c.id === s.cultura)?.name ?? 'cultura excluída'}`}{summary(services.orderOf?.(s))}</small></span><b>{s.status === 'programado' ? '' : doneIn(s, s.feito)}</b></button>
                {services.report && !s.bracal && !s.local && s.status !== 'programado' && <button onClick={() => services.report!(s)}>Relatório</button>}
                {services.manage && <Manage s={s} services={services} number={number} />}
              </li>
            ))}</ul>
          </section>
        ))}
        {!list.length && <p className="empty">Nenhum serviço neste talhão, nesta safra.</p>}
      </div>
    </Page>
  );
}
