import { formatHa, hectares } from '../geo';
import { KindArt } from '../servico/Kinds';
import { colorOf, covers, doneIn, titleOf, type Service, type Services } from '../servico/store';
import { money, sumCosts, type Order } from '../os/store';
import { upcoming } from '../tv/api';
import type { Crop, Data, Field, Planting } from '../types';
import type { Silo as SiloData } from './silos';
import { Silo } from './Silo';

export const DOING: Record<Service['tipo'], string> = { preparo: 'preparando', plantio: 'plantando', adubacao: 'adubando', pulverizacao: 'pulverizando', colheita: 'colhendo', outro: '' };
/** "está colhendo o talhão 5", ou "está no talhão 5: cerca e porteira". */
const busyAt = (s: Service, number = '?') => (covers(s) ? `está ${DOING[s.tipo]} o talhão ${number}` : `está no talhão ${number}: ${titleOf(s).toLowerCase()}`);
/** Quem está neste serviço agora, pelo primeiro nome. */
export const whoIn = (s: Service, services: Services) => services.crew.filter((c) => c.servico === s.id && Date.now() - Date.parse(c.mudou_em) < 3e5).map((c) => c.nome.split(' ')[0]).join(' e ');

/** Painel de quem só assiste: o que está sendo feito, os silos e os números da safra. */
export function Panel({ data, fields, silos, working, services, orders, plantingOf, onField, onCosts, onOrders }: { data: Data; fields: Field[]; silos: SiloData[]; working: Service[]; services: Services; /** Só as da safra. Vazio sem o plugin. */ orders?: Order[]; plantingOf: (f: Field) => Planting; onField: (id: string) => void; onCosts: () => void; onOrders: () => void }) {
  const number = (s: Service) => data.fields.find((f) => f.id === s.campo)?.number ?? '?', total = fields.reduce((n, f) => n + hectares(f.geometry), 0), here = new Set(fields.map((f) => f.id));
  const waiting = services.list.filter((s) => here.has(s.campo) && s.safra === data.seasonId && (s.status === 'programado' || s.status === 'parado')).length, open = orders?.filter((o) => o.aberta && here.has(o.campo)).length ?? 0, spent = orders ? sumCosts(orders.filter((o) => here.has(o.campo))).total : 0, next = upcoming(fields, plantingOf).slice(0, 3);
  return (
    <div className="watch">
      {working.length > 0 && <section aria-label="Fazendo agora"><h2><i className="beat" />Fazendo agora</h2>
        <ul className="doing">{working.map((s) => <li key={s.id}><button onClick={() => onField(s.campo)}><KindArt kind={s.tipo} color={colorOf(s, data.crops)} /><span><b>Talhão {number(s)}</b><small>{[whoIn(s, services), titleOf(s).toLowerCase()].filter(Boolean).join(', ')}</small>{covers(s) && <i><u style={{ width: `${s.feito}%`, background: colorOf(s, data.crops) }} /></i>}</span><strong>{doneIn(s, s.feito)}</strong></button></li>)}</ul></section>}
      {silos.length > 0 && <section aria-label="Colheita"><h2>Colheita</h2><div className="silos">{silos.map((s) => <Silo key={s.crop.id} silo={s} />)}</div></section>}
      <section aria-label="A fazenda"><h2>A fazenda</h2>
        <dl className="facts">
          <div><dt>Área</dt><dd>{formatHa(total)}<small>{fields.length} {fields.length === 1 ? 'talhão' : 'talhões'}</small></dd></div>
          {services.on && <div><dt>Serviços esperando</dt><dd>{waiting}</dd></div>}
          {orders && <div><button onClick={onOrders}><dt>Ordens em aberto</dt><dd>{open}</dd></button></div>}
          {orders && <div><button onClick={onCosts}><dt>Custo da safra</dt><dd>{money(spent)}</dd></button></div>}
        </dl>
      </section>
      {next.length > 0 && <section aria-label="Próximos dias"><h2>Próximos dias</h2><ul className="next">{next.map((t) => <li key={t}>{t}</li>)}</ul></section>}
      {!fields.length && <p className="empty">Os talhões ainda não foram desenhados. Quem desenha é o Editor.</p>}
    </div>
  );
}

/** Aparece só quando alguém começa a trabalhar. */
export function LiveCall({ list, data, crops, services, onYes, onNo }: { list: Service[]; data: Data; crops: Crop[]; services: Services; onYes: () => void; onNo: () => void }) {
  const s = list[0], who = whoIn(s, services), number = data.fields.find((f) => f.id === s.campo)?.number;
  return (
    <div className="live-call" role="alertdialog" aria-label="Operação ao vivo">
      <KindArt kind={s.tipo} color={colorOf(s, crops)} />
      <p><b>{list.length > 1 ? `${list.length} serviços em andamento` : `${who || 'O operador'} ${busyAt(s, number)}`}</b>Quer ver a operação ao vivo?</p>
      <div className="row"><button className="primary" onClick={onYes}>Ver ao vivo</button><button onClick={onNo}>Agora não</button></div>
    </div>
  );
}
