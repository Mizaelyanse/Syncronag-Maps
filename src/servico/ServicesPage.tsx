import { useState, type FormEvent } from 'react';
import { useAction } from '../Access';
import type { Data, Field } from '../types';
import { when } from '../auditLog';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { today } from '../os/store';
import { Manage } from './FieldWork';
import { KindArt } from './Kinds';
import { covers, handsOn, pct, call, colorOf, isOpen, quietFor, quietText, KINDS, kindOf, stateOf, useOperators, type Kind, type Operator, type Service, type Services } from './store';

const br = (d: string) => d.split('-').reverse().join('/');

/** Programar e acompanhar os serviços em aberto, um tipo por vez. É do administrador e do Escritório. */
export function ServicesPage({ data, fields, services, planning, onOrder, onShow, onBack }: { data: Data; /** Talhões da fazenda aberta. */ fields: Field[]; services: Services; planning?: boolean; /** Com a Ordem de serviço, é por ela que se manda um serviço. */ onOrder?: () => void; onShow: (s: Service) => void; onBack: () => void }) {
  const [adding, setAdding] = useState(!!planning);
  const operators = useOperators(true) ?? [];
  const open = services.list.filter((s) => isOpen(s) && (s.local || data.fields.some((f) => f.id === s.campo)));
  const [kind, setKind] = useState<Kind>(() => (open.find((s) => s.status === 'andando') ?? open[0])?.tipo ?? 'pulverizacao');
  const number = (s: Service) => data.fields.find((f) => f.id === s.campo)?.number ?? '';
  const rank = { andando: 0, parado: 1, programado: 2, feito: 3 };
  const shown = open.filter((s) => s.tipo === kind).sort((a, b) => rank[a.status] - rank[b.status] || a.dia.localeCompare(b.dia) || number(a).localeCompare(number(b), 'pt-BR', { numeric: true }));
  const crew = (s: Service) => services.crew.filter((c) => c.servico === s.id && Date.now() - Date.parse(c.mudou_em) < 3e5).map((c) => c.nome);
  return (
    <Page icon="pin" title="Serviço no campo" back={adding && !planning ? 'Voltar' : 'Mapa'} onBack={() => (adding && !planning ? setAdding(false) : onBack())}>
      {adding ? <Plan data={data} fields={fields} start={planning ? null : kind} operators={operators} onDone={async (k) => { await services.load(); setKind(k); setAdding(false); }} /> : <>
        <div className="solo-title"><div><h2>Serviços em aberto</h2><p>Os encerrados ficam dentro de cada talhão, na pasta Serviços.</p></div><button className="primary" onClick={onOrder ?? (() => setAdding(true))}>Programar serviço</button></div>
        <div className="sv-tabs" role="group" aria-label="Tipo de serviço">{KINDS.map((k) => { const of = open.filter((s) => s.tipo === k.id); return <button key={k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}><KindArt kind={k.id} color={k.color} /><b>{k.name}</b><small>{of.length ? `${of.length} em aberto` : 'Nenhum'}</small>{of.some((s) => s.status === 'andando') && <i aria-label="Alguém trabalhando agora" />}</button>; })}</div>
        {shown.length ? <ul className="sv-list">{shown.map((s) => {
          const people = s.bracal ? handsOn(s).map((x) => x.nome.split(' ')[0]) : crew(s), quiet = s.status === 'andando' && !s.bracal && !people.length;
          return (
            <li key={s.id} className={s.status}>
              <KindArt kind={s.tipo} color={colorOf(s, data.crops)} />
              <div>
                <b>{s.local ?? `Talhão ${number(s)}`}{s.nome && `, ${s.nome.toLowerCase()}`}{s.tipo === 'plantio' && `, ${data.crops.find((c) => c.id === s.cultura)?.name.toLowerCase() ?? 'cultura excluída'}`}</b>
                <span>{quiet ? `Fazendo agora, ${quietFor(s) ? quietText(quietFor(s)) : 'sem sinal do celular'}` : stateOf(s)}{people.length > 0 && `: ${people.join(', ')}`}{s.status === 'programado' && ` para ${br(s.dia)}`}{s.status !== 'andando' && s.operador && `, ${operators.find((o) => o.id === s.operador)?.nome ?? 'operador sem acesso'}`}{s.ordem && ', com ordem de serviço'}{s.status === 'parado' && `, desde ${when(s.mudou_em)}`}</span>
                {s.status !== 'programado' && covers(s) && <div className="sv-bar"><i><u style={{ width: `${s.feito}%`, background: colorOf(s, data.crops) }} /></i><b>{pct(s.feito)}</b></div>}
                <div className="row">{!s.local && <button onClick={() => onShow(s)}>Ver no mapa</button>}<Manage s={s} services={services} number={number(s)} /></div>
              </div>
            </li>
          );
        })}</ul> : <p className="empty">Nada em aberto em {kindOf(kind).name.toLowerCase()}.</p>}
      </>}
    </Page>
  );
}

function Plan({ data, fields, start, operators, onDone }: { data: Data; fields: Field[]; start: Kind | null; operators: Operator[]; onDone: (k: Kind) => Promise<void> }) {
  const [kind, setKind] = useState<Kind | null>(start);
  const [picked, setPicked] = useState<string[]>([]);
  const [width, setWidth] = useState(start ? String(kindOf(start).width) : '');
  const [crop, setCrop] = useState('');
  const [day, setDay] = useState(today);
  const [who, setWho] = useState('');
  const { busy, error, act } = useAction(async () => {});
  const wide = parseNum(width), ok = kind && picked.length && wide !== null && wide >= 0.5 && wide <= 60 && (kind !== 'plantio' || crop);
  const list = [...fields].sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true }));
  function save(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      const left = [...picked];
      for (const campo of picked) {
        await call('servico_programar', { p: { id: crypto.randomUUID(), campo, safra: data.seasonId, tipo: kind, cultura: kind === 'plantio' ? crop : null, largura: wide, dia: day, operador: who || null } });
        left.shift();
        setPicked([...left]);
      }
      await onDone(kind!);
    });
  }
  return (
    <form className="sv-plan" onSubmit={save}>
      <fieldset><legend>1. Qual serviço</legend><div className="sv-kinds">
        {KINDS.map((k) => <button type="button" key={k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); if (!width || KINDS.some((x) => String(x.width) === width)) setWidth(String(k.width)); }}><KindArt kind={k.id} color={k.id === 'plantio' ? data.crops.find((c) => c.id === crop)?.color ?? k.color : k.color} /><b>{k.name}</b><small>{k.hint}</small></button>)}
      </div></fieldset>
      {kind === 'plantio' && <fieldset><legend>Qual cultura</legend><div className="sv-crops">{data.crops.map((c) => <button type="button" key={c.id} aria-pressed={crop === c.id} onClick={() => setCrop(c.id)}><i style={{ background: c.color }} />{c.name}</button>)}</div></fieldset>}
      <fieldset><legend>2. Em quais talhões</legend><div className="sv-fields">{list.map((f) => <button type="button" key={f.id} aria-pressed={picked.includes(f.id)} onClick={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))}>{f.number}</button>)}</div></fieldset>
      <fieldset><legend>3. Quem, largura e dia</legend><div className="sv-two">
        <label>Operador<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Qualquer operador</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
        <label>Largura de trabalho, em metros<input inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} maxLength={5} required /></label>
        <label>Dia<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></label>
      </div><p>É quanto a máquina ou o implemento cobre em uma passada. O mapa pinta com essa largura.</p></fieldset>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={!ok || busy}>{busy ? 'Programando' : picked.length > 1 ? `Programar em ${picked.length} talhões` : 'Programar'}</button></div>
    </form>
  );
}
