import { useMemo, useState } from 'react';
import { formatHa, hectares } from '../geo';
import { KindArt } from '../servico/Kinds';
import { colorOf, covers, doneIn, titleOf, type Service, type Services } from '../servico/store';
import { money, sumCosts, type Order } from '../os/store';
import { upcoming } from '../tv/api';
import type { Crop, Data, Field, Planting } from '../types';
import type { Load, Silo as SiloData } from './silos';
import { Silo, TankCard } from './Silo';
import { autoSilos, fillTanks, type Stocked, type Tank } from './tanks';
import { TankDialog } from './TankDialog';

export const DOING: Record<Service['tipo'], string> = { preparo: 'preparando', plantio: 'plantando', adubacao: 'adubando', pulverizacao: 'pulverizando', colheita: 'colhendo', outro: '' };
/** "está colhendo o talhão 5", ou "está no talhão 5: cerca e porteira". */
const busyAt = (s: Service, number = '?') => (covers(s) ? `está ${DOING[s.tipo]} o talhão ${number}` : `está no talhão ${number}: ${titleOf(s).toLowerCase()}`);
/** Quem está neste serviço agora, pelo primeiro nome. */
export const whoIn = (s: Service, services: Services) => services.crew.filter((c) => c.servico === s.id && Date.now() - Date.parse(c.mudou_em) < 3e5).map((c) => c.nome.split(' ')[0]).join(' e ');

/** Painel de quem só assiste: o que está sendo feito, os silos e os números da safra. */
export function Panel({ live, onWhole, data, fields, silos, loads, tanks, working, services, orders, plantingOf, onField, onCosts, onOrders }: { /** Só as máquinas ligadas, mais nada. */ live: boolean; onWhole: () => void; data: Data; fields: Field[]; silos: SiloData[]; loads: Load[]; /** Silos e tonéis criados por ele. */ tanks: { list: Tank[]; stock: Stocked[]; load: () => Promise<void> }; working: Service[]; services: Services; /** Só as da safra. Vazio sem o plugin. */ orders?: Order[]; plantingOf: (f: Field) => Planting; onField: (id: string) => void; onCosts: () => void; onOrders: () => void }) {
  const number = (s: Service) => data.fields.find((f) => f.id === s.campo)?.number ?? '?', total = fields.reduce((n, f) => n + hectares(f.geometry), 0), here = new Set(fields.map((f) => f.id));
  const waiting = services.list.filter((s) => here.has(s.campo) && s.safra === data.seasonId && (s.status === 'programado' || s.status === 'parado')).length, open = orders?.filter((o) => o.aberta && here.has(o.campo)).length ?? 0, spent = orders ? sumCosts(orders.filter((o) => here.has(o.campo))).total : 0, next = upcoming(fields, plantingOf).slice(0, 3);
  const filled = useMemo(() => fillTanks(tanks.list, data, loads, tanks.stock, silos), [tanks.list, tanks.stock, data, loads, silos]), auto = autoSilos(silos, tanks.list);
  const [form, setForm] = useState<{ tank?: Tank; auto?: Crop } | null>(null);
  const doing = working.length > 0 && <section aria-label="Fazendo agora"><h2><i className="beat" />Fazendo agora</h2>
        <ul className="doing">{working.map((s) => <li key={s.id}><button onClick={() => onField(s.campo)}><KindArt kind={s.tipo} color={colorOf(s, data.crops)} /><span><b>Talhão {number(s)}</b><small>{[whoIn(s, services) || 'sem sinal do celular', titleOf(s).toLowerCase()].filter(Boolean).join(', ')}</small>{covers(s) && <i><u style={{ width: `${s.feito}%`, background: colorOf(s, data.crops) }} /></i>}</span><strong>{doneIn(s, s.feito)}</strong></button></li>)}</ul></section>;
  if (live) return (
    <div className="watch">
      {doing || <section aria-label="Fazendo agora"><h2>Nenhuma máquina trabalhando</h2><p className="empty">Quando um operador iniciar, ele aparece aqui e no mapa.</p></section>}
      <section><button onClick={onWhole}>Ver a fazenda toda</button></section>
    </div>
  );
  return (
    <div className="watch">
      {doing}
      <section aria-label="Silos e tonéis"><h2>Silos e tonéis<button className="add" onClick={() => setForm({})}>Adicionar</button></h2>
        {filled.length + auto.length > 0 ? <div className="silos">{filled.map((f) => <TankCard key={f.tank.id} filled={f} onOpen={() => setForm({ tank: f.tank })} />)}{auto.map((x) => <Silo key={x.crop.id} silo={x} onOpen={() => setForm({ auto: x.crop })} />)}</div> : <p className="empty">Nenhum silo no painel. Toque em Adicionar.</p>}
      </section>
      {form && <TankDialog key={form.tank?.id ?? form.auto?.id ?? 'novo'} {...form} tanks={tanks.list} data={data} crops={silos.map((x) => x.crop)} stock={tanks.stock} reload={tanks.load} onClose={() => setForm(null)} />}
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
