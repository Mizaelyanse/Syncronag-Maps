import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Reason, useAction } from '../Access';
import { when } from '../auditLog';
import { cloud } from '../cloud';
import { Icon, type IconName } from '../Icon';
import { OpenOccurrence } from '../ocorrencia/Operator';
import { face } from '../phone/PhoneHome';
import { placeTitle, typesFor } from '../placeTypes';
import { SectorIcon, SECTOR, type Sector } from '../setor';
import type { TroubleKit } from '../servico/OperatorHome';
import type { User } from '../session';
import type { Place, Spot } from '../types';
import { EventForm } from './Forms';
import type { HerdTab } from './HerdPage';
import { flush, type Outbox } from './outbox';
import { animalTitle, areaOf, cleanOfficial, countHeads, freeOn, heads, HEALTH, held, herdFail, kindName, MILKS, type Animal, type Herd, type Lot, type Pen } from './store';

const clock = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
/** "Tudo enviado", ou quantos esperam o sinal. */
export function Sending({ box, onOpen }: { box: Outbox; onOpen: () => void }) {
  const n = box.items.length;
  return <button className={n ? 'herd-sync wait' : 'herd-sync'} onClick={onOpen}><Icon name={n ? 'sync' : 'check'} />{n ? `${n} para enviar` : 'Tudo enviado'}</button>;
}
type Check = { id: string; nome: string; args: Record<string, any>; em: string; motivo: string; pessoa_nome: string };
/** O que chegou do curral e não combinou. Fica aqui até o Escritório decidir. */
export function useChecks(on: boolean) {
  const [list, setList] = useState<Check[]>([]);
  const load = useCallback(async () => { if (!on) return; const { data } = await cloud!.from('para_conferir').select('id,nome,args,em,motivo,pessoa_nome').is('resolvido_em', null).order('em'); if (data) setList(data as Check[]); }, [on]);
  useEffect(() => { load(); const t = setInterval(load, 60000); addEventListener('syncronag:curral-chegou', load); return () => { clearInterval(t); removeEventListener('syncronag:curral-chegou', load); }; }, [load]);
  return { list, load };
}
const why = (m: string) => { try { if (/duplicate|violates|null value/.test(m)) return 'O servidor não aceitou este lançamento.'; herdFail({ message: m }); return 'Não combinou.'; } catch (e: any) { return e.message as string; } };

export type HomeProps = {
  herd: Herd; user: User; pens: Pen[]; areas: Place[]; box: Outbox; checks: ReturnType<typeof useChecks>; /** Celular: nome no alto e botões embaixo. */ handy: boolean;
  /** Trator gravando por trás: a pintura continua. */ running?: string; /** Quem trabalha nos dois. */ onSwitch?: { to: Sector; run: () => void };
  /** Mapa do curral: só o Escritório e a chefia. */ onMap?: (pen: string) => void; onOpen: (tab: HerdTab, goal?: string, cow?: string, pen?: string) => void; onTurn: (pen: string, who?: Animal) => void; onMenu?: () => void; onAccount: () => void; onNote: (t: string) => void;
  /** Serviços mandados para esta pessoa, como limpar o curral. */ jobs: number; onJobs: () => void; trouble?: TroubleKit; onAddPen?: () => void; onSpot?: (s: Spot) => void; tanks?: { label: string; run: () => void };
};
/** A Pecuária sem mapa: o número da vaca e quatro botões grandes. */
export function HerdHome(p: HomeProps) {
  const { herd, pens } = p, [penId, setPenId] = useState(pens[0]?.id ?? ''), pen = pens.find((x) => x.id === penId) ?? pens[0], [text, setText] = useState(''), [one, setOne] = useState<Animal | null>(null), [sure, setSure] = useState(false), [med, setMed] = useState<{ animal: Animal } | { lot: Lot } | null>(null), [pick, setPick] = useState(false), [queue, setQueue] = useState(false), [spot, setSpot] = useState(false), [bad, setBad] = useState(false), [checking, setChecking] = useState(false);
  const typed = text.trim().toLowerCase(), found = useMemo(() => (!typed ? [] : herd.animals.filter((a) => a.numero.toLowerCase().startsWith(typed) || (!!a.oficial && typed.length > 3 && a.oficial.toLowerCase().includes(cleanOfficial(typed).toLowerCase()) && !!cleanOfficial(typed)) || a.nome.toLowerCase().includes(typed)).sort((a, b) => Number(b.numero.toLowerCase() === typed) - Number(a.numero.toLowerCase() === typed)).slice(0, 8)), [typed, herd.animals]);
  const n = pen ? countHeads(pen.id, herd.animals, herd.lots).total : 0, sick = herd.animals.filter((a) => a.saude !== 'saudavel').length, stop = herd.animals.filter((a) => held(a)).length, live = one && (herd.animals.find((a) => a.id === one.id) ?? one);
  const choose = (a: Animal) => { setOne(a); setSure(false); }, leave = () => { setOne(null); setSure(false); setText(''); setPick(false); };
  const big = (icon: IconName, label: string, run: () => void, off = false) => <button className="herd-big" disabled={off} onClick={run}><Icon name={icon} />{label}</button>;
  const find = (id: string, label: string) => <label className="herd-number"><Icon name="search" /><input id={id} type="search" inputMode="text" autoComplete="off" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} /></label>;
  const matches = typed ? found.length ? <ul className="herd-found">{found.map((a) => <li key={a.id}><button onClick={() => choose(a)}><b>{a.numero}</b><span>{a.nome || kindName(a)}<small>{[herd.lots.find((l) => l.id === a.lote)?.nome, pens.length > 1 && pens.find((x) => x.id === a.curral)?.name].filter(Boolean).join(', ')}</small></span>{held(a) && <i>Carência</i>}</button></li>)}</ul> : <p className="empty">Nenhum animal com este número.</p> : null;
  return <div className={p.handy ? 'herd-home handy' : 'herd-home'}>
    <header>{p.handy ? <button className="herd-me" aria-label="Minha conta" onClick={p.onAccount}>{face(p.user.nome)}</button> : <button className="burger" aria-label="Abrir menu" onClick={p.onMenu}><Icon name="menu" /></button>}
      <h1><Icon name="cow" />Pecuária</h1>
      {pens.length > 1 ? <select aria-label="Curral" value={pen?.id} onChange={(e) => setPenId(e.target.value)}>{pens.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : pen && <span className="herd-pen">{pen.name}</span>}
      <Sending box={p.box} onOpen={() => setQueue(true)} />
      {p.handy && p.onMenu && <button className="burger" aria-label="Mais opções" onClick={p.onMenu}><Icon name="menu" /></button>}
      {!p.handy && p.onSwitch && <button className={`sector-top to-${p.onSwitch.to}`} onClick={p.onSwitch.run}><Icon name="route" />Ir para a {SECTOR[p.onSwitch.to]}</button>}</header>
    <main>
      {p.running && <button className="herd-running" onClick={p.onSwitch?.run} disabled={!p.onSwitch}><i className="beat" />{p.running} gravando</button>}
      {p.jobs > 0 && <button className="herd-jobs" onClick={p.onJobs}><Icon name="tool" />{p.jobs === 1 ? '1 serviço para fazer' : `${p.jobs} serviços para fazer`}</button>}
      {!pen ? <p className="empty">{herd.ready ? p.onAddPen ? <>Nenhum curral ainda. Basta o nome, sem desenhar. <button className="primary" onClick={p.onAddPen}>Criar curral</button></> : 'Nenhum curral criado ainda. Quem cria é o Escritório.' : 'Carregando.'}</p> : <>
        {find('herd-n', 'Número do brinco')}
        {matches}
        {!typed && <>
          <div className="herd-four">{big('drop', 'Ordenha', () => p.onOpen('leite', undefined, undefined, pen.id), !herd.launch)}{big('silo', 'Trato', () => p.onOpen('trato', undefined, undefined, pen.id), !herd.launch)}{big('heart', 'Remédio', () => { setText(''); setPick(true); }, !herd.launch)}{big('sync', 'Girar', () => p.onTurn(pen.id), !herd.launch || !n)}</div>
          {p.checks.list.length > 0 && <button className="herd-check" onClick={() => setChecking(true)}><Icon name="alert" />{p.checks.list.length === 1 ? '1 lançamento para conferir' : `${p.checks.list.length} lançamentos para conferir`}</button>}
          {p.box.notes.map((x) => <div key={x.id} className={`herd-told ${x.how}`} role="alert"><p><b>{x.how === 'conferir' ? `${x.what}: para conferir` : x.what}</b><span>{x.how === 'conferir' ? `${why(x.text)} Está guardado, e o Escritório foi avisado.` : x.text}</span></p><button onClick={() => p.box.forget(x.id)}>Entendi</button></div>)}
          <dl className="herd-now"><div><button onClick={() => p.onOpen('animais', undefined, undefined, pen.id)}><dt>No curral</dt><dd>{heads(n)}</dd></button></div><div><button onClick={() => p.onOpen('saude', undefined, undefined, pen.id)}><dt>Em cuidado</dt><dd>{sick}</dd></button></div><div><button onClick={() => p.onOpen('saude', undefined, undefined, pen.id)}><dt>Leite em carência</dt><dd className={stop ? 'over' : ''}>{stop}</dd></button></div></dl>
          <nav className="herd-links" aria-label="Pecuária">{([['cow', 'Animais', 'animais'], ['list', 'Lotes', 'lotes'], ['heart', 'Saúde', 'saude'], ...(herd.money ? [['money', 'Custos', 'custos']] : []), ...(herd.manage ? [['users', 'Quem lança', 'equipe']] : [])] as [IconName, string, HerdTab][]).map(([i, l, t]) => <button key={t} onClick={() => p.onOpen(t, undefined, undefined, pen.id)}><Icon name={i} />{l}</button>)}
            {p.tanks && <button onClick={p.tanks.run}><Icon name="silo" />{p.tanks.label}</button>}{p.onMap && <button onClick={() => p.onMap!(pen.id)}><Icon name="map" />Mapa do curral</button>}{p.onSpot && <button onClick={() => setSpot(true)}><Icon name="home" />Novo lugar, só o nome</button>}{p.onAddPen && <button onClick={p.onAddPen}><Icon name="map" />Novo curral</button>}</nav>
        </>}
      </>}
    </main>
    {p.handy && <nav className={p.onSwitch ? 'op-nav herd-nav both' : 'op-nav herd-nav'} aria-label="Menu"><button aria-current onClick={leave}><span className="ico"><Icon name="home" /></span>Início</button>{p.trouble && <button className="op-bad" onClick={() => setBad(true)}><span className="kind line"><Icon name="alert" /></span>Ocorrência</button>}<button className="op-go find" aria-label="Buscar animal" onClick={() => { setText(''); document.getElementById('herd-n')?.focus(); }}><span className="kind line"><Icon name="search" /></span></button>{p.onSwitch && <button className={`sector-go to-${p.onSwitch.to}`} aria-label={`Ir para a ${SECTOR[p.onSwitch.to]}`} onClick={p.onSwitch.run}><span className="ico"><SectorIcon of={p.onSwitch.to} /></span>{SECTOR[p.onSwitch.to]}</button>}<button onClick={p.onAccount}><span className="ico"><Icon name="user" /></span>Conta</button></nav>}

    {pick && !one && pen && <Modal title="Remédio para quem?" onClose={leave}>{find('herd-m', 'Número do brinco')}{matches}{!typed && herd.lots.some((l) => l.curral === pen.id && l.ativo) && <><span className="os-label">Ou o lote inteiro</span><div className="herd-pick">{herd.lots.filter((l) => l.curral === pen.id && l.ativo).map((l) => <button key={l.id} onClick={() => { setMed({ lot: l }); setPick(false); }}>{l.nome}<small>{heads(herd.animals.filter((a) => a.lote === l.id).length + l.cabecas)}</small></button>)}</div></>}<div className="row"><button onClick={leave}>Cancelar</button></div></Modal>}
    {live && !med && <Modal title={animalTitle(live)} onClose={leave}>
      <p>{[herd.lots.find((l) => l.id === live.lote)?.nome ?? kindName(live), (() => { const a = p.areas.find((x) => x.id === areaOf(live, herd.lots)); return a && placeTitle(a); })()].filter(Boolean).join(', ')}</p>
      {MILKS.includes(live.especie) && live.sexo === 'F' && <p className={held(live) ? 'herd-milk no' : 'herd-milk'} role="status">{held(live) ? `Leite só a partir de ${freeOn(live.carencia_ate!)}` : 'Leite liberado'}</p>}
      {live.saude !== 'saudavel' && <p className="herd-stop"><b>{HEALTH[live.saude]}</b></p>}
      {!sure ? <><div className="choices"><button className="primary" onClick={() => { if (pick) setMed({ animal: live }); else setSure(true); }}>É esta, continuar</button><button onClick={() => { setOne(null); }}>Não é, voltar</button></div><p className="solo-soft">Confira antes de lançar.</p></>
        : <div className="herd-four">{herd.launch && live.sexo === 'F' && MILKS.includes(live.especie) && big('drop', 'Ordenha', () => { leave(); p.onOpen('leite', undefined, live.id, live.curral); })}{herd.launch && big('heart', 'Remédio', () => setMed({ animal: live }))}{herd.launch && big('sync', 'Girar', () => { leave(); p.onTurn(live.curral, live); })}{big('file', 'Ficha', () => { leave(); p.onOpen('animais', live.id, undefined, live.curral); })}</div>}
    </Modal>}
    {med && <EventForm kind="medicacao" goal={med} manage={herd.manage} onSaved={async (t) => { p.onNote(t); await herd.load(); }} onClose={() => { setMed(null); leave(); }} />}
    {queue && <Modal title={p.box.items.length ? `${p.box.items.length} para enviar` : 'Tudo enviado'} onClose={() => setQueue(false)}><p>{p.box.items.length ? 'Guardado neste celular, com a hora em que foi feito. Vai sozinho, um por um, quando o sinal voltar. Não apague o aplicativo antes disso.' : 'Nada esperando neste celular.'}</p><ul className="os-list">{p.box.items.map((x) => <li key={x.id}><div><b>{x.text}</b><span>{when(x.em)}</span></div></li>)}</ul><div className="row">{p.box.items.length > 0 && <button className="primary" onClick={() => { flush(); }}>Tentar agora</button>}<button onClick={() => setQueue(false)}>Fechar</button></div></Modal>}
    {bad && p.trouble && <OpenOccurrence about="" machines={p.trouble.machines} machine={null} phones={p.trouble.phones} onSend={(o) => { p.trouble!.onOpen(o); setBad(false); p.onNote('Ocorrência registrada.'); }} onClose={() => setBad(false)} />}
    {spot && pen && p.onSpot && <NewSpot pen={pen} onSave={(s) => { p.onSpot!(s); setSpot(false); p.onNote(`${s.name} criado. Já dá para girar animais para lá.`); }} onClose={() => setSpot(false)} />}
    {checking && <Checks checks={p.checks} herd={herd} canDecide={p.user.papel === 'EDITOR' || !!p.user.editaMapa} onNote={p.onNote} onClose={() => setChecking(false)} />}
  </div>;
}
/** Estábulo ou piquete sem desenho: o nome basta para o giro. */
function NewSpot({ pen, onSave, onClose }: { pen: Pen; onSave: (s: Spot) => void; onClose: () => void }) {
  const kinds = typesFor(true, true), [type, setType] = useState(kinds[0].id), [name, setName] = useState(''), [cap, setCap] = useState('');
  return <Modal title={`Novo lugar em ${pen.name}`} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ id: crypto.randomUUID().replace(/-/g, '').slice(0, 18), farmId: pen.id, type, name: name.trim(), ...(cap && { cabe: +cap }) }); }}>
    <label>O que é<select value={type} onChange={(e) => setType(e.target.value)}>{kinds.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
    <label>Nome<input autoFocus required maxLength={60} value={name} placeholder="Piquete 3" onChange={(e) => setName(e.target.value)} /></label>
    <label>Quantos animais cabem (opcional)<input inputMode="numeric" maxLength={6} value={cap} onChange={(e) => setCap(e.target.value.replace(/\D/g, ''))} /></label>
    <p className="solo-soft">Não precisa desenhar no mapa.</p><div className="row"><button className="primary">Criar</button><button type="button" onClick={onClose}>Cancelar</button></div></form></Modal>;
}
const said = (x: Check, herd: Herd): string => { const a = x.args, v = a.p, beast = herd.animals.find((y) => y.id === (a.p_animal ?? v?.animal)), lot = herd.lots.find((y) => y.id === (a.p_lote ?? v?.lote)), who = beast ? `, ${animalTitle(beast)}` : lot ? `, ${lot.nome}` : ''; return `${x.nome === 'pecuaria_ordenha' ? `Ordenha, ${String(a.p_litros).replace('.', ',')} litros` : x.nome === 'pecuaria_evento' ? { medicacao: 'Remédio', vacina: 'Vacina', peso: 'Pesagem', saude: 'Saúde' }[v.tipo as 'peso'] ?? 'Anotação' : x.nome === 'pecuaria_girar' ? 'Giro de animais' : x.nome === 'tonel_descartar' ? `Descarte, ${String(a.p_quilos).replace('.', ',')} kg` : `${a.p_curral ? 'Trato' : a.p_tipo === 'entrada' ? 'Entrada no tonel' : 'Saída do tonel'}, ${String(a.p_quilos).replace('.', ',')} kg`}${who}`; };
function Checks({ checks, herd, canDecide, onNote, onClose }: { checks: ReturnType<typeof useChecks>; herd: Herd; canDecide: boolean; onNote: (t: string) => void; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => { await Promise.all([checks.load(), herd.load()]); }), [drop, setDrop] = useState<Check | null>(null);
  const put = (x: Check, change: Record<string, unknown> = {}) => act(async () => { herdFail((await cloud!.rpc('conferir_resolver', { p_id: x.id, p_lancar: true, p_nota: '', p_troca: change })).error); onNote('Lançado, com a hora em que foi feito.'); });
  return <Modal title="Para conferir" onClose={onClose}>
    <p>Foi feito sem sinal e não combinou com o que está no sistema. Nada se perdeu.{!canDecide && ' Quem decide é o Escritório.'}</p>
    {error && <p className="warn" role="alert">{error}</p>}
    {checks.list.length ? <ul className="os-list herd-checks">{checks.list.map((x) => <li key={x.id}><div><b>{said(x, herd)}</b><span>{x.pessoa_nome}, {when(x.em)}</span><span className="over">{why(x.motivo)}</span></div>{canDecide && <div className="herd-decide">{x.nome === 'pecuaria_ordenha' && /CARENCIA/.test(x.motivo) ? <button className="primary" disabled={busy} onClick={() => put(x, { p_destino: 'descarte', p_tonel: null })}>Lançar como descarte</button> : <button className="primary" disabled={busy} onClick={() => put(x)}>Lançar assim mesmo</button>}<button disabled={busy} onClick={() => setDrop(x)}>Dispensar</button></div>}</li>)}</ul> : <p className="empty">Nada para conferir.</p>}
    <div className="row"><button onClick={onClose}>Fechar</button></div>
    {drop && <Reason title="Dispensar este lançamento?" text={`${said(drop, herd)}, feito às ${clock(drop.em)}. Ele não entra nas contas, mas fica registrado.`} label="Motivo" ok="Dispensar" required onClose={() => setDrop(null)} onSend={async (p_nota) => { herdFail((await cloud!.rpc('conferir_resolver', { p_id: drop.id, p_lancar: false, p_nota })).error); await checks.load(); }} />}
  </Modal>;
}
