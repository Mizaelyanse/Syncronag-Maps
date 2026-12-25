import { useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import type { Data, Field } from '../types';
import { when } from '../auditLog';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { today } from '../os/store';
import { KindArt } from './Kinds';
import { call, colorOf, KINDS, kindOf, type Kind, type Service, type Services } from './store';

const STATUS = { programado: 'Esperando o operador', andando: 'Fazendo agora', parado: 'Começado, parado', feito: 'Terminado' };
const br = (d: string) => d.split('-').reverse().join('/');

/** Programar e acompanhar os serviços do campo. É do administrador e do Editor. */
export function ServicesPage({ data, fields, services, first, planning, onShow, onBack }: { data: Data; /** Talhões da fazenda aberta. */ fields: Field[]; services: Services; first?: string; planning?: boolean; onShow: (campo: string) => void; onBack: () => void }) {
  const [adding, setAdding] = useState(!!first || !!planning);
  const [removing, setRemoving] = useState<Service | null>(null);
  const { busy, error, act } = useAction(services.load);
  const number = (s: Service) => data.fields.find((f) => f.id === s.campo)?.number ?? 'excluído';
  const all = services.list.filter((s) => s.safra === data.seasonId), open = all.filter((s) => s.status !== 'feito').sort((a, b) => (a.status === 'andando' ? 0 : 1) - (b.status === 'andando' ? 0 : 1) || a.dia.localeCompare(b.dia)), done = all.filter((s) => s.status === 'feito').slice(0, 40);
  const crew = (s: Service) => services.crew.filter((c) => c.servico === s.id && Date.now() - Date.parse(c.mudou_em) < 3e5).map((c) => c.nome);
  const row = (s: Service) => {
    const people = crew(s), quiet = s.status === 'andando' && !people.length;
    return (
      <li key={s.id} className={s.status}>
        <KindArt kind={s.tipo} color={colorOf(s, data.crops)} />
        <div>
          <b>Talhão {number(s)}, {kindOf(s.tipo).name.toLowerCase()}{s.tipo === 'plantio' && ` de ${data.crops.find((c) => c.id === s.cultura)?.name.toLowerCase() ?? 'cultura excluída'}`}</b>
          <span>{quiet ? 'Sem sinal do celular há alguns minutos' : STATUS[s.status]}{people.length > 0 && `: ${people.join(', ')}`}{s.status === 'programado' && `, para ${br(s.dia)}`}{s.fim_em && ` em ${when(s.fim_em)}`}</span>
          {s.status !== 'programado' && <div className="sv-bar"><i><u style={{ width: `${s.feito}%`, background: colorOf(s, data.crops) }} /></i><b>{s.feito}%</b></div>}
          <div className="row">
            <button onClick={() => onShow(s.campo)}>Ver no mapa</button>
            <button disabled={busy} onClick={() => act(() => call('servico_encerrar', { p_id: s.id, p_feito: s.status !== 'feito' }))}>{s.status === 'feito' ? 'Reabrir' : 'Encerrar'}</button>
            <button className="danger" disabled={busy} onClick={() => setRemoving(s)}>Excluir</button>
          </div>
        </div>
      </li>
    );
  };
  return (
    <Page icon="pin" title="Serviço no campo" back={adding && !first ? 'Voltar' : 'Mapa'} onBack={() => (adding && !first ? setAdding(false) : onBack())}>
      {adding ? <Plan data={data} fields={fields} first={first} onDone={async () => { await services.load(); if (first) onBack(); else setAdding(false); }} /> : <>
        <div className="solo-title"><div><h2>Programar e acompanhar</h2><p>O operador vê os serviços no celular e toca em iniciar. O mapa vai pintando para todos.</p></div><button className="primary" onClick={() => setAdding(true)}>Programar serviço</button></div>
        {error && <p className="warn" role="alert">{error}</p>}
        {open.length ? <ul className="sv-list">{open.map(row)}</ul> : <p className="empty">Nenhum serviço em aberto nesta safra.</p>}
        {done.length > 0 && <details className="sv-done"><summary>Terminados ({all.filter((s) => s.status === 'feito').length})</summary><ul className="sv-list">{done.map(row)}</ul></details>}
      </>}
      {removing && <Confirm title={`Excluir o serviço do talhão ${number(removing)}?`} text={removing.feito ? `A pintura feita até agora, ${removing.feito}%, some do mapa.` : 'Ele some da lista do operador.'} ok="Excluir" onYes={() => { const s = removing; act(() => call('servico_excluir', { p_id: s.id })); }} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

function Plan({ data, fields, first, onDone }: { data: Data; fields: Field[]; first?: string; onDone: () => Promise<void> }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [picked, setPicked] = useState<string[]>(first ? [first] : []);
  const [width, setWidth] = useState('');
  const [crop, setCrop] = useState('');
  const [day, setDay] = useState(today);
  const { busy, error, act } = useAction(async () => {});
  const wide = parseNum(width), ok = kind && picked.length && wide !== null && wide >= 0.5 && wide <= 60 && (kind !== 'plantio' || crop);
  const list = [...fields].sort((a, b) => a.number.localeCompare(b.number, 'pt-BR', { numeric: true }));
  function save(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      const left = [...picked];
      for (const campo of picked) {
        await call('servico_programar', { p: { id: crypto.randomUUID(), campo, safra: data.seasonId, tipo: kind, cultura: kind === 'plantio' ? crop : null, largura: wide, dia: day } });
        left.shift();
        setPicked([...left]);
      }
      await onDone();
    });
  }
  return (
    <form className="sv-plan" onSubmit={save}>
      <fieldset><legend>1. Qual serviço</legend><div className="sv-kinds">
        {KINDS.map((k) => <button type="button" key={k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); if (!width || KINDS.some((x) => String(x.width) === width)) setWidth(String(k.width)); }}><KindArt kind={k.id} color={k.id === 'plantio' ? data.crops.find((c) => c.id === crop)?.color ?? k.color : k.color} /><b>{k.name}</b><small>{k.hint}</small></button>)}
      </div></fieldset>
      {kind === 'plantio' && <fieldset><legend>Qual cultura</legend><div className="sv-crops">{data.crops.map((c) => <button type="button" key={c.id} aria-pressed={crop === c.id} onClick={() => setCrop(c.id)}><i style={{ background: c.color }} />{c.name}</button>)}</div></fieldset>}
      <fieldset><legend>2. Em quais talhões</legend><div className="sv-fields">{list.map((f) => <button type="button" key={f.id} aria-pressed={picked.includes(f.id)} onClick={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))}>{f.number}</button>)}</div></fieldset>
      <fieldset><legend>3. Largura e dia</legend><div className="sv-two">
        <label>Largura de trabalho, em metros<input inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} maxLength={5} required /></label>
        <label>Dia<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required /></label>
      </div><p>É quanto a máquina ou o implemento cobre em uma passada. O mapa pinta com essa largura.</p></fieldset>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={!ok || busy}>{busy ? 'Programando' : picked.length > 1 ? `Programar em ${picked.length} talhões` : 'Programar'}</button></div>
    </form>
  );
}
