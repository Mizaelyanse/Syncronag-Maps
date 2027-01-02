import { tabStrip } from '../tabStrip';
import { cached, keptIn, launch, type Kept } from './outbox';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud, every } from '../cloud';
import { parseNum } from '../num';
import { money } from '../os/store';
import { Page } from '../os/Page';
import { matches, Pick, type Option } from '../painel/Pick';
import { Vessel } from '../painel/Vessel';
import { DENSITY, tankOf } from '../painel/tanks';
import { holdsAnimals, placeTitle } from '../placeTypes';
import { useOperators } from '../servico/store';
import { br, num } from '../solo/store';
import type { Place } from '../types';
import { Icon } from '../Icon';
import { More, type MoreItem } from '../More';
import { TagCode, TagDialog } from './TagDialog';
import { countText } from './counts';
import { AnimalForm, EventForm, goalName, LotForm, type Goal } from './Forms';
import { bothNumbers, ageOf, animalTitle, areaOf, countHeads, groupsAt, looseAt, EVENT_COLUMNS, EVENTS, farmDay, freeOn, heads, HEALTH, held, heldIn, herdFail, kindName, MILKS, SPECIES, TURNS, type Animal, type Costs, type EventKind, type Herd, type HerdEvent, type HerdTank, type Lot, type Milking, type Pen } from './store';
import { HERD_TABS, type HerdTab } from './tabs';

export type { HerdTab } from './tabs';
type Ctx = { herd: Herd; pen: Pen; pens: Pen[]; areas: Place[]; tanksOn: boolean; company: string; /** Há algo digitado e não salvo. */ dirty: { current: boolean }; queue: Kept[]; /** Abre o giro, saindo desta área. */ turn: (from?: string | null, who?: Animal) => void; note: (t: string) => void };

/** Tudo da pecuária, um curral por vez. O mapa agrícola não entra aqui. */
export function HerdPage({ back = 'Mapa', cow, queue, herd, pens, first, tab: start, goal, places, tanksOn, company, onTurn, onPen, onNote, onBack }: { back?: string; /** Ordenha de uma vaca só. */ cow?: string; /** O que falta enviar deste celular. */ queue?: Kept[]; herd: Herd; pens: Pen[]; first: string; tab: HerdTab; /** Abre direto na ficha. */ goal?: string; places: Place[]; tanksOn: boolean; /** Vai escrito na placa. */ company: string; onTurn: (from?: string | null, who?: Animal) => void; onPen: (id: string) => void; onNote: (t: string) => void; onBack: () => void }) {
  const [tab, setTab] = useState<HerdTab>(() => (goal && herd.lots.some((l) => l.id === goal) ? 'lotes' : start)), /** Fichas abertas, uma a partir da outra: voltar volta uma. */ [path, setPath] = useState<string[]>(goal ? [goal] : []), open = path.at(-1) ?? null, /** Já saíram do rebanho: só para consultar. */ [old, setOld] = useState<Record<string, Animal>>({}), [penId, setPenId] = useState(first), pen = pens.find((p) => p.id === penId) ?? pens[0], areas = useMemo(() => places.filter(holdsAnimals), [places]);
  const setOpen = (id: string | null, gone?: Animal) => { if (gone) setOld({ ...old, [gone.id]: gone }); setPath(!id ? path.slice(0, -1) : path.includes(id) ? path.slice(0, path.indexOf(id) + 1) : [...path, id]); };
  const animal = herd.animals.find((a) => a.id === open) ?? (open ? old[open] : undefined), last = path.at(-2), from = last && (herd.animals.find((a) => a.id === last)?.numero ?? herd.lots.find((l) => l.id === last)?.nome), lot = herd.lots.find((l) => l.id === open), tabs = (Object.keys(HERD_TABS) as HerdTab[]).filter((t) => (t !== 'custos' || herd.money) && (t !== 'equipe' || herd.manage));
  const dirty = useRef(false), [asking, setAsking] = useState<(() => void) | null>(null), safe = (go: () => void) => (dirty.current ? setAsking(() => go) : go());
  // vendido, ou apagado por outra pessoa
  useEffect(() => { if (open && herd.ready && !animal && !lot) setOpen(null); }, [open, animal, lot, herd.ready]);
  if (!pen) return <Page icon="cow" title="Pecuária" back={back} onBack={onBack}><p className="empty">{herd.manage ? 'Nenhum curral criado ainda. Abra Propriedades, no menu, e toque em Nova fazenda ou curral.' : 'Nenhum curral criado ainda. Quem cria é o Escritório.'}</p></Page>;
  const c: Ctx = { herd, pen, pens, areas, tanksOn, company, queue: queue ?? [], dirty, turn: onTurn, note: onNote };
  return (
    <Page icon="cow" title="Pecuária" back={open ? from || HERD_TABS[tab] : back} onBack={() => safe(() => (open ? setOpen(null) : onBack()))}>
      {asking && <Confirm title="Sair sem salvar?" text="O que você digitou ainda não foi lançado." ok="Sair sem salvar" onClose={() => setAsking(null)} onYes={async () => { dirty.current = false; asking(); }} />}
      {animal ? <AnimalCard key={animal.id} c={c} animal={animal} onOpen={setOpen} /> : lot ? <LotCard key={lot.id} c={c} lot={lot} onOpen={setOpen} /> : <>
        <div className="herd-head"><h2>{pens.length > 1 ? <select aria-label="Curral" value={pen.id} onChange={(e) => { setPenId(e.target.value); onPen(e.target.value); }}>{pens.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select> : pen.name}</h2>{herd.launch && herd.ready && countHeads(pen.id, herd.animals, herd.lots).total > 0 && <button className="turn-open" onClick={() => onTurn()}><Icon name="sync" />Girar animais</button>}
          <div className="tabs" role="tablist" ref={tabStrip}>{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => safe(() => setTab(t))}>{HERD_TABS[t]}</button>)}</div></div>
        {!herd.ready ? <p className="solo-soft">Carregando.</p> : <div key={pen.id}>
          {tab === 'animais' && <Animals c={c} onOpen={setOpen} />}
          {tab === 'lotes' && <Lots c={c} onOpen={setOpen} />}
          {tab === 'saude' && <Care c={c} onOpen={setOpen} />}
          {tab === 'trato' && <Feeding c={c} />}
          {tab === 'leite' && <Milk c={c} first={cow} />}
          {tab === 'custos' && <Money c={c} onOpen={setOpen} />}
          {tab === 'equipe' && herd.manage && <HerdCrew onNote={onNote} />}
        </div>}
      </>}
    </Page>
  );
}

const placeOf = (c: Ctx, a: Animal) => { const l = c.herd.lots.find((x) => x.id === a.lote), area = c.areas.find((p) => p.id === areaOf(a, c.herd.lots)); return [l?.nome, area && placeTitle(area)].filter(Boolean).join(', '); };
/** O que chama a atenção no animal. */
const Marks = ({ a }: { a: Animal }) => <span className="herd-marks">{held(a) && <i className="stop">Carência até {br(a.carencia_ate!).slice(0, 5)}</i>}{a.saude !== 'saudavel' && <i className={a.saude}>{HEALTH[a.saude]}</i>}{a.prenhe && <i className="carry">Prenhe{a.parto_previsto && `, ${br(a.parto_previsto).slice(0, 5)}`}</i>}{a.leite && !held(a) && <i>Dando leite</i>}</span>;
const AnimalRow = ({ c, a, onOpen }: { c: Ctx; a: Animal; onOpen: (id: string) => void }) => <li><button onClick={() => onOpen(a.id)}><b className="herd-tag">{a.numero}</b><span><strong>{a.nome || kindName(a)}</strong><small>{[a.nome && kindName(a), a.raca, a.nascimento && ageOf(a.nascimento), a.peso && `${num(a.peso)} kg`, placeOf(c, a)].filter(Boolean).join(', ')}</small></span><Marks a={a} /></button></li>;

const leftText = (a: Animal) => `${{ vendido: 'Vendido', morto: 'Morto', transferido: 'Transferido', outro: 'Baixa', ativo: '' }[a.situacao]}${a.baixa_em ? ` em ${br(a.baixa_em)}` : ''}`;
const SHOWN = 100;
function Animals({ c, onOpen }: { c: Ctx; onOpen: (id: string, gone?: Animal) => void }) {
  const [text, setText] = useState(''), [only, setOnly] = useState(''), [form, setForm] = useState(false), [tags, setTags] = useState<{ list: Animal[]; fresh?: boolean } | null>(null), [more, setMore] = useState(1), [gone, setGone] = useState<Animal[] | null>(null);
  const here = c.herd.animals.filter((a) => a.curral === c.pen.id), n = countHeads(c.pen.id, c.herd.animals, c.herd.lots), kinds = SPECIES.filter((s) => here.some((a) => a.especie === s.id)), filters: [string, string, (a: Animal) => boolean][] = [['saude', 'Precisam de cuidado', (a) => a.saude !== 'saudavel' || held(a)], ['prenhe', 'Prenhes', (a) => a.prenhe], ['leite', 'Dando leite', (a) => a.leite], ['oficial', 'Sem número oficial', (a) => !a.oficial && (a.especie === 'bovino' || a.especie === 'bufalo')], ...(kinds.length > 1 ? kinds.map((k): [string, string, (a: Animal) => boolean] => [k.id, k.name, (a) => a.especie === k.id]) : [])];
  const test = filters.find(([id]) => id === only)?.[2], byText = text.trim() ? new Set(matches(here.map((a): Option => ({ id: a.id, name: a.numero, hint: `${a.nome} ${a.raca} ${kindName(a)}`, also: bothNumbers(a) })), text).map((o) => o.id)) : null, found = here.filter((a) => (!test || test(a)) && (!byText || byText.has(a.id)));
  const loose = n.total - here.length, past = async () => { const { data } = await cloud!.from('animais').select('*').eq('curral', c.pen.id).neq('situacao', 'ativo').order('baixa_em', { ascending: false }).limit(200); setGone((data as Animal[] | null) ?? []); };
  return <>
    <div className="solo-title"><p className="solo-soft">{heads(n.total)}{loose > 0 && `, ${loose.toLocaleString('pt-BR')} em lotes sem cadastro um a um`}</p>{c.herd.manage && <button className="primary" onClick={() => setForm(true)}>Cadastrar animal</button>}</div>
    {here.length > 0 && <><input className="herd-find" type="search" aria-label="Procurar animal" placeholder="Brinco, número oficial, nome ou raça" value={text} onChange={(e) => { setText(e.target.value); setMore(1); }} />
      <div className="herd-qr"><button disabled={!found.length} onClick={() => setTags({ list: found })}><Icon name="qr" />QR Code {found.length === here.length ? 'de todos' : `destes ${found.length}`}</button></div>
      <div className="chips">{filters.filter(([, , f]) => here.some(f)).map(([id, name, f]) => <button key={id} aria-pressed={only === id} onClick={() => setOnly(only === id ? '' : id)}>{name} ({here.filter(f).length})</button>)}</div></>}
    {text.trim() && !found.length && !gone && <button className="os-link" onClick={past}>Procurar entre os que já saíram</button>}
    {found.length ? <ul className="herd-list">{found.slice(0, SHOWN * more).map((a) => <AnimalRow key={a.id} c={c} a={a} onOpen={onOpen} />)}</ul> : <p className="empty">{here.length ? 'Nenhum animal com este filtro.' : c.herd.manage ? 'Nenhum animal cadastrado neste curral. Cadastre um por um pelo número, ou crie um lote só com a quantidade.' : 'Nenhum animal cadastrado neste curral.'}</p>}
    {found.length > SHOWN * more && <button onClick={() => setMore(more + 1)}>Mostrar mais {Math.min(SHOWN, found.length - SHOWN * more)}</button>}
    <section>{gone ? <><h3>Vendidos, mortos e transferidos</h3>{(text.trim() ? gone.filter((a) => bothNumbers(a).toLowerCase().includes(text.trim().toLowerCase()) || a.nome.toLowerCase().includes(text.trim().toLowerCase())) : gone).length ? <ul className="herd-list">{(text.trim() ? gone.filter((a) => bothNumbers(a).toLowerCase().includes(text.trim().toLowerCase()) || a.nome.toLowerCase().includes(text.trim().toLowerCase())) : gone).map((a) => <li key={a.id}><button onClick={() => onOpen(a.id, a)}><b className="herd-tag">{a.numero}</b><span><strong>{a.nome || kindName(a)}</strong><small>{leftText(a)}</small></span></button></li>)}</ul> : <p className="solo-soft">Nenhum.</p>}</> : <button className="os-link" onClick={past}>Ver vendidos, mortos e transferidos</button>}</section>
    {form && <AnimalForm pens={c.pens} here={c.pen.id} areas={c.areas} herd={c.herd} onSaved={async (t) => { await c.herd.load(); c.note(t); }} onMade={(a) => setTags({ list: [a], fresh: true })} onClose={() => setForm(false)} />}
    {tags && <TagDialog list={tags.list} fresh={tags.fresh} company={c.company} onClose={() => setTags(null)} />}
  </>;
}

/** Histórico de um animal ou de um lote. No animal entram também os dos lotes em que ele estava na época. */
function useHistory(goal: Goal) {
  const id = 'animal' in goal ? goal.animal.id : goal.lot.id, lot = 'animal' in goal ? goal.animal.lote : null, [list, setList] = useState<HerdEvent[] | null>(null);
  const load = useCallback(async () => { const { data } = await ('animal' in goal ? cloud!.rpc('pecuaria_historia', { p_animal: id }).select(EVENT_COLUMNS) : cloud!.from('animais_eventos').select(EVENT_COLUMNS).eq('lote', id)).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(300); if (data) setList(data as unknown as HerdEvent[]); }, [id, lot]);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}
/** O que o sistema já sabia e não é um registro: nascimento, filhos e mudanças de lugar. */
type Fact = { id: string; data: string; title: string; text?: string; open?: Animal };
type Family = { mom?: Animal; dad?: Animal; gran?: Animal; kids: Animal[]; moves: { curral: string; lote: string | null; desde: string }[] };
/** Pais, avó, filhos e por onde passou, contando quem já saiu do rebanho. */
function useFamily(a: Animal, all: Animal[]): Family {
  const [gone, setGone] = useState<Animal[]>([]), [moves, setMoves] = useState<Family['moves']>([]), pool = useMemo(() => [...all, ...gone.filter((x) => !all.some((y) => y.id === x.id))], [all, gone]), by = (id?: string | null) => (id ? pool.find((x) => x.id === id) : undefined), mom = by(a.mae);
  useEffect(() => {
    let live = true;
    (async () => {
      const ids = [a.mae, a.pai].filter(Boolean), { data } = await cloud!.from('animais').select('*').neq('situacao', 'ativo').or([...(ids.length ? [`id.in.(${ids.join()})`] : []), `mae.eq.${a.id}`, `pai.eq.${a.id}`].join()).limit(300), got = Array.isArray(data) ? (data as Animal[]) : [];
      const gran = (all.find((x) => x.id === a.mae) ?? got.find((x) => x.id === a.mae))?.mae;
      if (gran && !all.some((x) => x.id === gran)) { const { data: g } = await cloud!.from('animais').select('*').eq('id', gran).limit(1); if (Array.isArray(g)) got.push(...(g as Animal[])); }
      if (live) setGone(got);
    })().catch(() => {});
    cloud!.from('animais_passagens').select('curral,lote,desde').eq('animal', a.id).order('desde').limit(200).then(({ data }) => { if (live && Array.isArray(data)) setMoves(data as Family['moves']); });
    return () => { live = false; };
  }, [a.id, a.mae, a.pai, a.lote, a.curral]);
  return { mom, dad: by(a.pai), gran: by(mom?.mae), kids: pool.filter((x) => x.mae === a.id || x.pai === a.id).sort((x, y) => (y.nascimento ?? '').localeCompare(x.nascimento ?? '')), moves };
}
function factsOf(a: Animal, f: Family, c: Ctx): Fact[] {
  const place = (m: Family['moves'][number]) => [c.herd.lots.find((l) => l.id === m.lote)?.nome, c.pens.length > 1 && c.pens.find((p) => p.id === m.curral)?.name].filter(Boolean).join(', ');
  return [
    ...(a.nascimento ? [{ id: 'nasceu', data: a.nascimento, title: 'Nasceu' }] : []),
    ...f.kids.filter((k) => k.nascimento).map((k) => ({ id: k.id, data: k.nascimento!, title: a.sexo === 'F' ? `Pariu ${k.sexo === 'F' ? 'uma fêmea' : 'um macho'}` : `Nasceu ${k.sexo === 'F' ? 'uma filha' : 'um filho'}`, open: k })),
    // a primeira passagem é o próprio cadastro
    ...f.moves.slice(1).filter((m, i) => m.lote !== f.moves[i].lote || m.curral !== f.moves[i].curral).map((m, i) => ({ id: `foi${i}`, data: m.desde, title: m.lote ? 'Mudou de lote' : 'Saiu do lote', text: place(m) })),
  ];
}
const shortDay = (d: string) => (d.slice(0, 4) === farmDay().slice(0, 4) ? br(d).slice(0, 5) : `${br(d).slice(0, 6)}${d.slice(2, 4)}`);
function History({ c, goal, list, facts = [], onOpen, reload }: { facts?: Fact[]; onOpen?: (id: string, a: Animal) => void; c: Ctx; goal: Goal; list: HerdEvent[] | null; reload: () => Promise<void> }) {
  const [undo, setUndo] = useState<HerdEvent | null>(null), { busy, error, act } = useAction(async () => { await Promise.all([reload(), c.herd.load()]); });
  if (!list) return <p className="solo-soft">Carregando.</p>;
  const ask = undo && <Confirm title={`Excluir ${EVENTS[undo.tipo].toLowerCase()}?`} text={`Registro de ${br(undo.data)}${undo.lote && 'animal' in goal ? ', feito para o lote inteiro' : ''}. ${['medicacao', 'vacina'].includes(undo.tipo) ? 'O que foi usado volta para o Estoque, e a carência é refeita.' : undo.tipo === 'baixa' ? 'O animal volta para o rebanho.' : ['saude', 'prenhez', 'parto'].includes(undo.tipo) ? 'Ele volta a ficar como estava antes deste registro.' : 'Isso fica na auditoria.'}`} ok="Excluir" onYes={() => act(async () => herdFail((await cloud!.rpc('pecuaria_desfazer', { p_id: undo.id })).error), 'Registro excluído. As contas foram refeitas.')} onClose={() => setUndo(null)} />;
  const rows = [...list.map((e) => ({ data: e.data, e, f: null })), ...facts.map((f) => ({ data: f.data, e: null, f }))].sort((a, b) => b.data.localeCompare(a.data));
  return <section><h3>Histórico</h3>{error && <p className="warn" role="alert">{error}</p>}
    {rows.length ? <ul className="beast-log">{rows.map(({ e, f }) => { if (!e) return <li key={f!.id}><time dateTime={f!.data} title={br(f!.data)}>{shortDay(f!.data)}</time><div><b>{f!.title}</b>{f!.text && <span className="ev-text">{f!.text}</span>}{f!.open && onOpen && <button className="os-link" onClick={() => onOpen(f!.open!.id, f!.open!)}>{animalTitle(f!.open)}</button>}</div></li>; const m = e.pecuaria_custos, money_ = m?.valor ?? m?.venda ?? m?.compra; return <li key={e.id}><time dateTime={e.data} title={br(e.data)}>{shortDay(e.data)}</time><div><b>{EVENTS[e.tipo]}{e.tipo === 'peso' && `, ${num(e.quantidade ?? 0)} kg`}{e.lote && 'animal' in goal && ' do lote'}</b>{e.texto && <span className="ev-text">{e.texto}</span>}
      <span>{[e.quantidade !== null && e.tipo !== 'peso' && (e.tipo !== 'baixa' || e.lote) && `${num(e.quantidade, 3)} ${e.unidade === 'cabeça' && e.quantidade !== 1 ? 'cabeças' : e.unidade}`, e.veterinario && `${e.veterinario}${e.crmv && `, CRMV ${e.crmv}`}`, e.ate && `até ${br(e.ate)}`, e.carencia_ate && `leite liberado em ${freeOn(e.carencia_ate)}`, e.carne_ate && `carne liberada em ${freeOn(e.carne_ate)}`, e.proxima && `próxima dose em ${br(e.proxima)}`, e.por_nome && `por ${e.por_nome}`].filter(Boolean).join(', ')}</span></div>
      <span>{money_ != null && `${m?.venda != null ? 'Venda ' : m?.compra != null ? 'Compra ' : ''}${money(Number(money_))}`}</span>{c.herd.manage && <More of={`${EVENTS[e.tipo]} de ${br(e.data)}`} disabled={busy} items={[{ label: 'Excluir', danger: true, run: () => setUndo(e) }]} />}</li>; })}</ul> : <p className="solo-soft">Nada registrado ainda.</p>}{ask}
  </section>;
}

function AnimalCard({ c, animal: a, onOpen }: { c: Ctx; animal: Animal; onOpen: (id: string | null, gone?: Animal) => void }) {
  const here = a.situacao === 'ativo', goal = useMemo<Goal>(() => ({ animal: a }), [a]), h = useHistory(goal), [kind, setKind] = useState<EventKind | null>(null), [form, setForm] = useState(false), [gone, setGone] = useState(false), [tag, setTag] = useState(false), { error, act } = useAction(c.herd.load);
  const lot = c.herd.lots.find((l) => l.id === a.lote), fam = useFamily(a, c.herd.animals), { mom, dad, gran, kids } = fam, came = h.list?.find((e) => e.tipo === 'chegada'), link = (x: Animal) => <button key={x.id} onClick={() => onOpen(x.id, x.situacao === 'ativo' ? undefined : x)}>{animalTitle(x)}</button>, weights = (h.list ?? []).filter((e) => e.tipo === 'peso' && e.animal === a.id), gain = weights.length > 1 ? Number(weights[0].quantidade) - Number(weights[1].quantidade) : null;
  const kinds: EventKind[] = !here ? [] : c.herd.manage ? ['medicacao', 'vacina', 'receita', 'saude', 'peso', ...(a.sexo === 'F' ? ['cobertura', 'prenhez', ...(a.prenhe ? ['parto'] : [])] as EventKind[] : []), 'nota', ...(came ? [] : ['chegada'] as EventKind[]), 'baixa'] : c.herd.launch ? ['medicacao', 'vacina', 'saude', 'peso', 'nota'] : [];
  const qr = tag && <TagDialog list={[a]} company={c.company} onClose={() => setTag(false)} />, spot = c.areas.find((x) => x.id === areaOf(a, c.herd.lots)), name = (k: EventKind) => (k === 'peso' ? 'Pesar' : k === 'saude' ? 'Mudar saúde' : k === 'nota' ? 'Anotar' : k === 'baixa' ? 'Dar baixa' : k === 'medicacao' ? 'Medicar' : EVENTS[k]);
  const forms = <>
    {kind && <EventForm key={kind} kind={kind} goal={goal} manage={c.herd.manage} onSaved={async (t) => { await Promise.all([h.load(), c.herd.load()]); c.note(t); }} onClose={() => setKind(null)} />}
    {form && <AnimalForm animal={a} pens={c.pens} here={c.pen.id} areas={c.areas} herd={c.herd} onSaved={async (t) => { await c.herd.load(); c.note(t); }} onClose={() => setForm(false)} />}
    {gone && <Confirm title={`Excluir ${animalTitle(a)}?`} text="Use só se foi cadastrado por engano. Se foi vendido ou morreu, use Dar baixa." ok="Excluir" onClose={() => setGone(false)} onYes={() => act(async () => { herdFail((await cloud!.from('animais').delete().eq('id', a.id)).error); onOpen(null); }, `${animalTitle(a)} excluído.`)} />}{qr}
  </>;
  const alert = [held(a) && `Leite só a partir de ${freeOn(a.carencia_ate!)}.`, held({ carencia_ate: a.carne_ate }) && `Não vender para abate antes de ${freeOn(a.carne_ate!)}.`].filter(Boolean).join(' '), state = a.saude !== 'saudavel' ? `${HEALTH[a.saude]}.` : '';
  return <>
    <div className="beast"><button type="button" className="qr" title="Baixar e imprimir" aria-label={`QR Code de ${animalTitle(a)}: baixar e imprimir`} onClick={() => setTag(true)}><TagCode id={a.id} /></button>
      <div><h2>{a.nome || kindName(a)} <span>{a.numero}</span></h2><p>{[[a.nome ? kindName(a) : '', a.raca].filter(Boolean).join(' '), a.nascimento && ageOf(a.nascimento), a.prenhe && `prenhe${a.parto_previsto ? `, parto em ${br(a.parto_previsto)}` : ''}`].filter(Boolean).join(', ')}</p></div>
      <div className="beast-acts">{here && c.herd.launch && <><button className="primary" onClick={() => setKind('medicacao')}>Medicar</button><button onClick={() => setKind('peso')}>Pesar</button><button onClick={() => c.turn(areaOf(a, c.herd.lots), a)}>Girar</button></>}
        <More of={animalTitle(a)} label="Mais" items={[...kinds.filter((k) => k !== 'medicacao' && k !== 'peso' && k !== 'baixa').map((k): MoreItem => ({ label: name(k), run: () => setKind(k) })), { label: 'Imprimir QR Code', run: () => setTag(true) }, here && c.herd.manage && { label: 'Editar, trocar de lote ou de lugar', run: () => setForm(true) }, here && c.herd.manage && { label: 'Dar baixa', danger: true, run: () => setKind('baixa') }, here && c.herd.manage && h.list?.every((e) => e.tipo === 'chegada') && { label: 'Excluir', danger: true, run: () => setGone(true) }]} /></div></div>
    {!here && <p className="herd-stop"><b>{leftText(a)}.</b>{c.herd.manage && ' Foi engano? Exclua o registro de baixa no histórico, e ele volta para o rebanho.'}</p>}
    {here && (alert || state) && <p className="herd-stop" role="alert">{alert && <b>{alert}</b>} {state}</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="beast-body"><History c={c} goal={goal} list={h.list} facts={factsOf(a, fam, c)} onOpen={(id, x) => onOpen(id, x.situacao === 'ativo' ? undefined : x)} reload={h.load} />
      <section><h3>Ficha</h3><dl>{([['Número do brinco', a.numero], ['Número oficial', a.oficial || ((a.especie === 'bovino' || a.especie === 'bufalo') && 'a preencher')], ['Peso', a.peso && `${num(a.peso)} kg${gain !== null ? `, ${gain >= 0 ? '+' : ''}${num(gain, 1)}` : ''}`], ['Lote', lot && <button onClick={() => onOpen(lot.id)}>{lot.nome}</button>], ['Lugar', spot && placeTitle(spot)], ['Leite', a.leite && 'Em lactação'], ['Nascimento', a.nascimento && br(a.nascimento)], ['Mãe', mom && link(mom)], ['Pai', dad ? link(dad) : a.pai_nome], ['Avó materna', gran && link(gran)], ['Filhos', kids.length > 0 && kids.map(link)], ['Veio de', came && `${came.texto}, em ${br(came.data)}`], ['Observação', a.observacao]] as [string, ReactNode][]).map(([k, v]) => (v ? <div key={k}><dt>{k}</dt><dd>{v}</dd></div> : null))}</dl></section></div>
    {forms}
  </>;
}

function Lots({ c, onOpen }: { c: Ctx; onOpen: (id: string) => void }) {
  const [form, setForm] = useState(false), [add, setAdd] = useState(false), stop = (l: Lot) => (l.ativo ? heldIn(l, c.herd.animals.filter((a) => a.lote === l.id)) : 0), mine = c.herd.lots.filter((l) => l.curral === c.pen.id), n = countHeads(c.pen.id, c.herd.animals, c.herd.lots), row = (l: Lot) => { const area = c.areas.find((p) => p.id === l.area); return <li key={l.id} className={l.ativo ? '' : 'os-off'}><button onClick={() => onOpen(l.id)}><b className="herd-tag">{n.lot.get(l.id) ?? 0}</b><span><strong>{l.nome}{!l.ativo && ' (encerrado)'}</strong><small>{[SPECIES.find((s) => s.id === l.especie)?.name, area && placeTitle(area), l.cabecas > 0 && `${l.cabecas} sem número`, l.ativo && !n.lot.get(l.id) && 'vazio'].filter(Boolean).join(', ')}</small></span>{stop(l) > 0 && <span className="herd-marks"><i className="stop">{stop(l)} em carência</i></span>}</button></li>; };
  return <>
    <div className="solo-title"><p className="solo-soft">{mine.length > 0 && `${mine.length} ${mine.length === 1 ? 'lote' : 'lotes'}`}</p><div className="row">{c.herd.manage && <button className="primary" onClick={() => setForm(true)}>Novo lote</button>}</div></div>
    {mine.length ? <ul className="herd-list">{[...mine.filter((l) => l.ativo), ...mine.filter((l) => !l.ativo)].map(row)}</ul> : <p className="empty">Nenhum lote neste curral.{c.herd.manage && ' Toque em Novo lote e escolha os animais que fazem parte dele.'}</p>}
    {form && <LotForm herd={c.herd} pens={c.pens} here={c.pen.id} areas={c.areas} onAnimal={() => { setForm(false); setAdd(true); }} onSaved={async (t, id) => { await c.herd.load(); c.note(t); onOpen(id); }} onClose={() => setForm(false)} />}
    {add && <AnimalForm pens={c.pens} here={c.pen.id} areas={c.areas} herd={c.herd} onSaved={async (t) => { await c.herd.load(); c.note(t); }} onClose={() => { setAdd(false); setForm(true); }} />}
  </>;
}
function LotCard({ c, lot: l, onOpen }: { c: Ctx; lot: Lot; onOpen: (id: string | null) => void }) {
  const goal = useMemo<Goal>(() => ({ lot: l }), [l]), h = useHistory(goal), [kind, setKind] = useState<EventKind | null>(null), [form, setForm] = useState(false), [gone, setGone] = useState(false), { busy, error, act } = useAction(c.herd.load), inside = c.herd.animals.filter((a) => a.lote === l.id), all = inside.length + l.cabecas, spots = (() => { const m = new Map<string | null, number>(); for (const a of inside) { const k = areaOf(a, c.herd.lots); m.set(k, (m.get(k) ?? 0) + 1); } for (const [k, n] of looseAt(l)) m.set(k, (m.get(k) ?? 0) + n); return [...m].sort((a, b) => b[1] - a[1]); })(), spot = (k: string | null) => { const p = c.areas.find((x) => x.id === k); return p ? placeTitle(p) : 'sem lugar definido'; };
  const stop = l.ativo ? heldIn(l, inside) : 0, until = [held(l) && l.cabecas > 0 ? l.carencia_ate! : '', ...inside.filter((a) => held(a)).map((a) => a.carencia_ate!)].sort().at(-1), meat = [l.cabecas > 0 ? l.carne_ate : null, ...inside.map((a) => a.carne_ate)].filter((d): d is string => held({ carencia_ate: d })).sort().at(-1), health: EventKind[] = inside.length ? ['saude'] : [];
  // vazio, não há quem medicar
  const kinds: EventKind[] = !l.ativo ? [] : !all ? ['nota'] : c.herd.manage ? ['medicacao', 'vacina', 'receita', ...health, 'nota', ...(l.cabecas ? ['baixa'] as EventKind[] : [])] : c.herd.launch ? ['medicacao', 'vacina', ...health, 'nota'] : [];
  return <>
    <div className="solo-title"><div><h2>{goalName(goal)}</h2><p className="solo-soft">{[heads(all), l.cabecas > 0 && inside.length > 0 && `${l.cabecas} sem número`, spots.length === 1 && spot(spots[0][0])].filter(Boolean).join(', ')}</p>{spots.length > 1 && <p className="lot-spots">{spots.map(([k, n]) => <span key={k ?? ''}><b>{n}</b> {spot(k)}</span>)}</p>}</div>
      {c.herd.launch && (c.herd.manage || l.ativo) && <div className="beast-acts">{l.ativo && (all > 0 ? <button className="primary" onClick={() => setKind('medicacao')}>Medicar</button> : c.herd.manage && <button className="primary" onClick={() => setForm(true)}>Escolher animais</button>)}{l.ativo && all > 0 && <button onClick={() => c.turn(spots[0]?.[0] ?? null)}>Girar</button>}
        <More of={l.nome} label="Mais" disabled={busy} items={[...kinds.filter((k) => k !== 'medicacao' && k !== 'baixa').map((k): MoreItem => ({ label: k === 'saude' ? 'Mudar saúde' : k === 'nota' ? 'Anotar' : EVENTS[k], run: () => setKind(k) })), c.herd.manage && l.ativo && { label: 'Editar lote e animais', run: () => setForm(true) }, kinds.includes('baixa') && { label: 'Dar baixa', danger: true, run: () => setKind('baixa') }, c.herd.manage && { label: l.ativo ? 'Encerrar lote' : 'Reabrir', run: () => act(async () => { herdFail((await cloud!.from('lotes').update({ ativo: !l.ativo }).eq('id', l.id)).error); c.note(l.ativo ? 'Lote encerrado.' : 'Lote reaberto.'); }) }, c.herd.manage && !all && h.list?.length === 0 && { label: 'Excluir', danger: true, run: () => setGone(true) }]} /></div>}</div>
    {stop > 0 && <p className="herd-stop" role="alert"><b>Leite em carência: {stop === all ? 'o lote todo' : heads(stop)}.</b> Liberado em {freeOn(until!)}.</p>}
    {l.ativo && meat && <p className="herd-stop" role="alert"><b>Carência da carne.</b> Há animal que não pode ir para abate antes de {freeOn(meat)}.</p>}
    {l.ativo && !all && <p className="empty">{c.herd.manage ? 'Lote vazio. Toque em Escolher animais para dizer quem faz parte dele. Depois dá para medicar, girar e tratar todos de uma vez.' : 'Lote vazio. Quem escolhe os animais é o Escritório.'}</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    {inside.length > 0 && <section><div className="solo-title"><h3>Animais do lote</h3>{c.herd.manage && l.ativo && <button onClick={() => setForm(true)}>Escolher animais</button>}</div><ul className="herd-list">{inside.map((a) => <AnimalRow key={a.id} c={c} a={a} onOpen={onOpen} />)}</ul></section>}
    <History c={c} goal={goal} list={h.list} reload={h.load} />
    {kind && <EventForm key={kind} kind={kind} goal={goal} manage={c.herd.manage} onSaved={async (t) => { await Promise.all([h.load(), c.herd.load()]); c.note(t); }} onClose={() => setKind(null)} />}
    {gone && <Confirm title={`Excluir ${l.nome}?`} text="O lote está vazio e sem histórico." ok="Excluir" onClose={() => setGone(false)} onYes={() => act(async () => { herdFail((await cloud!.from('lotes').delete().eq('id', l.id)).error); onOpen(null); }, `${l.nome} excluído.`)} />}
    {form && <LotForm lot={l} herd={c.herd} pens={c.pens} here={c.pen.id} areas={c.areas} onSaved={async (t) => { await c.herd.load(); c.note(t); }} onClose={() => setForm(false)} />}
  </>;
}

function Care({ c, onOpen }: { c: Ctx; onOpen: (id: string) => void }) {
  const here = c.herd.animals.filter((a) => a.curral === c.pen.id), n = countHeads(c.pen.id, c.herd.animals, c.herd.lots), lots = c.herd.lots.filter((l) => l.curral === c.pen.id && l.ativo && (n.lot.get(l.id) ?? 0) > 0), [next, setNext] = useState<HerdEvent[] | null>(null), [given, setGiven] = useState<HerdEvent[]>([]), [recipes, setRecipes] = useState<HerdEvent[]>([]), day = farmDay(), name = (e: HerdEvent) => { const a = here.find((x) => x.id === e.animal), l = lots.find((x) => x.id === e.lote); return a ? goalName({ animal: a }) : l ? goalName({ lot: l }) : null; };
  useEffect(() => {
    // pelo animal, e não pelo curral do registro: quem mudou de curral leva a dose marcada junto
    let on = true; const base = () => cloud!.from('animais_eventos').select(EVENT_COLUMNS);
    every<HerdEvent>((x, y) => base().gte('proxima', farmDay(-30)).order('proxima').order('id').range(x, y)).then(async (data) => {
      const list = data ?? [], since = list.map((e) => e.data).sort()[0], after = since ? (await every<HerdEvent>((x, y) => base().in('tipo', ['vacina', 'medicacao']).gte('data', since).order('data', { ascending: false }).order('id').range(x, y))) ?? [] : [];
      if (on) { setGiven(after); setNext(list); }
    });
    base().eq('tipo', 'receita').order('data', { ascending: false }).limit(200).then(({ data }) => { if (on) setRecipes((data as unknown as HerdEvent[] | null) ?? []); });
    return () => { on = false; };
  }, [c.pen.id, c.herd.animals, c.herd.lots]);
  // depois de aplicar o mesmo produto de novo, com ou sem outra dose marcada, a anterior sai da lista
  const doses = (next ?? []).filter((e) => name(e) && !given.some((o) => o.id !== e.id && o.animal === e.animal && o.lote === e.lote && (o.item && e.item ? o.item === e.item : o.texto === e.texto) && o.data > e.data)), told = recipes.filter((e) => name(e)).slice(0, 20), loose = lots.filter((l) => l.cabecas > 0 && held(l));
  const box = (title: string, list: ReactNode[], none?: string) => (list.length || none ? <section><h3>{title}{list.length > 0 && ` (${list.length})`}</h3>{list.length ? <ul className="herd-list">{list}</ul> : <p className="solo-soft">{none}</p>}</section> : null), dose = (e: HerdEvent, when: ReactNode) => <li key={e.id}><button onClick={() => onOpen((e.animal ?? e.lote)!)}><span><strong>{name(e)}</strong><small>{e.texto}</small></span><span className="herd-marks">{when}</span></button></li>;
  const calm = !here.some((a) => a.saude !== 'saudavel' || held(a) || a.prenhe) && next && !doses.length && !told.length && !loose.length;
  return <>
    {calm && <p className="empty">Tudo em dia neste curral: ninguém em tratamento, em carência ou com dose marcada. Para registrar, abra o animal ou o lote.</p>}
    {box('Leite em carência, não pode ir para o tanque', [...here.filter((a) => held(a)).map((a) => <AnimalRow key={a.id} c={c} a={a} onOpen={onOpen} />), ...loose.map((l) => <li key={l.id}><button onClick={() => onOpen(l.id)}><b className="herd-tag">{l.cabecas}</b><span><strong>Lote {l.nome}</strong><small>Animais sem número</small></span><span className="herd-marks"><i className="stop">Carência até {br(l.carencia_ate!).slice(0, 5)}</i></span></button></li>)])}
    {box('Em tratamento ou observação', here.filter((a) => a.saude !== 'saudavel').map((a) => <AnimalRow key={a.id} c={c} a={a} onOpen={onOpen} />))}
    {box('Próximas doses', doses.map((e) => dose(e, <i className={e.proxima! < day ? 'stop' : ''}>{e.proxima! < day ? `Atrasada, era ${br(e.proxima!)}` : e.proxima === day ? 'Hoje' : br(e.proxima!)}</i>)))}
    {box('Prenhes', here.filter((a) => a.prenhe).sort((a, b) => (a.parto_previsto ?? '9').localeCompare(b.parto_previsto ?? '9')).map((a) => <AnimalRow key={a.id} c={c} a={a} onOpen={onOpen} />))}
    {box('Últimas receitas', told.map((e) => dose(e, <i>{br(e.data)}, {e.veterinario}</i>)))}
  </>;
}

/** Lotes com animais e o curral inteiro, para escolher escrevendo. No leite, só quem dá leite. */
const targets = (c: Ctx, milk = false): Option[] => {
  const n = countHeads(c.pen.id, c.herd.animals, c.herd.lots), gives = (a: Animal) => !milk || (a.sexo === 'F' && MILKS.includes(a.especie)), mine = c.herd.animals.filter((a) => a.curral === c.pen.id && gives(a));
  const lots = c.herd.lots.filter((l) => l.curral === c.pen.id && l.ativo && (mine.some((a) => a.lote === l.id) || (l.cabecas > 0 && (!milk || MILKS.includes(l.especie) || l.especie === 'outro'))));
  return [...lots.map((l) => ({ id: l.id, name: l.nome, hint: heads(n.lot.get(l.id) ?? 0) })), ...(mine.length || lots.length ? [{ id: 'todos', name: 'Curral inteiro', hint: heads(n.total) }] : [])];
};
const Choice = ({ label, list, value, onChange }: { label: string; list: Option[]; value: string; onChange: (v: string) => void }) => (list.length <= 6 ? <div><span className="os-label">{label}</span><div className="herd-pick" role="group" aria-label={label}>{list.map((o) => <button type="button" key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.name}<small>{o.hint}</small></button>)}</div></div> : <Pick id="herd-to" label={label} placeholder="Escreva o nome" none="Nenhum com este nome." list={list} value={value} onChange={onChange} />);
function useHerdTanks(kind: HerdTank['tipo'], on: boolean, queue: Kept[]) {
  const [got, setList] = useState<HerdTank[] | null>(null), list = useMemo(() => got && got.map((t) => ({ ...t, tem: t.tem + keptIn(t.id, queue) })), [got, queue]), load = useCallback(async () => { if (!on) return setList([]); const data = await cached<HerdTank[]>('toneis', () => cloud!.rpc('pecuaria_toneis')); if (data) setList(data.filter((t) => t.tipo === kind).map((t) => ({ ...t, tem: Number(t.tem), capacidade: Number(t.capacidade) }))); }, [kind, on]);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}
/** Sem sinal: diz que não se perdeu. */
const KEPT = '. Está guardado neste celular e vai sozinho quando o sinal voltar';
const NoTank = ({ c, what }: { c: Ctx; what: string }) => <p className="empty">{c.tanksOn ? `Nenhum ${what} criado. ${c.herd.manage ? 'Crie em Silos e tonéis, no menu.' : 'Quem cria é o Escritório.'}` : 'Para isto, a empresa precisa de Silos e tonéis. Fale com o suporte.'}</p>;
const Sent = ({ children }: { children: ReactNode }) => <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div>{children}</div></div>;
/** O tanque deste curral vem primeiro. */
const mineFirst = (list: HerdTank[], pen: string) => [...list].sort((a, b) => Number(b.centro === pen) - Number(a.centro === pen));

type Feed = { id: string; tonel: string; quantidade: number; data: string; destino: string; observacao: string; por_nome: string; criado_em: string; tonel_custos?: { valor: number | null } | null };
function Feeding({ c }: { c: Ctx }) {
  const tanks = useHerdTanks('beneficiamento', c.tanksOn, c.queue), list = useMemo(() => mineFirst(tanks.list ?? [], c.pen.id), [tanks.list, c.pen.id]), [tank, setTank] = useState(''), one = list.find((t) => t.id === tank) ?? list[0], goals = targets(c), [to, setTo] = useState(''), goal = goals.length === 1 ? goals[0].id : goals.some((g) => g.id === to) ? to : '', [amount, setAmount] = useState(''), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [done, setDone] = useState(''), [moves, setMoves] = useState<Feed[] | null>(null);
  const loadMoves = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,tonel,quantidade,data,destino,observacao,por_nome,criado_em,tonel_custos(valor)').eq('curral', c.pen.id).eq('tipo', 'saida').order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(100); if (data) setMoves(data as unknown as Feed[]); }, [c.pen.id]);
  useEffect(() => { if (c.tanksOn) loadMoves(); }, [loadMoves, c.tanksOn]);
  const { busy, error, act } = useAction(async () => { await Promise.all([tanks.load(), loadMoves()]); }), kg = parseNum(amount), wrong = !((kg ?? 0) > 0) ? 'Digite quantos quilos.' : kg! > (one?.tem ?? 0) + 0.05 ? `Só tem ${num(one?.tem ?? 0, 0)} kg.` : !goals.length ? 'Nenhum animal neste curral. Cadastre os animais ou um lote antes.' : !goal ? 'Escolha para qual lote foi.' : '';
  const today = (moves ?? []).filter((m) => m.data === farmDay()).reduce((n, m) => n + Number(m.quantidade), 0);
  function send(e: FormEvent) {
    e.preventDefault(); setTried(true); setDone('');
    if (wrong) return;
    act(async () => { const r = await launch({ id, name: 'tonel_mover', text: `Trato, ${num(kg!, 1)} kg`, args: { p_tonel: one.id, p_tipo: 'saida', p_quilos: kg, p_data: farmDay(), p_observacao: note.trim(), p_curral: c.pen.id, p_lote: goal === 'todos' ? null : goal } }); herdFail(r.error); setDone(`${num(kg!, 1)} kg para ${goals.find((g) => g.id === goal)!.name}${r.kept ? KEPT : ''}`); setId(crypto.randomUUID()); setAmount(''); setNote(''); setTo(''); setTried(false); });
  }
  useEffect(() => { c.dirty.current = !!amount.trim(); return () => { c.dirty.current = false; }; }, [amount]);
  if (!tanks.list) return <p className="solo-soft">Carregando.</p>;
  if (!list.length) return <NoTank c={c} what="silo de ração" />;
  return <>
    {done && <Sent><b>{done.endsWith(KEPT) ? 'Trato guardado' : 'Saída registrada'}</b><p>{done}</p></Sent>}
    <div className="herd-work">
      <div className="herd-tanks">{list.map((t) => <button key={t.id} type="button" aria-pressed={one.id === t.id} onClick={() => setTank(t.id)}><Vessel kind="beneficiamento" color={tankOf('beneficiamento').color} level={t.tem / t.capacidade} label={t.nome} /><b>{t.nome}</b><span>Tem {num(t.tem, 0)} kg</span></button>)}</div>
      {c.herd.launch && <form className="tank-form" onSubmit={send} noValidate>
        <label>Quanto foi dado (kg)<input id="feed-kg" inputMode="decimal" maxLength={8} autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(''); }} /></label>
        {goals.length > 1 && <Choice label="Para quem" list={goals} value={to} onChange={setTo} />}
        <label>Observação (opcional)<input maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}{error && <p className="warn" role="alert">{error}</p>}
        <button className="primary big" disabled={busy}>{busy ? 'Registrando' : 'Saída'}</button>
      </form>}
    </div>
    {moves && moves.length > 0 && <section><h3>Tratos{today > 0 && `, hoje ${num(today, 1)} kg`}</h3><ul className="os-list">{moves.map((m) => <li key={m.id}><div><b>{num(Number(m.quantidade), 1)} kg, {m.destino}</b><span>{[br(m.data), m.observacao, m.por_nome && `por ${m.por_nome}`].filter(Boolean).join(', ')}</span>{c.herd.money && <span>{m.tonel_custos?.valor != null ? money(Number(m.tonel_custos.valor)) : 'Sem preço: informe em Silos e tonéis'}</span>}</div></li>)}</ul><p className="solo-soft">{c.herd.manage ? 'Lançou errado? Abra o silo em Silos e tonéis e exclua a saída.' : c.herd.launch ? 'Lançou errado? Fale com o Escritório.' : ''}</p></section>}
  </>;
}

type MilkDay = { data: string; n: number; tanque: number; medida: number; descarte: number };
const DEST: Record<Milking['destino'], string> = { tanque: 'Tanque', medida: 'Só medição', descarte: 'Descarte' };
function Milk({ c, first }: { c: Ctx; /** Veio com o número da vaca. */ first?: string }) {
  const tanks = useHerdTanks('leite', c.tanksOn, c.queue), list = useMemo(() => mineFirst(tanks.list ?? [], c.pen.id), [tanks.list, c.pen.id]), [tank, setTank] = useState(''), one = list.find((t) => t.id === tank) ?? list[0], goals = targets(c, true), cows = c.herd.animals.filter((a) => a.curral === c.pen.id && a.sexo === 'F' && MILKS.includes(a.especie)).sort((a, b) => +b.leite - +a.leite);
  const [each, setEach] = useState(!!first), [to, setTo] = useState(''), goal = goals.length === 1 ? goals[0].id : goals.some((g) => g.id === to) ? to : '', [cow, setCow] = useState(first ?? ''), [turn, setTurn] = useState<Milking['turno']>(() => (new Date().getHours() < 12 ? 'manha' : 'tarde')), [amount, setAmount] = useState(''), [dest, setDest] = useState<Milking['destino'] | ''>(''), [apart, setApart] = useState(false), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [done, setDone] = useState(''), [rows, setRows] = useState<Milking[] | null>(null), [undo, setUndo] = useState<Milking | null>(null);
  /** As ordenhas dos dias abertos na tela. A soma de cada dia vem pronta do servidor: com medição por vaca, 1.000 linhas não davam 3 dias. */
  const [sums, setSums] = useState<MilkDay[] | null>(null), opened = useRef(new Set<string>());
  const loadDay = useCallback((day: string) => every<Milking>((x, y) => cloud!.from('ordenhas').select('id,animal,lote,data,turno,litros,destino,movimento,por_nome').eq('curral', c.pen.id).eq('data', day).order('criado_em', { ascending: false }).order('id').range(x, y)), [c.pen.id]);
  const loadRows = useCallback(async () => {
    const { data } = await cloud!.rpc('pecuaria_leite_dias', { p_curral: c.pen.id, p_desde: farmDay(-30) });
    if (!Array.isArray(data)) return;
    const list = data as MilkDay[];
    if (list.length && !opened.current.size) opened.current.add(list[0].data);
    if (list[0]?.data === farmDay()) opened.current.add(list[0].data);
    const got = await Promise.all([...opened.current].filter((d) => list.some((x) => x.data === d)).map(loadDay));
    setSums(list); setRows(got.flatMap((l) => l ?? []));
  }, [c.pen.id, loadDay]);
  const showDay = async (day: string) => { if (opened.current.has(day)) return; opened.current.add(day); const l = await loadDay(day); if (l) setRows((old) => [...(old ?? []).filter((r) => r.data !== day), ...l]); else opened.current.delete(day); };
  useEffect(() => { loadRows(); }, [loadRows]);
  const target = dest || (each || !list.length ? 'medida' : 'tanque'), chosen = cows.find((a) => a.id === cow), stuck = target !== 'tanque' ? [] : each ? (chosen && held(chosen) ? [chosen.numero] : []) : [...cows.filter((a) => held(a) && (goal === 'todos' || a.lote === goal)).map((a) => a.numero), ...c.herd.lots.filter((l) => l.curral === c.pen.id && l.ativo && l.cabecas > 0 && held(l) && (goal === 'todos' || l.id === goal)).map((l) => `lote ${l.nome}`)], q = parseNum(amount);
  const { busy, error, act } = useAction(async () => { await Promise.all([tanks.load(), loadRows()]); }), wrong = !goals.length ? 'Nenhuma fêmea que dê leite neste curral. Cadastre os animais ou um lote antes.' : each && !chosen ? 'Escolha a vaca.' : !each && !goal ? 'Escolha o lote.' : !((q ?? 0) > 0) ? 'Digite quantos litros.' : each && stuck.length ? 'Esta vaca está em carência. O leite dela não pode ir para o tanque.' : stuck.length && !apart ? 'Confirme que as vacas em carência foram separadas.' : '';
  /** Número que não combina: pede para conferir uma vez, e deixa registrar. */
  const [twice, setTwice] = useState(''), whom = each ? cow : goal;
  useEffect(() => {
    setTwice(''); if (!whom) return;
    let on = true; const q0 = cloud!.from('ordenhas').select('litros,por_nome').eq('curral', c.pen.id).eq('data', farmDay()).eq('turno', turn), of = each ? q0.eq('animal', whom) : whom === 'todos' ? q0.is('animal', null).is('lote', null) : q0.is('animal', null).eq('lote', whom);
    of.limit(20).then(({ data }) => { if (!on || !Array.isArray(data) || !data.length) return; const l = data as { litros: number; por_nome: string }[]; setTwice(`${each ? 'Esta vaca' : whom === 'todos' ? 'O curral' : 'Este lote'} já tem ${num(l.reduce((n, x) => n + Number(x.litros), 0), 1)} litros hoje, no turno da ${TURNS[turn].toLowerCase()}${l[0].por_nome ? `, por ${l[0].por_nome}` : ''}. Se for outra ordenha, registre: os dois valores somam.`); });
    return () => { on = false; };
  }, [each, whom, turn, id, c.pen.id]);
  const [sure, setSure] = useState(''), room = one ? Math.max(0, (one.capacidade - one.tem) / DENSITY.leite!) : 0, odd = !((q ?? 0) > 0) ? '' : target === 'tanque' && one && q! > room + 0.5 ? `Só cabem mais ${num(room, 0)} litros no ${one.nome}. Confira o número.` : each && q! > 100 ? 'É muito leite para uma vaca só. Confira o número.' : twice, unsure = !!odd && sure !== amount;
  function send(e: FormEvent) {
    e.preventDefault(); setTried(true); setDone('');
    if (wrong) return;
    if (unsure) return setSure(amount);
    act(async () => { const r = await launch({ id, name: 'pecuaria_ordenha', text: `Ordenha, ${num(q!, 1)} litros${each ? `, ${chosen!.numero}` : ''}`, args: { p_curral: c.pen.id, p_lote: !each && goal !== 'todos' ? goal : null, p_animal: each ? cow : null, p_data: farmDay(), p_turno: turn, p_litros: q, p_destino: target, p_tonel: target === 'tanque' ? one.id : null, p_separadas: apart } }); herdFail(r.error); setDone(`${num(q!, 1)} litros, ${each ? `${kindName(chosen!).toLowerCase()} ${chosen!.numero}` : goals.find((g) => g.id === goal)!.name}${r.kept ? KEPT : ''}`); setId(crypto.randomUUID()); setAmount(''); setCow(''); setApart(false); setTried(false); });
  }
  const linesOf = (day: string) => (rows ?? []).filter((r) => r.data === day), who = (r: Milking) => { const a = c.herd.animals.find((x) => x.id === r.animal), l = c.herd.lots.find((x) => x.id === r.lote); return a ? `${kindName(a)} ${animalTitle(a)}` : r.animal ? 'Animal que já saiu' : l ? l.nome : 'Curral inteiro'; };
  useEffect(() => { c.dirty.current = !!amount.trim(); return () => { c.dirty.current = false; }; }, [amount]);
  if (!tanks.list) return <p className="solo-soft">Carregando.</p>;
  return <>
    {done && <Sent><b>{done.endsWith(KEPT) ? 'Ordenha guardada' : 'Ordenha registrada'}</b><p>{done}</p></Sent>}
    {c.herd.launch && <div className="herd-work">
      {list.length > 0 && <div className="herd-tanks">{list.map((t) => <button key={t.id} type="button" aria-pressed={target === 'tanque' && one.id === t.id} onClick={() => { setTank(t.id); setDest('tanque'); }}><Vessel kind="leite" color={tankOf('leite').color} level={t.tem / t.capacidade} label={t.nome} /><b>{t.nome}</b><span>Tem {num(t.tem / 1.03, 0)} litros</span></button>)}</div>}
      <form className="tank-form" onSubmit={send} noValidate>
        {!list.length && <p>Sem tanque de leite criado: a ordenha fica só como medição.</p>}
        <div className="herd-pick" role="group" aria-label="O que está sendo lançado"><button type="button" aria-pressed={!each} onClick={() => { setEach(false); setDest(''); }}>Do lote<small>Total da ordenha</small></button><button type="button" aria-pressed={each} onClick={() => { setEach(true); setDest(''); }}>De uma vaca<small>Para saber quanto cada uma dá</small></button></div>
        {each ? <Pick id="milk-cow" label="Qual vaca" placeholder="Número ou nome" none="Nenhuma fêmea com este número neste curral." list={cows.map((a) => ({ id: a.id, name: animalTitle(a), hint: held(a) ? 'Em carência' : kindName(a), also: bothNumbers(a) }))} value={cow} onChange={setCow} /> : goals.length > 1 && <Choice label="De quem" list={goals} value={to} onChange={setTo} />}
        <div className="herd-pick" role="group" aria-label="Turno">{(Object.keys(TURNS) as Milking['turno'][]).map((t) => <button type="button" key={t} aria-pressed={turn === t} onClick={() => setTurn(t)}>{TURNS[t]}</button>)}</div>
        <label>Quantos litros<input id="milk-l" inputMode="decimal" maxLength={8} autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(''); }} /></label>
        <div className="herd-pick" role="group" aria-label="Para onde vai o leite">{(Object.keys(DEST) as Milking['destino'][]).filter((d) => d !== 'tanque' || list.length > 0).map((d) => <button type="button" key={d} aria-pressed={target === d} onClick={() => setDest(d)}>{DEST[d]}</button>)}</div>
        {each && target === 'medida' && list.length > 0 && <small>A medição não entra no tanque, para não contar o mesmo leite duas vezes com o total do lote.</small>}
        {stuck.length > 0 && <div className="herd-stop" role="alert"><b>Em carência: {stuck.join(', ')}</b><p>{each ? 'Escolha Descarte ou Só medição.' : 'O leite delas não pode ir para o tanque.'}</p>{!each && <label className="check"><input type="checkbox" checked={apart} onChange={(e) => setApart(e.target.checked)} />Separei o leite delas</label>}</div>}
        {odd && sure === amount && <p className="warn" role="alert">{odd}</p>}{tried && wrong && <p className="warn" role="alert">{wrong}</p>}{error && <p className="warn" role="alert">{error}</p>}
        <button className="primary big" disabled={busy}>{busy ? 'Registrando' : odd && sure === amount ? 'Está certo, registrar' : 'Registrar ordenha'}</button>
      </form>
    </div>}
    {sums && sums.length > 0 ? <section><h3>Últimos 30 dias</h3>{sums.map((d, i) => <details key={d.data} className="milk-day" open={i === 0} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) showDay(d.data); }}><summary><b>{d.data === farmDay() ? 'Hoje' : br(d.data)}</b><span>{[Number(d.tanque) > 0 && `${num(Number(d.tanque), 1)} litros no tanque`, Number(d.medida) > 0 && `${num(Number(d.medida), 1)} medidos`, Number(d.descarte) > 0 && `${num(Number(d.descarte), 1)} descartados`].filter(Boolean).join(', ')}</span></summary>{!linesOf(d.data).length && <p className="solo-soft">Carregando.</p>}<ul className="os-list">{linesOf(d.data).map((r) => <li key={r.id}><div><b>{num(Number(r.litros), 1)} litros, {who(r)}</b><span>{[TURNS[r.turno], r.destino === 'tanque' && !r.movimento ? 'a entrada foi excluída do tanque' : DEST[r.destino].toLowerCase(), r.por_nome && `por ${r.por_nome}`].filter(Boolean).join(', ')}</span></div>{c.herd.manage && <div className="acts"><More of={`ordenha de ${br(r.data)}`} disabled={busy} items={[{ label: 'Excluir', danger: true, run: () => setUndo(r) }]} /></div>}</li>)}</ul></details>)}</section> : sums && !c.herd.launch && <p className="empty">Nenhuma ordenha nos últimos 30 dias.</p>}
    {undo && <Confirm title="Excluir esta ordenha?" text={`${num(Number(undo.litros), 1)} litros, ${who(undo)}.${undo.movimento ? ' O leite também sai do tanque.' : ''}`} ok="Excluir" onYes={() => act(async () => herdFail((await cloud!.rpc('pecuaria_ordenha_desfazer', { p_id: undo.id })).error), 'Ordenha excluída.')} onClose={() => setUndo(null)} />}
  </>;
}

function Money({ c, onOpen }: { c: Ctx; onOpen: (id: string) => void }) {
  const [from, setFrom] = useState(() => `${farmDay().slice(0, 7)}-01`), [to, setTo] = useState(() => farmDay()), [r, setR] = useState<Costs | null>(null), { error, act } = useAction(async () => {}), ok = !!from && !!to && from <= to;
  useEffect(() => { let on = true; setR(null); if (ok) act(async () => { const { data, error } = await cloud!.rpc('pecuaria_resumo', { p_curral: c.pen.id, p_de: from, p_ate: to }); herdFail(error); if (on) setR(data as Costs); }); return () => { on = false; }; }, [c.pen.id, from, to]);
  const total = r ? r.racao + r.remedio + r.diesel : 0, n = countHeads(c.pen.id, c.herd.animals, c.herd.lots).total, cash = (v: number | null) => (v ? money(v) : ''), rows = (r?.animais ?? []).map((x) => ({ ...x, a: c.herd.animals.find((a) => a.id === x.animal), sum: (x.racao ?? 0) + (x.remedio ?? 0) })).sort((a, b) => b.sum - a.sum);
  return <>
    <div className="herd-dates"><label>De<input type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>Até<input type="date" min={from} max={farmDay()} value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
    {!ok && <p className="warn">Confira as datas.</p>}{error && <p className="warn" role="alert">{error}</p>}
    {ok && !r && !error && <p className="solo-soft">Carregando.</p>}
    {r && <>
      <dl className="tank-sum herd-sum"><div className="all"><dt>Custo do curral</dt><dd>{money(total)}</dd><dt>{n > 0 && `${money(total / n)} por animal`}</dt></div><div><dt>Ração</dt><dd>{money(r.racao)}</dd><dt>{num(r.racao_kg, 0)} kg</dt></div><div><dt>Medicação</dt><dd>{money(r.remedio)}</dd></div>{r.diesel > 0 && <div><dt>Diesel</dt><dd>{money(r.diesel)}</dd></div>}{r.tanque > 0 && <div><dt>Leite no tanque</dt><dd>{num(r.tanque, 0)} litros</dd><dt>{money(total / r.tanque)} por litro</dt></div>}{r.vendido && r.vendido.litros > 0 && <div><dt>Leite vendido</dt><dd>{num(r.vendido.litros, 0)} litros</dd></div>}{r.descarte > 0 && <div><dt>Leite descartado</dt><dd>{num(r.descarte, 0)} litros</dd></div>}{r.vendas > 0 && <div><dt>Vendas de animais</dt><dd>{money(r.vendas)}</dd></div>}</dl>
      {r.vendido && r.vendido.litros > 0 && <section className="milk-money"><h3>O leite deste curral</h3><dl className="tank-sum herd-sum"><div><dt>Vendidos</dt><dd>{num(r.vendido.litros, 0)} L</dd></div><div><dt>Recebido</dt><dd>{r.vendido.valor ? money(r.vendido.valor) : 'sem preço'}</dd></div>{r.vendido.litros > r.vendido.sem_preco && <div><dt>Média por litro</dt><dd>{money(r.vendido.valor / (r.vendido.litros - r.vendido.sem_preco))}</dd></div>}<div><dt>Custo do curral</dt><dd>{money(total)}</dd></div></dl>
        {r.vendido.sem_preco > 0 ? <p className="warn">Falta o preço de {num(r.vendido.sem_preco, 0)} litros vendidos. Informe em Silos e tonéis, no tanque de leite.</p> : <p className={`milk-left${r.vendido.valor < total ? ' bad' : ''}`}>{r.vendido.valor >= total ? 'O leite deixou' : 'O leite não cobriu o custo: faltaram'} <b>{money(Math.abs(r.vendido.valor - total))}</b></p>}</section>}
      {r.sem_preco > 0 && <p className="warn">{num(r.sem_preco, 0)} kg de ração sem preço. Informe em Silos e tonéis para o custo ficar completo.</p>}
      {!r.lotes.length && !rows.length && <p className="empty">Nada lançado neste período.</p>}
      {r.lotes.length > 0 && <section><h3>Por lote</h3><div className="os-sheet"><table><thead><tr><th>Lote</th><th>Ração (kg)</th><th>Ração</th><th>Medicação</th><th>Total</th></tr></thead><tbody>{r.lotes.map((l) => <tr key={l.lote ?? 'todos'}><td>{l.lote ? c.herd.lots.find((x) => x.id === l.lote)?.nome ?? 'Lote' : 'Curral inteiro'}</td><td>{num(l.kg, 0)}</td><td>{cash(l.racao)}</td><td>{cash(l.remedio)}</td><td><b>{money((l.racao ?? 0) + (l.remedio ?? 0))}</b></td></tr>)}</tbody></table></div></section>}
      {rows.length > 0 && <section><h3>Por animal</h3><p className="solo-soft">O que foi para o lote é dividido entre quem estava nele naquele dia.</p><div className="os-sheet"><table><thead><tr><th>Animal</th><th>Ração (kg)</th><th>Ração</th><th>Medicação</th><th>Leite medido</th><th>Total</th></tr></thead><tbody>{rows.map((x) => <tr key={x.animal}><td>{x.a ? <button onClick={() => onOpen(x.animal)}>{animalTitle(x.a)}</button> : 'Animal que já saiu'}</td><td>{num(x.kg, 1)}</td><td>{cash(x.racao)}</td><td>{cash(x.remedio)}</td><td>{x.litros ? `${num(x.litros, 1)} litros` : ''}</td><td><b>{money(x.sum)}</b></td></tr>)}</tbody></table></div></section>}
      <p className="solo-soft">Diesel é o que saiu dos tonéis ligados a este curral. Mão de obra não entra nesta conta.</p>
    </>}
  </>;
}

const WORKS = { lavoura: 'Lavoura', pecuaria: 'Pecuária', completo: 'Os dois' };
/** O setor de cada operador. Só o Escritório escolhe, e ele já libera a Pecuária e os tonéis dela. */
export function HerdCrew({ onNote }: { onNote: (t: string) => void }) {
  const [list, setList] = useState<{ id: string; nome: string; setor: keyof typeof WORKS }[] | null>(null), operators = useOperators(true), load = useCallback(async () => { const { data } = await cloud!.rpc('pessoas_setor'); if (data) setList(data as typeof list); }, []), { busy, error, act } = useAction(load);
  useEffect(() => { load(); }, [load]);
  const people = list && operators && list.filter((p) => operators.some((o) => o.id === p.id));
  return <section className="tank-free"><h3>Setor de cada pessoa</h3><p className="solo-soft">Na Pecuária, a pessoa vê os animais e lança ordenha, trato, remédio, peso e giro. Ela não vê custos, não cadastra e não exclui. Quem é só da Pecuária não recebe nenhum talhão no celular.</p>
    {error && <p className="warn" role="alert">{error}</p>}
    {!people ? <p className="solo-soft">Carregando.</p> : !people.length ? <p className="solo-soft">Nenhum operador cadastrado. Cadastre em Usuários da empresa.</p> : <ul className="os-list herd-sectors">{people.map((p) => <li key={p.id}><b>{p.nome}</b><div className="switch" role="radiogroup" aria-label={`Setor de ${p.nome}`}>{(Object.keys(WORKS) as (keyof typeof WORKS)[]).map((k) => <button key={k} role="radio" disabled={busy} aria-checked={p.setor === k} onClick={() => act(async () => { herdFail((await cloud!.rpc('pessoa_setor', { p_pessoa: p.id, p_setor: k })).error); onNote(`${p.nome}: ${WORKS[k]}.`); })}>{WORKS[k]}</button>)}</div></li>)}</ul>}</section>;
}

/** Animais de uma área do mapa. */
export function AreaHerd({ herd, place, onTurn, onOpen }: { herd: Herd; place: Place; onTurn: () => void; onOpen: (id: string) => void }) {
  if (!holdsAnimals(place)) return null;
  const total = countHeads(place.farmId, herd.animals, herd.lots).area.get(place.id) ?? 0, groups = groupsAt(place.farmId, place.id, herd.animals, herd.lots), loose = groups.find((g) => !g.lot)?.animals ?? [];
  return <section className="area-herd"><h3>Animais aqui</h3><p className={place.cabe && total > place.cabe ? 'over' : ''}><b>{countText(total, place.cabe)}</b></p>
    {herd.launch && total > 0 && <button className="primary" onClick={onTurn}>Girar para outra área</button>}
    {groups.length > 0 && <ul className="list">{groups.filter((g) => g.lot).map((g) => <li key={g.lot!.id}><button onClick={() => onOpen(g.lot!.id)}><b>{g.animals.length + g.loose}</b><span>{g.lot!.nome}</span></button></li>)}{loose.slice(0, 40).map((a) => <li key={a.id}><button onClick={() => onOpen(a.id)}><b>{a.numero}</b><span>{a.nome || kindName(a)}</span></button></li>)}</ul>}
    <Turns place={place} n={total} /></section>;
}

/** Os últimos giros da área: quem entrou, quem saiu e há quanto tempo. */
function Turns({ place, n }: { place: Place; n: number }) {
  const [list, setList] = useState<{ id: string; de: string | null; para: string; de_nome: string; para_nome: string; quantidade: number; por_nome: string; criado_em: string }[]>([]);
  useEffect(() => { let on = true; cloud!.from('pecuaria_giros').select('id,de,para,de_nome,para_nome,quantidade,por_nome,criado_em').eq('curral', place.farmId).or(`de.eq.${place.id},para.eq.${place.id}`).order('criado_em', { ascending: false }).limit(6).then(({ data }) => { if (on && data) setList(data); }); return () => { on = false; }; }, [place.id, n]);
  if (!list.length) return null;
  const last = list[0], days = Math.floor((Date.now() - Date.parse(last.criado_em)) / 864e5), ago = days ? `há ${days} ${days === 1 ? 'dia' : 'dias'}` : 'desde hoje';
  return <><h3>Giros</h3>{!n && last.de === place.id && <p className="turn-sum">Vazia {ago}</p>}<ul className="op-moves">{list.map((t) => { const inn = t.para === place.id; return <li key={t.id}><div><b className={inn ? 'move-in' : 'move-out'}>{inn ? 'Entraram' : 'Saíram'} {t.quantidade}</b><span>{[inn ? t.de_nome && `de ${t.de_nome}` : `para ${t.para_nome}`, new Date(t.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), t.por_nome].filter(Boolean).join(', ')}</span></div></li>; })}</ul></>;
}
