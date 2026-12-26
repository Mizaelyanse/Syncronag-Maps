import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { today } from '../os/store';
import { br } from '../solo/store';
import { TankCard } from './Silo';
import { amountOf, fillOf, kiloOf, tankOf, TANKS, unitOf, type Move, type Stocked, type Tank, type TankKind } from './tanks';
import { useOperators } from '../servico/store';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';

type Tanks = { list: Tank[]; stock: Stocked[]; asked: Move[]; load: () => Promise<void> };
/** O Editor cria os tonéis e registra o que entra e o que sai. O administrador vê no painel dele. */
export function TanksPage({ tanks, onNote, onBack }: { tanks: Tanks; onNote: (t: string) => void; onBack: () => void }) {
  const [form, setForm] = useState<{ tank?: Tank } | null>(null), [open, setOpen] = useState<string | null>(null), one = tanks.list.find((t) => t.id === open), { busy, error, act } = useAction(tanks.load);
  const decide = (m: Move, yes: boolean) => act(async () => { tankFail((await cloud!.rpc('tonel_decidir_exclusao', { p_id: m.id, p_sim: yes })).error); onNote(yes ? `Saída excluída. ${amountOf(Number(m.quantidade), tanks.list.find((x) => x.id === m.tonel)?.tipo ?? 'colheita')} voltaram para o tonel.` : 'Pedido recusado. A saída continua valendo.'); });
  return (
    <Page icon="box" title="Silos e tonéis" back={one ? 'Todos' : 'Mapa'} onBack={() => (one ? setOpen(null) : onBack())}>
      {one ? <OneTank key={one.id} tank={one} tanks={tanks} onNote={onNote} onEdit={() => setForm({ tank: one })} onGone={() => setOpen(null)} /> : <>
        <div className="solo-title"><div><h2>Silos e tonéis</h2><p className="solo-soft">O que você criar aqui aparece no painel do administrador. Toque em um para dar entrada ou saída.</p></div><button className="primary" onClick={() => setForm({})}>Adicionar</button></div>
        {error && <p className="warn" role="alert">{error}</p>}
        {tanks.asked.length > 0 && <section className="os-asked"><h2>{tanks.asked.length === 1 ? '1 saída para excluir' : `${tanks.asked.length} saídas para excluir`}</h2><ul>{tanks.asked.map((m) => { const t = tanks.list.find((x) => x.id === m.tonel); return <li key={m.id}><p><b>{t && amountOf(Number(m.quantidade), t.tipo)}, {t?.nome}</b>{br(m.data)}{m.observacao && `, ${m.observacao}`}</p><p>{m.exclusao!.nome} lançou errado e pediu para excluir. Se autorizar, a quantidade volta para o tonel.</p><div className="row"><button className="primary" disabled={busy} onClick={() => decide(m, true)}>Autorizar</button><button disabled={busy} onClick={() => decide(m, false)}>Recusar</button></div></li>; })}</ul></section>}
        {tanks.list.length ? <div className="silos big">{tanks.list.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} onOpen={() => setOpen(t.id)} />)}</div> : <p className="empty">Nenhum ainda. Enquanto não houver, o painel do administrador fica sem esta parte.</p>}
      </>}
      {form && <TankForm key={form.tank?.id ?? 'novo'} tank={form.tank} stock={tanks.stock} reload={tanks.load} onClose={() => setForm(null)} />}
    </Page>
  );
}

function OneTank({ tank: t, tanks, onNote, onEdit, onGone }: { tank: Tank; tanks: Tanks; onNote: (t: string) => void; onEdit: () => void; onGone: () => void }) {
  const people = useOperators(true), free = t.liberados ?? [];
  const f = fillOf(t, tanks.stock), manual = t.origem === 'manual', [moves, setMoves] = useState<Move[] | null>(null), [way, setWay] = useState<Move['tipo']>('entrada'), [amount, setAmount] = useState(''), [day, setDay] = useState(today), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [asking, setAsking] = useState<Move | 'tank' | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,tonel,tipo,quantidade,data,observacao,colheita,por_nome,criado_em').eq('tonel', t.id).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(200); if (data) setMoves(data as Move[]); }, [t.id]);
  useEffect(() => { load(); }, [load, t.entrou, t.saiu]);
  const { busy, error, act } = useAction(async () => { await Promise.all([tanks.load(), load()]); }), q = parseNum(amount), room = Math.max(0, Number(t.capacidade) - f.amount);
  const wrong = !((q ?? 0) > 0) ? 'Informe a quantidade.' : way === 'saida' && q! > f.amount + 0.05 ? `Só tem ${amountOf(f.amount, t.tipo)}.` : way === 'entrada' && q! > room + 0.05 ? `Só cabem mais ${amountOf(room, t.tipo)}.` : !day || day > today() ? 'A data não pode ser no futuro.' : '';
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      tankFail((await cloud!.rpc('tonel_mover', { p_id: id, p_tonel: t.id, p_tipo: way, p_quilos: q, p_data: day, p_observacao: note.trim() })).error, t.tipo);
      onNote(`${way === 'entrada' ? 'Entrada' : 'Saída'} de ${amountOf(q!, t.tipo)} registrada.`);
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTried(false);
    });
  }
  return <>
    <div className="tank-top">
      <Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} />
      <div><h2>{t.nome}</h2><p className="solo-soft">{tankOf(t.tipo).name}. Cabem {amountOf(Number(t.capacidade), t.tipo)}</p>
        <dl className="tank-sum"><div><dt>Tem agora</dt><dd>{f.lost ? 'Sem produto' : amountOf(f.amount, t.tipo)}</dd></div>{manual && <><div className="in"><dt>Entrada total</dt><dd>{amountOf(Number(t.entrou), t.tipo)}</dd></div><div className="out"><dt>Saída total</dt><dd>{amountOf(Number(t.saiu), t.tipo)}</dd></div></>}</dl>
        <div className="row"><button disabled={busy} onClick={onEdit}>Mudar</button><button className="danger" disabled={busy} onClick={() => setAsking('tank')}>Excluir</button></div></div>
    </div>
    {manual ? <form className="os-form sheetless" onSubmit={send} noValidate>
      <fieldset><legend>Registrar</legend>
        <div className="os-wide tank-way" role="group" aria-label="Entrada ou saída"><button type="button" aria-pressed={way === 'entrada'} onClick={() => setWay('entrada')}>Entrada</button><button type="button" aria-pressed={way === 'saida'} onClick={() => setWay('saida')}>Saída</button></div>
        <label>Quantidade ({unitOf(t.tipo)})<input id="tank-kg" inputMode="decimal" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Data<input type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="os-wide">Observação (opcional)<input id="tank-note" maxLength={120} value={note} placeholder={way === 'entrada' ? 'De onde veio' : 'Para onde foi'} onChange={(e) => setNote(e.target.value)} /></label>
      </fieldset>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : way === 'entrada' ? 'Dar entrada' : 'Dar saída'}</button></div>
    </form> : <p className="solo-soft">Este tonel acompanha o Estoque: as entradas e saídas são feitas lá.</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    {manual && <section className="tank-free"><h3>Quem pode dar saída</h3><p className="solo-soft">O operador marcado vê este tonel no celular dele e lança só a saída. Entrada e exclusão continuam com você.</p>
      {!people ? <p className="solo-soft">Carregando.</p> : !people.length ? <p className="solo-soft">Nenhum operador cadastrado. O administrador cadastra em Usuários da empresa.</p> : <div className="os-team">{people.map((p) => <label key={p.id} className="check"><input type="checkbox" disabled={busy} checked={free.includes(p.id)} onChange={(e) => { const next = e.target.checked ? [...free, p.id] : free.filter((x) => x !== p.id); act(async () => { tankFail((await cloud!.from('toneis').update({ liberados: next }).eq('id', t.id)).error); onNote(e.target.checked ? `${p.nome} já pode dar saída em ${t.nome}.` : `${p.nome} não dá mais saída em ${t.nome}.`); }); }} />{p.nome}</label>)}</div>}</section>}
    {manual && moves && moves.length > 0 && <section><h3>Movimentos</h3><ul className="os-list">{moves.map((m) => <li key={m.id}><div><b className={m.tipo === 'entrada' ? 'move-in' : 'move-out'}>{m.tipo === 'entrada' ? 'Entrou' : 'Saiu'} {amountOf(Number(m.quantidade), t.tipo)}</b><span>{[br(m.data), m.observacao, m.por_nome && `por ${m.por_nome}`].filter(Boolean).join(', ')}</span></div>{!m.colheita && <div className="acts"><button className="danger" disabled={busy} onClick={() => setAsking(m)}>Excluir</button></div>}</li>)}</ul></section>}
    {asking === 'tank' && <Confirm title={`Excluir ${t.nome}?`} text="Ele sai do painel do administrador, com todas as entradas e saídas. Não dá para desfazer." ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => { tankFail((await cloud!.from('toneis').delete().eq('id', t.id)).error); onGone(); onNote(`${t.nome} foi excluído.`); })} />}
    {asking && asking !== 'tank' && <Confirm title={`Excluir esta ${asking.tipo === 'entrada' ? 'entrada' : 'saída'}?`} text={`${amountOf(Number(asking.quantidade), t.tipo)} ${asking.tipo === 'entrada' ? 'saem do' : 'voltam para o'} tonel.`} ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => tankFail((await cloud!.rpc('tonel_desfazer', { p_id: asking.id })).error))} />}
  </>;
}

const show = (n?: number) => (n ? Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1, useGrouping: false }) : '');
function TankForm({ tank, stock, reload, onClose }: { tank?: Tank; stock: Stocked[]; reload: () => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => tank?.id ?? crypto.randomUUID()), [first] = useState(() => crypto.randomUUID()), [nome, setNome] = useState(tank?.nome ?? ''), [tipo, setTipo] = useState<TankKind>(tank?.tipo ?? 'leite'), [cap, setCap] = useState(show(tank?.capacidade)), [now, setNow] = useState(''), [from, setFrom] = useState(tank?.origem === 'estoque' ? tank.ref! : ''), [low, setLow] = useState(show(tank?.minimo ?? undefined)), [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(reload), c = parseNum(cap), q = now.trim() ? parseNum(now) : 0, fuels = useMemo(() => stock.filter((s) => (s.categoria === 'Combustível' && kiloOf(s.unidade)) || s.id === from), [stock, from]), has = tank && tank.origem === 'manual' ? Number(tank.entrou) - Number(tank.saiu) : 0, link = tipo === 'combustivel' && fuels.length > 0 && (!tank || tank.origem === 'estoque' || !Number(tank.entrou));
  const auto = link && !!from, fuel = tipo === 'combustivel', m = low.trim() ? parseNum(low) : null;
  const wrong = !nome.trim() ? 'Dê um nome.' : !((c ?? 0) > 0) ? `Informe quantos ${tipo === 'combustivel' ? 'litros' : 'quilos'} cabem.` : c! < has ? `Ele já tem ${amountOf(has, tipo)}. A capacidade não pode ser menor.` : !tank && !auto && !((q ?? -1) >= 0) ? 'Confira a quantidade que já tem.' : !tank && !auto && q! > c! ? `Cabem ${amountOf(c!, tipo)}, e você informou ${amountOf(q!, tipo)}.` : fuel && low.trim() && !((m ?? 0) > 0 && m! < c!) ? 'O limite do aviso precisa ser maior que zero e menor do que cabe.' : '';
  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      const row = { nome: nome.trim(), tipo, capacidade: c, origem: auto ? 'estoque' : 'manual', ref: auto ? from : null, minimo: fuel ? m : null };
      if (tank) tankFail((await cloud!.from('toneis').update(row).eq('id', id)).error);
      else {
        tankFail((await cloud!.from('toneis').upsert({ id, ...row }, { ignoreDuplicates: true })).error);
        if (!auto && q! > 0) tankFail((await cloud!.rpc('tonel_mover', { p_id: first, p_tonel: id, p_tipo: 'entrada', p_quilos: q, p_data: today(), p_observacao: 'Quantidade inicial' })).error);
      }
      onClose();
    });
  }
  return (
    <Modal title={tank ? `Mudar ${tank.nome}` : 'Novo silo ou tonel'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={save} noValidate>
        <div className="tank-kinds" role="group" aria-label="Tipo">{TANKS.map((k) => <button type="button" key={k.id} aria-pressed={tipo === k.id} onClick={() => setTipo(k.id)}><Vessel kind={k.id} color={k.color} level={0.6} label={k.name} /><b>{k.name}</b><small>{k.hint}</small></button>)}</div>
        <label>Nome<input id="tank-name" value={nome} maxLength={40} autoComplete="off" placeholder={`${tankOf(tipo).name} 1`} onChange={(e) => setNome(e.target.value)} /></label>
        <label>Quanto cabe ({unitOf(tipo)})<input id="tank-cap" inputMode="decimal" maxLength={14} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        {fuel && <label>Avisar o administrador quando baixar para (litros)<input id="tank-low" inputMode="decimal" maxLength={14} value={low} placeholder="Sem aviso" onChange={(e) => setLow(e.target.value)} /><small>Ele recebe o aviso de que é hora de comprar diesel.</small></label>}
        {link && <label>Quantidade<select id="tank-from" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Eu registro as entradas e saídas</option>{fuels.map((s) => <option key={s.id} value={s.id}>Acompanhar o Estoque: {s.nome}, tem {Number(s.saldo).toLocaleString('pt-BR')} {s.unidade}</option>)}</select></label>}
        {auto ? <p>Sobe e desce sozinho com o Estoque.</p> : !tank && <label>Quanto já tem ({unitOf(tipo)})<input id="tank-now" inputMode="decimal" maxLength={14} value={now} placeholder="0" onChange={(e) => setNow(e.target.value)} /></label>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
