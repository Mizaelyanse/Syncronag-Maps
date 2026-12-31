import { useEffect, useState } from 'react';
import { formatHa, hectares } from '../geo';
import { KindArt } from '../servico/Kinds';
import { colorOf, covers, doneIn, handsOn, titleOf, type Service, type Services, quietFor, quietText } from '../servico/store';
import { firsts, money, sumCosts, type Order } from '../os/store';
import { upcoming } from '../tv/api';
import type { Crop, Data, Field, Planting } from '../types';
import { TankCard } from './Silo';
import { fillOf, type Stocked, type Tank } from './tanks';

export const DOING: Record<Service['tipo'], string> = { preparo: 'preparando', plantio: 'plantando', adubacao: 'adubando', pulverizacao: 'pulverizando', colheita: 'colhendo', outro: '' };
/** "está colhendo o talhão 5", ou "está no talhão 5: cerca e porteira". */
const busyAt = (s: Service, number = '?', many = false) => (covers(s) ? `${many ? 'estão' : 'está'} ${DOING[s.tipo]} o talhão ${number}` : `${many ? 'estão' : 'está'} no talhão ${number}: ${titleOf(s).toLowerCase()}`);
/** Quem está neste serviço agora, pelo primeiro nome. */
export const whoIn = (s: Service, services: Services) => services.crew.filter((c) => c.servico === s.id && Date.now() - Date.parse(c.mudou_em) < 3e5).map((c) => c.nome.split(' ')[0]).join(' e ');
/** Quem está e há quanto tempo o celular não fala: "João, sem sinal há 4 min". */
export const signalOf = (s: Service, services: Services) => { const n = quietFor(s), who = services.crew.filter((c) => c.servico === s.id).map((c) => c.nome.split(' ')[0]).join(' e '); return [who, n ? quietText(n) : who ? '' : 'sem sinal do celular'].filter(Boolean).join(', '); };
/** Os minutos sem sinal andam mesmo quando nada chega. */
export const useMinute = (on: boolean) => { const [, tick] = useState(0); useEffect(() => { if (!on) return; const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, [on]); };

/** Painel de quem só assiste: o que está sendo feito, os silos e os números da safra. */
export function Panel({ live, on, onWhole, data, fields, tanks, working, services, orders, plantingOf, onField, onCosts, onOrders }: { /** Só as máquinas ligadas, mais nada. */ live: boolean; /** Máquina escolhida no ao vivo. */ on?: string; onWhole: () => void; data: Data; fields: Field[]; /** O Escritório cria. Aqui é só para olhar. */ tanks: { list: Tank[]; stock: Stocked[] }; working: Service[]; services: Services; /** Só as da safra. Vazio sem o plugin. */ orders?: Order[]; plantingOf: (f: Field) => Planting; /** Vê esta máquina ao vivo. */ onField: (service: string) => void; onCosts: () => void; onOrders: () => void }) {
  useMinute(working.length > 0);
  const number = (s: Service) => data.fields.find((f) => f.id === s.campo)?.number ?? '?', total = fields.reduce((n, f) => n + hectares(f.geometry), 0), here = new Set(fields.map((f) => f.id));
  const waiting = services.list.filter((s) => here.has(s.campo) && s.safra === data.seasonId && (s.status === 'programado' || s.status === 'parado')).length, open = orders?.filter((o) => o.aberta && here.has(o.campo)).length ?? 0, spent = orders ? sumCosts(orders.filter((o) => here.has(o.campo))).total : 0, next = upcoming(fields, plantingOf).slice(0, 3);
  const doing = working.length > 0 && <section aria-label="Em andamento"><h2><i className="beat" />Em andamento</h2>
        <ul className="doing">{working.map((s) => <li key={s.id}><button aria-pressed={live ? on === s.id : undefined} onClick={() => onField(s.id)}><KindArt kind={s.tipo} color={colorOf(s, data.crops)} /><span><b>Talhão {number(s)}</b><small>{[signalOf(s, services), titleOf(s).toLowerCase()].filter(Boolean).join(', ')}</small>{covers(s) && <i><u style={{ width: `${s.feito}%`, background: colorOf(s, data.crops) }} /></i>}</span><strong>{doneIn(s, s.feito)}</strong></button></li>)}</ul></section>;
  const hands = services.list.filter((s) => handsOn(s).length > 0 && (!!s.local || here.has(s.campo)));
  const asked = orders?.filter((o) => !o.aberta && o.exclusao && !o.exclusao.recusou).length ?? 0;
  if (live) return (
    <div className="watch">
      {doing || <section aria-label="Em andamento"><h2>Nenhuma operação ao vivo no momento</h2><p className="empty">Quando um operador iniciar, ele aparece aqui e no mapa.</p></section>}
      <section><button onClick={onWhole}>Sair do ao vivo</button></section>
    </div>
  );
  return (
    <div className="watch">
      {asked > 0 && <section><button className="asked" onClick={onOrders}><b>{asked === 1 ? '1 exclusão de OS para autorizar' : `${asked} exclusões de OS para autorizar`}</b><span>Abrir</span></button></section>}
      {doing}
      {hands.length > 0 && <section aria-label="Braçal agora"><h2>Braçal agora</h2><ul className="next">{hands.map((s) => <li key={s.id}><b>{titleOf(s)}</b>, {s.local ?? `talhão ${number(s)}`}. {firsts(handsOn(s).map((x) => x.nome))} {handsOn(s).length > 1 ? 'estão' : 'está'} fazendo</li>)}</ul></section>}
      {tanks.list.length > 0 && <section aria-label="Silos e tonéis"><h2>Silos e tonéis</h2><div className="silos">{tanks.list.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} />)}</div></section>}
      <section aria-label="A fazenda"><h2>A fazenda</h2>
        <dl className="facts">
          <div><dt>Área</dt><dd>{formatHa(total)}<small>{fields.length} {fields.length === 1 ? 'talhão' : 'talhões'}</small></dd></div>
          {services.on && <div><dt>Serviços esperando</dt><dd>{waiting}</dd></div>}
          {orders && <div><button onClick={onOrders}><dt>Ordens em aberto</dt><dd>{open}</dd></button></div>}
          {orders && <div><button onClick={onCosts}><dt>Custo da safra</dt><dd>{money(spent)}</dd></button></div>}
        </dl>
      </section>
      {next.length > 0 && <section aria-label="Próximos dias"><h2>Próximos dias</h2><ul className="next">{next.map((t) => <li key={t}>{t}</li>)}</ul></section>}
      {!fields.length && <p className="empty">Os talhões ainda não foram desenhados. Quem desenha é o Escritório.</p>}
    </div>
  );
}

/** Fica sobre o mapa durante todo o ao vivo: trocar de máquina, ver todas ou sair. */
export function LiveBar({ list, on, data, services, leave, onPick, onExit }: { /** No celular, quem não tem a folha do ao vivo precisa do botão de sair aqui. */ leave?: boolean; list: Service[]; on: string | null; data: Data; services: Services; onPick: (id: string | null) => void; onExit: () => void }) {
  useMinute(list.length > 0);
  return (
    <div className={`live-bar${leave ? ' with-exit' : ''}`} role="toolbar" aria-label="Ao vivo">
      <div>
        {list.length ? <button aria-pressed={!on} onClick={() => onPick(null)}><i className="beat" />{list.length > 1 ? `Todas (${list.length})` : 'Ao vivo'}</button> : <span>Nenhuma operação ao vivo no momento</span>}
        {list.length > 1 && list.map((s) => <button key={s.id} aria-pressed={on === s.id} onClick={() => onPick(s.id)} aria-label={[data.fields.find((f) => f.id === s.campo)?.number, signalOf(s, services)].filter(Boolean).join(', ')}><b className="short">{!whoIn(s, services) && <i className="mute" />}{data.fields.find((f) => f.id === s.campo)?.number ?? s.local}</b><span className="long">{[data.fields.find((f) => f.id === s.campo)?.number, signalOf(s, services)].filter(Boolean).join(', ')}</span></button>)}
        {list.length === 1 && quietFor(list[0]) > 0 && <span role="status">{signalOf(list[0], services)}</span>}
      </div>
      <button className="primary" aria-label="Sair do ao vivo" onClick={onExit}><span className="short">Sair</span><span className="long">Sair do ao vivo</span></button>
    </div>
  );
}

/** Aparece só quando alguém começa a trabalhar. */
export function LiveCall({ list, data, crops, services, onYes, onNo }: { list: Service[]; data: Data; crops: Crop[]; services: Services; onYes: () => void; onNo: () => void }) {
  const ids = list.map((x) => x.id).join();
  // some sozinho: o serviço continua na lista ao lado, em andamento
  useEffect(() => { const t = setTimeout(onNo, 12000); return () => clearTimeout(t); }, [ids]);
  const s = list[0], who = whoIn(s, services), number = data.fields.find((f) => f.id === s.campo)?.number;
  return (
    <div className="live-call" role="alertdialog" aria-label="Operação ao vivo">
      <KindArt kind={s.tipo} color={colorOf(s, crops)} />
      <p><b>{list.length > 1 ? `${list.length} serviços em andamento` : `${who || 'O operador'} ${busyAt(s, number, who.includes(' e '))}`}</b>Quer ver a operação ao vivo?</p>
      <div className="row"><button className="primary" onClick={onYes}>Ver ao vivo</button><button onClick={onNo}>Agora não</button></div>
    </div>
  );
}
