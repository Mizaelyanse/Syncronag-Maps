import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { More } from '../More';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { today } from '../os/store';
import { br } from '../solo/store';
import { TankCard } from './Silo';
import { amountOf, fillOf, takesIn, fullness, kiloOf, reais, tankLabel, tankOf, TANKS, unitOf, type Center, type Move, type Stocked, type Tank, type TankKind } from './tanks';
import { useOperators } from '../servico/store';
import { DepotForm, Depots } from './Depots';
import { enter as putIn, fromProblem, noFrom, Source, useOrigins } from './Source';
import { ELSEWHERE, goesTo, LOSS, Target, targetArgs, targetProblem, useTargets } from './Exit';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';

type Tanks = { list: Tank[]; stock: Stocked[]; asked: Move[]; load: () => Promise<void> };
/** O Escritório cria os tonéis e registra o que entra e o que sai. O administrador vê no painel dele. */
export function TanksPage({ tanks, crops, centers, here, cattle, places, onNote, onBack }: { tanks: Tanks; /** Nomes das culturas da fazenda. */ crops: string[]; /** Fazendas e currais. */ centers: Center[]; /** A que está aberta no mapa. */ here: string; /** Com a Pecuária, a ração tem preço e aviso. */ cattle: boolean; /** Locais do mapa, para sugerir. */ places: string[]; onNote: (t: string) => void; onBack: () => void }) {
  const [form, setForm] = useState<{ tank?: Tank } | null>(null), [open, setOpen] = useState<string | null>(null), one = tanks.list.find((t) => t.id === open), { busy, error, act } = useAction(tanks.load);
  const known = new Set(centers.map((c) => c.id)), groups = [...centers.map((c) => ({ id: c.id, name: c.pen ? `Curral: ${c.name}` : c.name, list: tanks.list.filter((t) => t.centro === c.id) })), { id: '', name: 'Sem fazenda definida', list: tanks.list.filter((t) => !t.centro || !known.has(t.centro)) }].filter((g) => g.list.length);
  const decide = (m: Move, yes: boolean) => act(async () => { tankFail((await cloud!.rpc('tonel_decidir_exclusao', { p_id: m.id, p_sim: yes })).error); onNote(yes ? `${m.tipo === 'entrada' ? 'Entrada' : 'Saída'} excluída. ${amountOf(Number(m.quantidade), tanks.list.find((x) => x.id === m.tonel)?.tipo ?? 'colheita')} ${m.tipo === 'entrada' ? 'saíram do' : 'voltaram para o'} tonel.` : 'Pedido recusado. O lançamento continua valendo.'); });
  return (
    <Page icon="silo" title="Silos e tonéis" back={one ? 'Todos' : 'Mapa'} onBack={() => (one ? setOpen(null) : onBack())}>
      {one ? <OneTank key={one.id} tank={one} cattle={cattle} owner={centers.find((c) => c.id === one.centro)?.name} places={places} tanks={tanks} onNote={onNote} onEdit={() => setForm({ tank: one })} onGone={() => setOpen(null)} /> : <>
        <div className="solo-title"><div><h2>Silos e tonéis</h2></div><button className="primary" onClick={() => setForm({})}>Adicionar</button></div>
        {error && <p className="warn" role="alert">{error}</p>}
        {tanks.asked.length > 0 && <section className="os-asked"><h2>{tanks.asked.length === 1 ? '1 lançamento para excluir' : `${tanks.asked.length} lançamentos para excluir`}</h2><ul>{tanks.asked.map((m) => { const t = tanks.list.find((x) => x.id === m.tonel); return <li key={m.id}><p><b>{m.tipo === 'entrada' ? 'Entrada' : 'Saída'} de {t && amountOf(Number(m.quantidade), t.tipo)}, {t?.nome}</b>{br(m.data)}{m.observacao && `, ${m.observacao}`}</p><p>{m.exclusao!.nome} lançou errado e pediu para excluir. Se autorizar, a quantidade {m.tipo === 'entrada' ? 'sai do' : 'volta para o'} tonel.</p><div className="row"><button className="primary" disabled={busy} onClick={() => decide(m, true)}>Autorizar</button><button disabled={busy} onClick={() => decide(m, false)}>Recusar</button></div></li>; })}</ul></section>}
        {tanks.list.length ? groups.map((g) => <section key={g.id} className="tank-group">{groups.length > 1 || g.id ? <h3>{g.name}</h3> : null}<div className="silos big">{g.list.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} onOpen={() => setOpen(t.id)} />)}</div></section>) : <p className="empty">Nenhum ainda. Enquanto não houver, o painel do administrador fica sem esta parte.</p>}
        <Depots />
      </>}
      {form && <TankForm key={form.tank?.id ?? 'novo'} crops={crops} centers={centers} here={here} cattle={cattle} tank={form.tank} stock={tanks.stock} reload={tanks.load} onClose={() => setForm(null)} />}
    </Page>
  );
}

function OneTank({ tank: t, cattle, owner, places, tanks, onNote, onEdit, onGone }: { tank: Tank; cattle: boolean; owner?: string; places: string[]; tanks: Tanks; onNote: (t: string) => void; onEdit: () => void; onGone: () => void }) {
  const people = useOperators(true), free = t.liberados ?? [], enter = t.entram ?? [], both = takesIn(t.tipo), fuel = t.tipo === 'combustivel', /** Ração também se compra; leite e colheita são da fazenda. */ bought = fuel || t.tipo === 'beneficiamento', /** Sem o preço, o custo não fecha. */ priced = fuel || (cattle && t.tipo === 'beneficiamento'), per = fuel ? 'litro' : 'quilo';
  const [version, setVersion] = useState(0), targets = useTargets(t.tipo, places, version), [to, setTo] = useState(''), [newDepot, setNewDepot] = useState(false), [price, setPrice] = useState(''), [from, setFrom] = useState(noFrom), [bill, setBill] = useState(''), [mean, setMean] = useState<number | null>(null), [pricing, setPricing] = useState<Move | null>(null), p = parseNum(price);
  const f = fillOf(t, tanks.stock), manual = t.origem === 'manual', origins = useOrigins(t.id, manual, version), [moves, setMoves] = useState<Move[] | null>(null), [way, setWay] = useState<Move['tipo']>('entrada'), [amount, setAmount] = useState(''), [day, setDay] = useState(today), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [asking, setAsking] = useState<Move | 'tank' | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,tonel,tipo,quantidade,data,observacao,colheita,por_nome,criado_em,maquina_nome,destino,origem,fornecedor,nota,tonel_custos(preco,valor)').eq('tonel', t.id).order('data', { ascending: false }).order('criado_em', { ascending: false }).limit(200); if (data) setMoves(data as unknown as Move[]); const c = await cloud!.from('tonel_precos').select('custo').eq('tonel', t.id).maybeSingle(); if (!c.error) setMean(c.data ? Number(c.data.custo) : null); }, [t.id]);
  useEffect(() => { load(); }, [load, t.entrou, t.saiu]);
  const { busy, error, act } = useAction(async () => { await Promise.all([tanks.load(), load()]); }), q = parseNum(amount), room = Math.max(0, Number(t.capacidade) - f.amount);
  const wrong = !((q ?? 0) > 0) ? 'Informe a quantidade.' : way === 'saida' && q! > f.amount + 0.05 ? `Só tem ${amountOf(f.amount, t.tipo)}.` : way === 'entrada' && q! > room + 0.05 ? `Só cabem mais ${amountOf(room, t.tipo)}.` : way === 'entrada' && priced && !((p ?? 0) > 0) ? `Informe quanto pagou no ${per}.` : way === 'entrada' && price.trim() && !((p ?? 0) > 0) ? 'Confira o preço.' : way === 'entrada' && fromProblem(from, origins, note) ? fromProblem(from, origins, note) : way === 'saida' && targetProblem(t.tipo, to, note) ? targetProblem(t.tipo, to, note) : !day || day > today() ? 'A data não pode ser no futuro.' : '';
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      if (way === 'entrada') await putIn(t, from, origins, { id, kg: q!, day, note: note.trim(), price: p, bill: bill.trim() });
      else tankFail((await cloud!.rpc('tonel_mover', { p_id: id, p_tonel: t.id, p_tipo: way, p_quilos: q, p_data: day, p_observacao: note.trim(), ...targetArgs(t.tipo, to, targets, note) })).error, t.tipo);
      onNote(`${way === 'entrada' ? 'Entrada' : 'Saída'} de ${amountOf(q!, t.tipo)} registrada.`);
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTo(''); setPrice(''); setFrom(noFrom()); setBill(''); setTried(false);
    });
  }
  const unpriced = priced ? (moves ?? []).filter((m) => m.tipo === 'entrada' && m.tonel_custos?.preco == null) : [];
  return <>
    <div className="tank-top">
      <Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} />
      <div><h2>{t.nome}</h2><p className="solo-soft">{tankLabel(t)}{owner && `, ${owner}`}. Cabem {amountOf(Number(t.capacidade), t.tipo)}</p>
        <dl className="tank-sum"><div><dt>Tem agora, {fullness(f.level)}</dt><dd>{f.lost ? 'Estoque desligado' : amountOf(f.amount, t.tipo)}</dd></div>{manual && <><div className="in"><dt>Entrada total</dt><dd>{amountOf(Number(t.entrou), t.tipo)}</dd></div><div className="out"><dt>Saída total</dt><dd>{amountOf(Number(t.saiu), t.tipo)}</dd></div></>}{mean !== null && <div><dt>Preço médio</dt><dd>{reais(mean)} o {per}</dd></div>}</dl>
        <div className="row"><button disabled={busy} onClick={onEdit}>Mudar</button><More of={t.nome} disabled={busy} items={[{ label: 'Excluir', danger: true, run: () => setAsking('tank') }]} /></div></div>
    </div>
    {unpriced.length > 0 && <div className="week-send price-miss"><p><b>Falta o preço de {amountOf(unpriced.reduce((n, m) => n + Number(m.quantidade), 0), t.tipo)}</b><span>Sem ele, o custo {fuel ? 'do diesel' : 'da ração'} fica incompleto.</span></p><button disabled={busy} onClick={() => setPricing(unpriced[0])}>Informar preço</button></div>}
    {f.lost && <p className="os-note">Este tonel acompanha um produto do Estoque que não está disponível agora. Ele volta sozinho quando o Estoque ou o produto for reativado. Para registrar por aqui, toque em Mudar e escolha Eu registro as entradas e saídas.</p>}
    {manual ? <form className="os-form sheetless" onSubmit={send} noValidate>
      <fieldset><legend>Registrar</legend>
        <div className="os-wide tank-way" role="group" aria-label="Entrada ou saída"><button type="button" aria-pressed={way === 'entrada'} onClick={() => setWay('entrada')}>Entrada</button><button type="button" aria-pressed={way === 'saida'} onClick={() => setWay('saida')}>Saída</button></div>
        <label>Quantidade ({unitOf(t.tipo)})<input id="tank-kg" inputMode="decimal" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Data<input type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        {way === 'entrada' && <div className="os-wide"><Source kind={t.tipo} list={origins} value={from} onChange={setFrom} onNew={() => setNewDepot(true)} /></div>}
        {way === 'entrada' && bought && <>
          <label>Preço pago por {per} (R$){!priced && ', opcional'}<input id="tank-price" inputMode="decimal" maxLength={10} value={price} placeholder="6,10" onChange={(e) => setPrice(e.target.value)} />{(p ?? 0) > 0 && (q ?? 0) > 0 && <small>Total da compra: {reais(p! * q!)}</small>}</label>
          <label>Número da nota (opcional)<input id="tank-bill" maxLength={40} value={bill} onChange={(e) => setBill(e.target.value)} /></label></>}
        {way === 'saida' && <div className="os-wide"><Target kind={t.tipo} list={targets} value={to} onChange={setTo} loss />{goesTo(t.tipo) === 'armazem' && to !== LOSS && <button type="button" className="os-link" onClick={() => setNewDepot(true)}>Cadastrar empresa</button>}</div>}
        <label className="os-wide">Observação{(way === 'saida' ? to === LOSS || to === ELSEWHERE : from.other) ? '' : ' (opcional)'}<input id="tank-note" maxLength={120} value={note} placeholder={way === 'entrada' ? '' : to === LOSS ? 'Vazou, azedou, medida errada' : ''} onChange={(e) => setNote(e.target.value)} /></label>
      </fieldset>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : way === 'entrada' ? 'Dar entrada' : 'Dar saída'}</button></div>
    </form> : !f.lost && <p className="solo-soft">Este tonel acompanha o Estoque: as entradas e saídas são feitas lá.</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    {manual && <section className="tank-free"><h3>{both ? 'Quem registra entrada e saída' : 'Quem registra saída'}</h3><p className="solo-soft">O operador marcado vê este tonel no celular dele e lança só o que você liberar. {both && t.tipo === 'leite' ? (cattle ? 'A entrada é a ordenha: ele escolhe o lote ou a vaca, e ela aparece também na Pecuária. ' : 'A entrada é o leite da ordenha ou de outra empresa. ') : both ? 'A entrada serve para a ração ou silagem feita na fazenda. O preço é com você. ' : 'A entrada continua com você. '}Para excluir, ele precisa da sua autorização.</p>
      {!people ? <p className="solo-soft">Carregando.</p> : !people.length ? <p className="solo-soft">Nenhum operador cadastrado. O administrador cadastra em Usuários da empresa.</p> : <ul className="tank-crew">{people.map((p) => <li key={p.id}><b>{p.nome}</b>{([...(both ? ['entram'] : []), 'liberados'] as ('entram' | 'liberados')[]).map((k) => { const list = k === 'entram' ? enter : free, what = k === 'entram' ? 'entrada' : 'saída'; return <label key={k} className="check"><input type="checkbox" aria-label={`${p.nome}: ${what}`} disabled={busy} checked={list.includes(p.id)} onChange={(e) => { const yes = e.target.checked, next = yes ? [...list, p.id] : list.filter((x) => x !== p.id); act(async () => { tankFail((await cloud!.from('toneis').update({ [k]: next }).eq('id', t.id)).error); onNote(yes ? `${p.nome} já pode dar ${what} em ${t.nome}.` : `${p.nome} não dá mais ${what} em ${t.nome}.`); }); }} />{what === 'entrada' ? 'Entrada' : 'Saída'}</label>; })}</li>)}</ul>}</section>}
    {manual && moves && moves.length > 0 && <section><h3>Movimentos</h3><ul className="os-list">{moves.map((m) => <li key={m.id}><div><b className={m.tipo === 'entrada' ? 'move-in' : 'move-out'}>{m.tipo === 'entrada' ? 'Entrou' : 'Saiu'} {amountOf(Number(m.quantidade), t.tipo)}</b><span>{[br(m.data), m.tipo === 'entrada' ? (m.origem ? `de ${m.origem}` : m.fornecedor || (m.colheita ? 'da colheita' : 'origem não informada')) : (m.maquina_nome || m.destino) && `para ${m.maquina_nome || m.destino}`, m.nota && `nota ${m.nota}`, m.observacao, m.por_nome && `por ${m.por_nome}`].filter(Boolean).join(', ')}</span>{m.tonel_custos?.valor != null && <span>{reais(Number(m.tonel_custos.valor))}{m.tonel_custos.preco != null && `, a ${reais(Number(m.tonel_custos.preco))} o ${per}`}</span>}</div>{!m.colheita && <div className="acts"><More of={`movimento de ${br(m.data)}`} disabled={busy} items={[m.tipo === 'entrada' && bought && { label: m.tonel_custos?.preco != null ? 'Corrigir preço' : 'Informar preço', run: () => setPricing(m) }, { label: 'Excluir', danger: true, run: () => setAsking(m) }]} /></div>}</li>)}</ul></section>}
    {newDepot && <DepotForm onSaved={async (d) => { setVersion((n) => n + 1); if (way === 'entrada') setFrom({ ...from, id: d.id, other: false }); else setTo(d.id); onNote(`${d.nome} cadastrado.`); }} onClose={() => setNewDepot(false)} />}
    {pricing && <PriceForm move={pricing} label={`${amountOf(Number(pricing.quantidade), t.tipo)}, entrada de ${br(pricing.data)}`} per={per} onSaved={async () => { await Promise.all([tanks.load(), load()]); onNote('Preço gravado. O custo das saídas foi refeito.'); }} onClose={() => setPricing(null)} />}
    {asking === 'tank' && <Confirm title={`Excluir ${t.nome}?`} text="Ele sai do painel do administrador, com todas as entradas e saídas. Não dá para desfazer." ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => { tankFail((await cloud!.from('toneis').delete().eq('id', t.id)).error); onGone(); onNote(`${t.nome} foi excluído.`); })} />}
    {asking && asking !== 'tank' && <Confirm title={`Excluir esta ${asking.tipo === 'entrada' ? 'entrada' : 'saída'}?`} text={`${amountOf(Number(asking.quantidade), t.tipo)} ${asking.tipo === 'entrada' ? 'saem do' : 'voltam para o'} tonel.`} ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => tankFail((await cloud!.rpc('tonel_desfazer', { p_id: asking.id })).error))} />}
  </>;
}

/** Preço que faltou, ou que foi digitado errado: refaz o custo de tudo o que já saiu. */
function PriceForm({ move: m, label, per, onSaved, onClose }: { move: Move; label: string; per: string; onSaved: () => Promise<void>; onClose: () => void }) {
  const old = m.tonel_custos?.preco, [v, setV] = useState(old != null ? String(Number(old)).replace('.', ',') : ''), [tried, setTried] = useState(false), { busy, error, act } = useAction(onSaved), p = parseNum(v);
  return (
    <Modal title="Preço pago" onClose={busy ? undefined : onClose}>
      <form className="tank-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if ((p ?? 0) > 0) act(async () => { tankFail((await cloud!.rpc('tonel_preco', { p_id: m.id, p_preco: p })).error); onClose(); }); }}>
        <p>{label}.</p>
        <label>Preço por {per} (R$)<input id="fix-price" inputMode="decimal" maxLength={10} autoFocus value={v} onChange={(e) => setV(e.target.value)} />{(p ?? 0) > 0 && <small>Total: {reais(p! * Number(m.quantidade))}</small>}</label>
        {tried && !((p ?? 0) > 0) && <p className="warn" role="alert">Informe o preço.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

const show = (n?: number) => (n ? Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1, useGrouping: false }) : '');
function TankForm({ crops, centers, here, cattle, tank, stock, reload, onClose }: { crops: string[]; centers: Center[]; here: string; cattle: boolean; tank?: Tank; stock: Stocked[]; reload: () => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => tank?.id ?? crypto.randomUUID()), [first] = useState(() => crypto.randomUUID()), [nome, setNome] = useState(tank?.nome ?? ''), [tipo, setTipo] = useState<TankKind>(tank?.tipo ?? 'leite'), [cap, setCap] = useState(show(tank?.capacidade)), [now, setNow] = useState(''), [from, setFrom] = useState(tank?.origem === 'estoque' ? tank.ref! : ''), [low, setLow] = useState(show(tank?.minimo ?? undefined)), [price, setPrice] = useState(''), [tried, setTried] = useState(false), [center, setCenter] = useState(tank ? centers.find((x) => x.id === tank.centro)?.id ?? '' : here), [crop, setCrop] = useState(tank?.cultura ?? '');
  const { busy, error, act } = useAction(reload), c = parseNum(cap), q = now.trim() ? parseNum(now) : 0, fuels = useMemo(() => stock.filter((s) => (s.categoria === 'Combustível' && kiloOf(s.unidade)) || s.id === from), [stock, from]), has = tank && tank.origem === 'manual' ? Number(tank.entrou) - Number(tank.saiu) : 0, gone = !!tank && tank.origem === 'estoque' && !fuels.some((s) => s.id === tank.ref), link = tipo === 'combustivel' && (fuels.length > 0 || gone) && (!tank || tank.origem === 'estoque' || !Number(tank.entrou));
  const auto = link && !!from, fuel = tipo === 'combustivel', feed = cattle && tipo === 'beneficiamento', priced = fuel || feed, watched = fuel || feed, m = low.trim() ? parseNum(low) : null, p = parseNum(price);
  const wrong = !nome.trim() ? 'Dê um nome.' : tipo === 'colheita' && !crop ? 'Escolha qual cultura fica neste silo.' : !((c ?? 0) > 0) ? `Informe quantos ${tipo === 'combustivel' ? 'litros' : 'quilos'} cabem.` : c! < has ? `Ele já tem ${amountOf(has, tipo)}. A capacidade não pode ser menor.` : !tank && !auto && !((q ?? -1) >= 0) ? 'Confira a quantidade que já tem.' : !tank && !auto && q! > c! ? `Cabem ${amountOf(c!, tipo)}, e você informou ${amountOf(q!, tipo)}.` : !tank && !auto && priced && q! > 0 && !((p ?? 0) > 0) ? (fuel ? 'Informe quanto pagou no litro do diesel que já tem.' : 'Informe quanto custou o quilo da ração que já tem.') : watched && low.trim() && !((m ?? 0) > 0 && m! < c!) ? 'O limite do aviso precisa ser maior que zero e menor do que cabe.' : '';
  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      const row = { nome: nome.trim(), tipo, capacidade: c, origem: auto ? 'estoque' : 'manual', ref: auto ? from : null, minimo: watched ? m : tank?.minimo ?? null, centro: center || null, cultura: tipo === 'colheita' ? crop : null };
      if (tank) tankFail((await cloud!.from('toneis').update(row).eq('id', id)).error);
      else {
        tankFail((await cloud!.from('toneis').upsert({ id, ...row }, { ignoreDuplicates: true })).error);
        if (!auto && q! > 0) tankFail((await cloud!.rpc('tonel_mover', { p_id: first, p_tonel: id, p_tipo: 'entrada', p_quilos: q, p_data: today(), p_observacao: '', p_origem: 'Quantidade inicial', p_preco: priced ? p : null })).error);
      }
      onClose();
    });
  }
  return (
    <Modal title={tank ? `Mudar ${tank.nome}` : 'Novo silo ou tonel'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={save} noValidate>
        <div className="tank-kinds" role="group" aria-label="Tipo">{TANKS.map((k) => <button type="button" key={k.id} aria-pressed={tipo === k.id} onClick={() => setTipo(k.id)}><Vessel kind={k.id} color={k.color} level={0.6} label={k.name} /><b>{k.name}</b><small>{k.hint}</small></button>)}</div>
        <label>Nome<input id="tank-name" value={nome} maxLength={40} autoComplete="off" placeholder={`${tankOf(tipo).name} 1`} onChange={(e) => setNome(e.target.value)} /></label>
        {tipo === 'colheita' && <label>Qual cultura<select id="tank-crop" value={crop} onChange={(e) => setCrop(e.target.value)}><option value="" disabled>Escolha a cultura</option>{[...new Set([...crops, ...(crop ? [crop] : [])])].map((x) => <option key={x}>{x}</option>)}</select></label>}
        {(centers.length > 1 || cattle) && <label>De qual fazenda ou curral<select id="tank-center" value={center} onChange={(e) => setCenter(e.target.value)}><option value="">Todas, sem separar</option>{centers.map((x) => <option key={x.id} value={x.id}>{x.pen ? `Curral: ${x.name}` : x.name}</option>)}</select><small>O custo deste tonel fica com ela.</small></label>}
        <label>Quanto cabe ({unitOf(tipo)})<input id="tank-cap" inputMode="decimal" maxLength={14} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        {watched && <label>Avisar o administrador quando baixar para ({unitOf(tipo)})<input id="tank-low" inputMode="decimal" maxLength={14} value={low} placeholder="Sem aviso" onChange={(e) => setLow(e.target.value)} /><small>Ele recebe o aviso de que é hora de {fuel ? 'comprar diesel' : 'repor a ração'}.</small></label>}
        {link && <label>Quantidade<select id="tank-from" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Eu registro as entradas e saídas</option>{gone && <option value={tank!.ref!}>Acompanhar o Estoque (desligado agora)</option>}{fuels.map((s) => <option key={s.id} value={s.id}>Acompanhar o Estoque: {s.nome}, tem {Number(s.saldo).toLocaleString('pt-BR')} {s.unidade}</option>)}</select></label>}
        {auto ? <p>Sobe e desce sozinho com o Estoque.</p> : !tank && <label>Quanto já tem ({unitOf(tipo)})<input id="tank-now" inputMode="decimal" maxLength={14} value={now} placeholder="0" onChange={(e) => setNow(e.target.value)} /></label>}
        {!auto && !tank && priced && (q ?? 0) > 0 && <label>Preço pago por {fuel ? 'litro' : 'quilo'} (R$)<input id="tank-first-price" inputMode="decimal" maxLength={10} value={price} placeholder="6,10" onChange={(e) => setPrice(e.target.value)} /></label>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
