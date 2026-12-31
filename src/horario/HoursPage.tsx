import { tabStrip } from '../tabStrip';
import { useState } from 'react';
import { Modal, Reason, useAction } from '../Access';
import { cloud } from '../cloud';
import { Page } from '../os/Page';
import { HAND, monday, plus, SERVICES, type Order } from '../os/store';
import type { Seed } from '../os/OrderForm';
import type { Occurrence } from '../ocorrencia/store';
import { situationOf } from '../servico/situation';
import { titleOf, type Service } from '../servico/store';
import type { Farm, Field } from '../types';
import { farmNow, minutes, notStarted, short, type Hours } from './rules';
import { hoursFail, type Change, type HoursKit, type Span } from './store';

const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], br = (d: string) => d.split('-').reverse().slice(0, 2).join('/'), hour = (iso: string | null) => (iso ? new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(11, 16).replace(':', 'h') : 'sem registro');
const TABS = { conferir: 'Conferir', mudancas: 'Mudanças', semana: 'Planejado e feito', horario: 'Horário' };
/** A semana em quatro números. O que a chefia mudou não conta contra o operador. */
export function weekOf(orders: Order[], workOf: (o: Order) => Service | undefined, changes: Change[], troubles: Pick<Occurrence, 'motivo' | 'ordem' | 'inicio_em'>[], from: string) {
  const to = plus(from, 6), mine = orders.filter((o) => o.data >= from && o.data <= to), changed = new Set(changes.filter((c) => c.ordem && c.situacao !== 'versoes').map((c) => c.ordem));
  const done = mine.filter((o) => !o.aberta || situationOf(workOf(o), o) === 'conferir'), open = mine.filter((o) => !done.includes(o)), moved = open.filter((o) => changed.has(o.id)), broke = open.filter((o) => !changed.has(o.id) && troubles.some((t) => t.ordem === o.id && t.motivo === 'quebrou'));
  return { planned: mine.length, done: done.length, moved: moved.length, broke: broke.length, left: open.length - moved.length - broke.length };
}

/** A mudança já vem escrita na ordem nova. O que não é um serviço da lista vira "Outro serviço". */
export function seedOf(c: Change): Seed {
  const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), tool = SERVICES.flatMap((g) => g.list).find((x) => plain(x) === plain(c.o_que)), hand = HAND.find((x) => plain(x) === plain(c.o_que));
  return { campo: c.campo ?? undefined, tipo: c.campo && tool ? tool : hand ?? 'Outro serviço', observacao: tool || hand ? '' : c.o_que, local: c.campo ? '' : c.onde, hand: !(c.campo && tool) };
}

export function HoursPage({ kit, farms, fields, services, orders, troubles, people, me, onNote, onOrder, onBack }: { kit: HoursKit; farms: Farm[]; fields: Field[]; services: Service[]; orders: Order[]; troubles: Occurrence[]; /** Quem trabalha no campo. */ people: { id: string; nome: string }[]; me: string; onNote: (t: string) => void; /** Vira uma OS com um toque. */ onOrder: (c: Change) => void; onBack: () => void }) {
  const waiting = kit.spans.filter((s) => s.situacao === 'conferir'), asking = kit.changes.filter((c) => c.origem === 'operador' && c.situacao === 'aberta'), [tab, setTab] = useState<keyof typeof TABS>(!kit.hours.length ? 'horario' : asking.length && !waiting.length ? 'mudancas' : 'conferir');
  const workOf = (o: Order) => services.find((s) => s.ordem === o.id), serviceOf = (id: string) => services.find((s) => s.id === id), whereOf = (s?: Service) => (s ? s.local ?? `talhão ${fields.find((f) => f.id === s.campo)?.number ?? ''}` : '');
  const { busy, error, act } = useAction(kit.load), [contest, setContest] = useState<Span | null>(null), [sending, setSending] = useState(false), [from, setFrom] = useState(() => monday(farmNow().day));
  const hoursOf = (s: Service) => { const f = fields.find((x) => x.id === s.campo); return f && kit.hours.find((h) => h.fazenda === f.farmId); }, day = farmNow().day;
  // em observação: passou a tolerância e ninguém respondeu
  const idle = people.map((p) => ({ p, list: services.filter((s) => s.operador === p.id) })).filter(({ p, list }) => { const s = list.find((x) => x.dia <= day && hoursOf(x)); return s && notStarted(hoursOf(s), list) && !kit.notices.some((n) => n.pessoa === p.id && farmNow(new Date(n.em)).day === day) && !troubles.some((t) => t.pessoa === p.id && !t.fim_em); });
  const w = weekOf(orders, workOf, kit.changes, troubles, from);
  const row = (s: Span) => { const v = serviceOf(s.servico), o = orders.find((x) => x.id === s.ordem && !x.aberta), meter = o?.hor_final != null && o.hor_inicial != null ? Math.round((o.hor_final - o.hor_inicial) * 60) : null, open = s.situacao === 'conferir'; return <li key={`${s.servico}${s.pessoa}${s.dia}`} className={open ? 'open' : ''}>
    <b>{v ? `${titleOf(v)}, ${whereOf(v)}` : 'Serviço finalizado'}</b><span>{s.pessoa_nome}, {br(s.dia)}, começou às {hour(s.comecou_em)}</span>
    <dl><div><dt>O operador informou</dt><dd>{hour(s.informado_fim)}</dd></div><div><dt>Último movimento do GPS</dt><dd>{hour(s.sistema_fim)}{open && <> <em>não bate</em></>}</dd></div>{meter !== null && <div><dt>Horímetro marcou</dt><dd>{meter} min no serviço</dd></div>}{s.confirmado_fim && <div><dt>Hora confirmada</dt><dd>{hour(s.confirmado_fim)}</dd></div>}</dl>
    {open ? <div className="row"><button className="primary" disabled={busy} onClick={() => act(async () => { hoursFail((await cloud!.rpc('hora_conferir', { p_servico: s.servico, p_pessoa: s.pessoa, p_dia: s.dia, p_confirma: true })).error); onNote('Hora confirmada.'); })}>Confirmar {hour(s.informado_fim)}</button><button disabled={busy} onClick={() => setContest(s)}>Contestar</button></div> : <small>{s.situacao === 'certa' ? 'Bateu com o GPS' : s.situacao === 'aberta' ? 'Em andamento, ou ainda não informada' : `${s.situacao === 'confirmada' ? 'Confirmada' : 'Contestada'} por ${s.conferido_por}${s.nota ? `: ${s.nota}` : ''}`}</small>}</li>; };
  return <Page icon="eye" title="Horário e conferência" back="Mapa" onBack={onBack}>
    <div className="tabs" role="tablist" ref={tabStrip}>{(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TABS[t]}{t === 'conferir' && waiting.length > 0 && ` (${waiting.length})`}{t === 'mudancas' && asking.length > 0 && ` (${asking.length})`}</button>)}</div>
    {error && <p className="warn" role="alert">{error}</p>}
    {tab === 'conferir' && <>{!kit.hours.length && <p className="empty">Nenhuma propriedade tem horário. Preencha na aba Horário: sem ele, nada disto funciona.</p>}
      {idle.length > 0 && <section><h3>Em observação</h3><ul className="hr-list">{idle.map(({ p, list }) => { const s = list.find((x) => x.dia <= day)!; return <li key={p.id} className="open"><b>{p.nome} ainda não iniciou</b><span>{titleOf(s)}, {whereOf(s)}. Não respondeu ao aviso.</span></li>; })}</ul></section>}
      {kit.spans.length > 0 && <ul className="hr-list">{[...waiting, ...kit.spans.filter((s) => s.situacao !== 'conferir')].slice(0, 60).map(row)}</ul>}
      {kit.hours.length > 0 && !kit.spans.length && !idle.length && <p className="empty">Nada para conferir.</p>}
      {kit.notices.length > 0 && <section><h3>Avisos dos últimos dias</h3><ul className="os-list">{kit.notices.slice(0, 40).map((n) => <li key={n.id}><div><b>{n.pessoa_nome}</b><span>{br(farmNow(new Date(n.em)).day)}, {hour(n.em)}: {{ fora: 'começou fora do horário, ciente', esqueci: 'esqueceu de iniciar', ocorrencia: 'não iniciou por uma ocorrência', continua: 'continuou depois da saída' }[n.tipo]}</span></div></li>)}</ul></section>}</>}
    {tab === 'mudancas' && <><div className="row"><button className="primary" onClick={() => setSending(true)}>Mudar o serviço de alguém</button></div>
      {kit.changes.length ? <ul className="hr-list">{kit.changes.map((c) => { const mine = c.respostas.find((r) => r.id === me); return <li key={c.id} className={c.origem === 'operador' && c.situacao === 'aberta' ? 'open' : ''}><b>{c.pessoa_nome}: {[c.o_que, c.onde].filter(Boolean).join(', ')}</b><span>{br(farmNow(new Date(c.em)).day)}, {hour(c.em)}{c.ate && ` às ${hour(c.ate)}`}{c.de && `. No lugar de ${c.de}`}. {c.origem === 'chefia' ? `Mudado por ${c.quem_nome}` : `Pediu: ${c.quem_nome}`}</span>
        <small>{c.situacao === 'versoes' ? 'Versões diferentes: ninguém assumiu. As horas e o GPS ficam guardados.' : c.situacao === 'assumida' ? `${c.quem_nome} confirmou` : c.situacao === 'recebida' ? `Recebido às ${hour(c.recebida_em)}` : c.origem === 'chefia' ? 'Esperando o Recebi' : c.respostas.length ? `Responderam: ${c.respostas.map((r) => `${r.nome}, ${r.resposta === 'outra' ? 'foi outra pessoa' : 'não sei disso'}`).join('; ')}` : 'Esperando resposta. O operador já está trabalhando.'}</small>
        {c.origem === 'operador' && c.situacao !== 'assumida' && !mine && <div className="row">{([['fui_eu', 'Fui eu'], ['outra', 'Foi outra pessoa'], ['nao_sei', 'Não sei disso']] as const).map(([k, l]) => <button key={k} className={k === 'fui_eu' ? 'primary' : ''} disabled={busy} onClick={() => act(async () => { hoursFail((await cloud!.rpc('mudanca_responder', { p_id: c.id, p_resposta: k })).error); }, 'Resposta guardada.')}>{l}</button>)}</div>}
        {!c.nova_ordem ? <div className="row"><button onClick={() => onOrder(c)}>Transformar em OS</button></div> : <small>Já virou a OS {orders.find((o) => o.id === c.nova_ordem)?.numero ?? ''}</small>}</li>; })}</ul> : <p className="empty">Nenhuma mudança registrada.</p>}
      <p className="solo-soft">Negar não apaga nada. Só a chefia, o Escritório e quem está envolvido veem. Nunca aparece na TV.</p></>}
    {tab === 'semana' && <><div className="row"><button onClick={() => setFrom(plus(from, -7))}>Semana anterior</button><b>{br(from)} a {br(plus(from, 6))}</b><button onClick={() => setFrom(plus(from, 7))}>Próxima</button></div>
      <dl className="tiles"><div><dt>Planejados</dt><dd>{w.planned}</dd></div><div><dt>Feitos</dt><dd>{w.done}</dd></div><div><dt>Mudados pela chefia</dt><dd>{w.moved}</dd></div><div><dt>Parado por quebra</dt><dd>{w.broke}</dd></div><div><dt>Ainda abertos</dt><dd>{w.left}</dd></div></dl><p className="solo-soft">O que a chefia mudou não conta como atraso de ninguém.</p></>}
    {tab === 'horario' && <>{farms.map((f) => <HourForm key={f.id + JSON.stringify(kit.hours.find((h) => h.fazenda === f.id))} farm={f} now={kit.hours.find((h) => h.fazenda === f.id)} onSaved={async (t) => { await kit.load(); onNote(t); }} />)}<p className="solo-soft">O aviso nunca impede de trabalhar. Avise a equipe antes de ligar. O advogado da empresa deve ver esta parte: ela se parece com controle de jornada.</p></>}
    {contest && <Reason title="Contestar a hora?" text={`${contest.pessoa_nome} informou ${hour(contest.informado_fim)}, e o último movimento foi às ${hour(contest.sistema_fim)}. As três horas continuam guardadas.`} label="Motivo" ok="Contestar" required onClose={() => setContest(null)} onSend={async (p_nota) => { hoursFail((await cloud!.rpc('hora_conferir', { p_servico: contest.servico, p_pessoa: contest.pessoa, p_dia: contest.dia, p_confirma: false, p_nota })).error); await kit.load(); }} />}
    {sending && <SendChange people={people} services={services} fields={fields} onDone={async () => { await kit.load(); onNote('Enviado. O operador responde Recebi.'); }} onClose={() => setSending(false)} />}
  </Page>;
}
function HourForm({ farm, now, onSaved }: { farm: Farm; now?: Hours; onSaved: (t: string) => Promise<void> }) {
  const [on, setOn] = useState(!!now), [v, setV] = useState<Hours>(now ?? { fazenda: farm.id, dias: [1, 2, 3, 4, 5], inicio: '07:00', almoco: '11:00', volta: '12:30', saida: '17:00', tolerancia: 20, mudancas: true }), { busy, error, act } = useAction(async () => {});
  const put = (k: 'inicio' | 'almoco' | 'volta' | 'saida', l: string) => <label>{l}<input type="time" value={short(v[k])} onChange={(e) => setV({ ...v, [k]: e.target.value || null } as Hours)} /></label>, wrong = !v.inicio || !v.saida || minutes(v.saida) <= minutes(v.inicio) || !v.dias.length || !v.almoco !== !v.volta;
  return <section className="hr-form"><h3>{farm.name}</h3><label className="check"><input type="checkbox" checked={on} disabled={busy} onChange={(e) => { const yes = e.target.checked; setOn(yes); if (!yes && now) act(async () => { hoursFail((await cloud!.rpc('horario_salvar', { p_fazenda: farm.id, p: null })).error); await onSaved(`Horário de ${farm.name} desligado.`); }); }} />{farm.tipo === 'curral' ? 'Este curral' : 'Esta propriedade'} tem horário de trabalho</label>
    {on && <form onSubmit={(e) => { e.preventDefault(); act(async () => { hoursFail((await cloud!.rpc('horario_salvar', { p_fazenda: farm.id, p: v })).error); await onSaved(`Horário de ${farm.name} salvo.`); }); }}>
      <div className="chips" role="group" aria-label="Dias de trabalho">{WEEK.map((d, i) => ({ d, i })).sort((a, b) => ((a.i + 6) % 7) - ((b.i + 6) % 7)).map(({ d, i }) => <button key={d} type="button" aria-pressed={v.dias.includes(i)} onClick={() => setV({ ...v, dias: v.dias.includes(i) ? v.dias.filter((x) => x !== i) : [...v.dias, i] })}>{d}</button>)}</div>
      <div className="hr-times">{put('inicio', 'Início')}{put('almoco', 'Almoço')}{put('volta', 'Volta')}{put('saida', 'Saída')}<label>Tolerância<select value={v.tolerancia} onChange={(e) => setV({ ...v, tolerancia: +e.target.value })}>{[10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n} minutos</option>)}</select></label></div>
      <label className="check"><input type="checkbox" checked={v.mudancas} onChange={(e) => setV({ ...v, mudancas: e.target.checked })} />Registrar quando mudam o serviço de alguém</label>
      {error && <p className="warn" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy || wrong || JSON.stringify(now) === JSON.stringify(v)}>Salvar horário</button></div></form>}</section>;
}
function SendChange({ people, services, fields, onDone, onClose }: { people: { id: string; nome: string }[]; services: Service[]; fields: Field[]; onDone: () => Promise<void>; onClose: () => void }) {
  const [who, setWho] = useState(''), [what, setWhat] = useState(''), [campo, setCampo] = useState(''), [onde, setOnde] = useState(''), { busy, error, act } = useAction(onDone), s = services.find((x) => x.operador === who && x.status === 'andando') ?? services.find((x) => x.operador === who && situationOf(x) === 'parado');
  return <Modal title="Mudar o serviço de alguém" onClose={busy ? undefined : onClose}><form onSubmit={(e) => { e.preventDefault(); act(async () => { hoursFail((await cloud!.rpc('mudanca_mandar', { p_id: crypto.randomUUID(), p_pessoa: who, p_servico: s?.id ?? null, p_o_que: what, p_campo: campo || null, p_onde: campo ? '' : onde })).error); onClose(); }); }}>
    <label>Quem<select required value={who} onChange={(e) => setWho(e.target.value)}><option value="">Escolha</option>{people.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>{s && <p>Está em {titleOf(s)}, {s.local ?? `talhão ${fields.find((f) => f.id === s.campo)?.number}`}. Fica parado, com o que já foi feito.</p>}
    <label>Para fazer o quê<input required maxLength={120} value={what} onChange={(e) => setWhat(e.target.value)} /></label><label>Onde<select value={campo} onChange={(e) => setCampo(e.target.value)}><option value="">Outro lugar</option>{fields.map((f) => <option key={f.id} value={f.id}>Talhão {f.number}</option>)}</select></label>{!campo && <label>Qual lugar (opcional)<input maxLength={80} value={onde} onChange={(e) => setOnde(e.target.value)} /></label>}
    {error && <p className="warn" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy || !who || !what.trim()}>Mandar</button><button type="button" onClick={onClose}>Cancelar</button></div></form></Modal>;
}
