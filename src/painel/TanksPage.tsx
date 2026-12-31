import { Failed } from '../Failed';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { More } from '../More';
import { cloud, upTo } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { badYear, today } from '../os/store';
import { br } from '../solo/store';
import { TankCard } from './Silo';
import { PARTNER, amountOf, DENSITY, fillOf, takesIn, fullness, kiloOf, reais, sizeOf, tankLabel, tankOf, TANKS, unitOf, type Center, type Move, type Stocked, type Tank, type TankKind } from './tanks';
import { Partner, partnerText, useFirms, type With } from './Partner';
import { useOperators } from '../servico/store';
import { DepotForm, Depots } from './Depots';
import { Pick, type Option } from './Pick';
import { Reason, reasonProblem } from './Reason';
import { enter as putIn, fromProblem, noFrom, Source, useOrigins, type Origin } from './Source';
import { ELSEWHERE, goesTo, LOSS, Target, targetArgs, targetProblem, usual, useTargets } from './Exit';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';
import { ShowMore, STEP } from '../ShowMore';
import { Grid, type Col } from '../pasta/Grid';
import { chunks } from '../fresh';

type Tanks = { list: Tank[]; stock: Stocked[]; asked: Move[]; /** A internet não deixou carregar. */ failed?: boolean; load: () => Promise<void> };
/** O Escritório cria os tonéis e registra o que entra e o que sai. A chefia vê no painel dele. */
export function TanksPage({ tanks, crops, centers, here, cattle, places, onNote, onLosses, onBack }: { /** A tela de Perdas. */ onLosses: () => void; tanks: Tanks; /** Nomes das culturas da fazenda. */ crops: string[]; /** Fazendas e currais. */ centers: Center[]; /** A que está aberta no mapa. */ here: string; /** Com a Pecuária, a ração tem preço e aviso. */ cattle: boolean; /** Locais do mapa, para sugerir. */ places: string[]; onNote: (t: string) => void; onBack: () => void }) {
  const [form, setForm] = useState<{ tank?: Tank } | null>(null), [open, setOpen] = useState<string | null>(null), one = tanks.list.find((t) => t.id === open), { busy, error, act } = useAction(tanks.load);
  const known = new Set(centers.map((c) => c.id)), groups = [...centers.map((c) => ({ id: c.id, name: c.pen ? `Curral: ${c.name}` : c.name, list: tanks.list.filter((t) => t.centro === c.id) })), { id: '', name: 'Sem fazenda definida', list: tanks.list.filter((t) => !t.centro || !known.has(t.centro)) }].filter((g) => g.list.length);
  const decide = (m: Move, yes: boolean) => act(async () => { tankFail((await cloud!.rpc('tonel_decidir_exclusao', { p_id: m.id, p_sim: yes })).error); onNote(yes ? `${m.motivo ? 'Descarte excluído' : m.tipo === 'entrada' ? 'Entrada excluída' : 'Saída excluída'}. ${sizeOf(Number(m.quantidade), tanks.list.find((x) => x.id === m.tonel)?.tipo ?? 'colheita')} ${m.tipo === 'entrada' ? 'saíram do' : 'voltaram para o'} tonel.` : 'Pedido recusado. O lançamento continua valendo.'); });
  return (
    <Page icon="silo" title="Silos e tonéis" back={one ? 'Todos' : 'Mapa'} onBack={() => (one ? setOpen(null) : onBack())}>
      {one ? <OneTank key={one.id} tank={one} cattle={cattle} owner={centers.find((c) => c.id === one.centro)?.name} places={places} tanks={tanks} onNote={onNote} onEdit={() => setForm({ tank: one })} onGone={() => setOpen(null)} /> : <>
        <div className="solo-title"><div><h2>Silos e tonéis</h2></div><div className="row"><button onClick={onLosses}>Perdas</button><button className="primary" onClick={() => setForm({})}>Adicionar</button></div></div>
        {error && <p className="warn" role="alert">{error}</p>}
        {tanks.asked.length > 0 && <section className="os-asked"><h2>{tanks.asked.length === 1 ? '1 lançamento para excluir' : `${tanks.asked.length} lançamentos para excluir`}</h2><ul>{tanks.asked.map((m) => { const t = tanks.list.find((x) => x.id === m.tonel); return <li key={m.id}><p><b>{m.motivo ? 'Descarte' : m.tipo === 'entrada' ? 'Entrada' : 'Saída'} de {t && sizeOf(Number(m.quantidade), t.tipo)}, {t?.nome}</b>{br(m.data)}{m.motivo && `, ${m.motivo.toLowerCase()}`}{m.observacao && `, ${m.observacao}`}</p><p>{m.exclusao!.nome} lançou errado e pediu para excluir. Se autorizar, a quantidade {m.tipo === 'entrada' ? 'sai do' : 'volta para o'} tonel.</p><div className="row"><button className="primary" disabled={busy} onClick={() => decide(m, true)}>Autorizar</button><button disabled={busy} onClick={() => decide(m, false)}>Recusar</button></div></li>; })}</ul></section>}
        {tanks.list.length ? groups.map((g) => <section key={g.id} className="tank-group">{groups.length > 1 || g.id ? <h3>{g.name}</h3> : null}<div className="silos big">{g.list.map((t) => <TankCard key={t.id} filled={fillOf(t, tanks.stock)} onOpen={() => setOpen(t.id)} />)}</div></section>) : tanks.failed ? <Failed text="Não consegui carregar os silos. Verifique a internet. Nada foi perdido." onRetry={() => act(async () => {})} /> : <p className="empty">Nenhum ainda. Enquanto não houver, o painel da fazenda fica sem esta parte.</p>}
        <Depots />
      </>}
      {form && <TankForm key={form.tank?.id ?? 'novo'} crops={crops} centers={centers} here={here} cattle={cattle} tank={form.tank} stock={tanks.stock} reload={tanks.load} onClose={() => setForm(null)} />}
    </Page>
  );
}

const MOVE = 'id,tonel,tipo,quantidade,data,observacao,colheita,por_nome,criado_em,maquina_nome,destino,origem,fornecedor,nota,motivo,acerto,armazem,curral,campo,ordenhas(id),tonel_custos(preco,valor),tonel_vendas(preco,valor)';
function OneTank({ tank: t, cattle, owner, places, tanks, onNote, onEdit, onGone }: { tank: Tank; cattle: boolean; owner?: string; places: string[]; tanks: Tanks; onNote: (t: string) => void; onEdit: () => void; onGone: () => void }) {
  const people = useOperators(true), free = t.liberados ?? [], enter = t.entram ?? [], both = takesIn(t.tipo), fuel = t.tipo === 'combustivel', /** Ração também se compra; leite e colheita são da fazenda. */ bought = fuel || t.tipo === 'beneficiamento', /** Sem o preço, o custo não fecha. */ priced = fuel || (cattle && t.tipo === 'beneficiamento'), per = fuel ? 'litro' : 'quilo';
  const [version, setVersion] = useState(0), targets = useTargets(t.tipo, places, version), [to, setTo] = useState(''), [newDepot, setNewDepot] = useState(false), [price, setPrice] = useState(''), [from, setFrom] = useState(noFrom), [bill, setBill] = useState(''), [mean, setMean] = useState<number | null>(null), [pricing, setPricing] = useState<Move | null>(null), p = parseNum(price), firms = useFirms(), mate = partnerText(t, firms.list);
  const f = fillOf(t, tanks.stock), manual = t.origem === 'manual', origins = useOrigins(t.id, manual, version), [moves, setMoves] = useState<Move[] | null>(null), [way, setWay] = useState<Move['tipo'] | 'descarte'>('entrada'), waste = way === 'descarte', [reason, setReason] = useState(''), d = DENSITY[t.tipo], /** O leite se mede em litros; o tanque guarda em quilos. */ [litres, setLitres] = useState(!!d), size = (n: number) => sizeOf(n, t.tipo), [selling, setSelling] = useState<Move | null>(null), [fixing, setFixing] = useState<Move | null>(null), [amount, setAmount] = useState(''), [day, setDay] = useState(today), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [asking, setAsking] = useState<Move | 'tank' | null>(null);
  /** Quantos movimentos pedir, e os antigos que ainda estão sem preço: eles não podem sumir do lembrete. */
  const want = useRef(STEP), [limit, setLimit] = useState(STEP), [older, setOlder] = useState<Move[]>([]);
  const load = useCallback(async () => { const limit = want.current, { data } = await upTo<Move>(limit, (x, y) => cloud!.from('tonel_movimentos').select(MOVE).eq('tonel', t.id).order('data', { ascending: false }).order('criado_em', { ascending: false }).order('id').range(x, y)); if (data) setMoves(data); setLimit(limit); const { data: ids } = await cloud!.rpc('tonel_pendentes', { p_tonel: t.id }), have = new Set((data ?? []).map((m) => m.id)), miss = (Array.isArray(ids) ? ids as string[] : []).filter((x) => !have.has(x)), old: Move[] = []; for (const part of chunks(miss)) { const r = await cloud!.from('tonel_movimentos').select(MOVE).in('id', part); if (r.data) old.push(...(r.data as unknown as Move[])); } setOlder(old); const c = await cloud!.from('tonel_precos').select('custo').eq('tonel', t.id).maybeSingle(); if (!c.error) setMean(c.data ? Number(c.data.custo) : null); }, [t.id]);
  useEffect(() => { load(); }, [load, t.entrou, t.saiu]);
  // a empresa do tonel já vem escolhida: na compra, de quem vem; no leite, para quem vai
  useEffect(() => { if (t.tipo !== 'leite' && t.armazem && origins?.some((o) => o.id === t.armazem)) setFrom((f0) => (f0.id || f0.other ? f0 : { ...f0, id: t.armazem! })); }, [origins, t.armazem, id]);
  useEffect(() => { if (t.tipo === 'leite' && way === 'saida' && t.armazem && targets?.some((o) => o.id === t.armazem)) setTo((v) => v || t.armazem!); }, [targets, way, t.armazem, id]);
  const { busy, error, act } = useAction(async () => { await Promise.all([tanks.load(), load()]); }), typed = parseNum(amount), q = typed === null ? null : +(typed * (litres && d ? d : 1)).toFixed(1), /** Venda de leite: o preço pode ficar para depois. */ sells = way === 'saida' && t.tipo === 'leite' && !!to && to !== LOSS, room = Math.max(0, Number(t.capacidade) - f.amount);
  const wrong = !((q ?? 0) > 0) ? 'Informe a quantidade.' : way !== 'entrada' && q! > f.amount + 0.05 ? `Só tem ${size(f.amount)}.` : way === 'entrada' && q! > room + 0.05 ? `Só cabem mais ${size(room)}.` : waste && reasonProblem(reason, note) ? reasonProblem(reason, note) : way === 'entrada' && priced && !((p ?? 0) > 0) ? `Informe quanto pagou no ${per}.` : (way === 'entrada' || sells) && price.trim() && !((p ?? 0) > 0) ? 'Confira o preço.' : way === 'entrada' && fromProblem(from, origins, note) ? fromProblem(from, origins, note) : way === 'saida' && targetProblem(t.tipo, to, note) ? targetProblem(t.tipo, to, note) : badYear(day) ? badYear(day) : !day || day > today() ? 'A data não pode ser no futuro.' : '';
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      if (way === 'entrada') await putIn(t, from, origins, { id, kg: q!, day, note: note.trim(), price: p, bill: bill.trim() });
      else if (waste) tankFail((await cloud!.rpc('tonel_descartar', { p_id: id, p_tonel: t.id, p_quilos: q, p_data: day, p_motivo: reason, p_observacao: note.trim() })).error, t.tipo);
      else tankFail((await cloud!.rpc('tonel_mover', { p_id: id, p_tonel: t.id, p_tipo: way, p_quilos: q, p_data: day, p_observacao: note.trim(), ...targetArgs(t.tipo, to, targets, note) })).error, t.tipo);
      if (sells && (p ?? 0) > 0) tankFail((await cloud!.rpc('tonel_vender', { p_id: id, p_preco: p })).error);
      onNote(waste ? `Descarte de ${size(q!)} registrado. Soma em Perdas.` : `${way === 'entrada' ? 'Entrada' : 'Saída'} de ${size(q!)} registrada.`);
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTo(''); setReason(''); setPrice(''); setFrom(noFrom()); setBill(''); setTried(false);
    });
  }
  /** Leite que saiu para o laticínio sem o preço. */
  const unsold = t.tipo === 'leite' ? [...(moves ?? []), ...older].filter((m) => m.tipo === 'saida' && !m.motivo && m.armazem && !m.tonel_vendas) : [];
  const unpriced = priced ? [...(moves ?? []), ...older].filter((m) => m.tipo === 'entrada' && m.tonel_custos?.preco == null) : [];
  return <>
    <div className="tank-top">
      <Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} />
      <div><h2>{t.nome}</h2><p className="solo-soft">{tankLabel(t)}{owner && `, ${owner}`}. {mate && `${mate}. `}Cabem {size(Number(t.capacidade))}</p>
        <dl className="tank-sum"><div><dt>Tem agora, {fullness(f.level)}</dt><dd>{f.lost ? 'Estoque desligado' : size(f.amount)}</dd></div>{manual && <><div className="in"><dt>Entrada total</dt><dd>{size(Number(t.entrou))}</dd></div><div className="out"><dt>Saída total</dt><dd>{size(Number(t.saiu))}</dd></div></>}{mean !== null && <div><dt>Preço médio</dt><dd>{reais(mean)} o {per}</dd></div>}</dl>
        <div className="row"><button disabled={busy} onClick={onEdit}>Mudar</button><More of={t.nome} disabled={busy} items={[{ label: 'Excluir', danger: true, run: () => setAsking('tank') }]} /></div></div>
    </div>
    {!t.proprio && !t.armazem && <div className="week-send price-miss"><p><b>Falta a empresa deste tonel</b><span>{PARTNER[t.tipo].ask}{PARTNER[t.tipo].own ? ', ou se é da própria fazenda' : ''}.</span></p><button disabled={busy} onClick={onEdit}>Informar</button></div>}
    {unpriced.length > 0 && <div className="week-send price-miss"><p><b>Falta o preço de {amountOf(unpriced.reduce((n, m) => n + Number(m.quantidade), 0), t.tipo)}</b><span>Sem ele, o custo {fuel ? 'do diesel' : 'da ração'} fica incompleto.</span></p><button disabled={busy} onClick={() => setPricing(unpriced[0])}>Informar preço</button></div>}
    {unsold.length > 0 && <div className="week-send price-miss"><p><b>Falta o preço de {size(unsold.reduce((n, m) => n + Number(m.quantidade), 0))} vendidos</b><span>{unsold.length === 1 ? `${unsold[0].destino}, ${br(unsold[0].data)}.` : `${unsold.length} saídas.`} Preencha quando o laticínio pagar.</span></p><button disabled={busy} onClick={() => setSelling(unsold.at(-1)!)}>Informar preço</button></div>}
    {f.lost && <p className="os-note">Este tonel acompanha um produto do Estoque que não está disponível agora. Ele volta sozinho quando o Estoque ou o produto for reativado. Para registrar por aqui, toque em Mudar e escolha Eu registro as entradas e saídas.</p>}
    {manual ? <form className="os-form sheetless" onSubmit={send} noValidate>
      <fieldset><legend>Registrar</legend>
        <div className="os-wide tank-way" role="group" aria-label="Entrada, saída ou descarte">{(['entrada', 'saida', 'descarte'] as const).map((k) => <button key={k} type="button" aria-pressed={way === k} onClick={() => { setWay(k); setTried(false); setPrice(''); }}>{k === 'entrada' ? 'Entrada' : k === 'saida' ? 'Saída' : 'Descarte'}</button>)}</div>
        {d && <div className="os-wide tank-way" role="group" aria-label="Medida"><button type="button" aria-pressed={litres} onClick={() => setLitres(true)}>Litros</button><button type="button" aria-pressed={!litres} onClick={() => setLitres(false)}>Quilos</button></div>}
        <label>Quantidade ({litres && d ? 'litros' : unitOf(t.tipo)})<input id="tank-kg" inputMode="decimal" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label>Data<input type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
        {way === 'entrada' && <div className="os-wide"><Source kind={t.tipo} list={origins} value={from} onChange={setFrom} onNew={() => setNewDepot(true)} /></div>}
        {way === 'entrada' && bought && <>
          <label>Preço pago por {per} (R$){!priced && ', opcional'}<input id="tank-price" inputMode="decimal" maxLength={10} value={price} placeholder="6,10" onChange={(e) => setPrice(e.target.value)} />{(p ?? 0) > 0 && (q ?? 0) > 0 && <small>Total da compra: {reais(p! * q!)}</small>}</label>
          <label>Número da nota (opcional)<input id="tank-bill" maxLength={40} value={bill} onChange={(e) => setBill(e.target.value)} /></label></>}
        {waste && <Reason kind={t.tipo} value={reason} onChange={setReason} />}
        {way === 'saida' && <div className="os-wide"><Target kind={t.tipo} list={targets} value={to} onChange={setTo} loss />{goesTo(t.tipo) === 'armazem' && to !== LOSS && <button type="button" className="os-link" onClick={() => setNewDepot(true)}>Cadastrar empresa</button>}</div>}
        {sells && <label>R$ por litro (opcional)<input id="milk-price" inputMode="decimal" maxLength={8} value={price} placeholder="2,30" onChange={(e) => setPrice(e.target.value)} />{(p ?? 0) > 0 && (q ?? 0) > 0 ? <small>Total: {reais(Math.round((Math.round((q! / d!) * 10) / 10) * p! * 100) / 100)}</small> : <small>Não sabe ainda? Deixe em branco e preencha depois.</small>}</label>}
        <label className="os-wide">Observação{(waste ? reason === 'Outro' : way === 'saida' ? to === LOSS || to === ELSEWHERE : from.other) ? '' : ' (opcional)'}<input id="tank-note" maxLength={120} value={note} placeholder={way === 'entrada' ? '' : waste ? (reason === 'Outro' ? 'O que aconteceu' : '') : to === LOSS ? 'Contagem, medida errada' : ''} onChange={(e) => setNote(e.target.value)} /></label>
      </fieldset>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : way === 'entrada' ? 'Dar entrada' : waste ? 'Registrar descarte' : 'Dar saída'}</button></div>
    </form> : !f.lost && <p className="solo-soft">Este tonel acompanha o Estoque: as entradas e saídas são feitas lá.</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    {manual && <section className="tank-free"><h3>{both ? 'Quem registra entrada e saída' : 'Quem registra saída'}</h3><p className="solo-soft">O operador marcado vê este tonel no celular dele e lança só o que você liberar. {both && t.tipo === 'leite' ? (cattle ? 'A entrada é a ordenha: ele escolhe o lote ou a vaca, e ela aparece também na Pecuária. ' : 'A entrada é o leite da ordenha ou de outra empresa. ') : both ? 'A entrada serve para a ração ou silagem feita na fazenda. O preço é com você. ' : 'A entrada continua com você. '}Para excluir, ele precisa da sua autorização.</p>
      {!people ? <p className="solo-soft">Carregando.</p> : !people.length ? <p className="solo-soft">Nenhum operador cadastrado. Cadastre em Usuários da empresa.</p> : <ul className="tank-crew">{people.map((p) => <li key={p.id}><b>{p.nome}</b>{([...(both ? ['entram'] : []), 'liberados'] as ('entram' | 'liberados')[]).map((k) => { const list = k === 'entram' ? enter : free, what = k === 'entram' ? 'entrada' : 'saída'; return <label key={k} className="check"><input type="checkbox" aria-label={`${p.nome}: ${what}`} disabled={busy} checked={list.includes(p.id)} onChange={(e) => { const yes = e.target.checked, next = yes ? [...list, p.id] : list.filter((x) => x !== p.id); act(async () => { tankFail((await cloud!.from('toneis').update({ [k]: next }).eq('id', t.id)).error); onNote(yes ? `${p.nome} já pode dar ${what} em ${t.nome}.` : `${p.nome} não dá mais ${what} em ${t.nome}.`); }); }} />{what === 'entrada' ? 'Entrada' : 'Saída'}</label>; })}</li>)}</ul>}</section>}
    {manual && moves && moves.length > 0 && <section className="moves"><Grid inline newest name="Lançamentos" about="Tudo o que entrou e saiu deste tonel." rows={moves} id={(m) => m.id} day="data" by={['o', 'Entradas e saídas']} find="Buscar por pessoa, origem, máquina, nota" file={`lancamentos-${t.nome}`} empty="Nenhum lançamento."
      cols={[{ key: 'data', name: 'Data', v: (m) => m.data, date: true }, { key: 'o', name: 'Lançamento', v: (m) => (m.motivo ? 'Descarte' : m.tipo === 'entrada' ? 'Entrada' : 'Saída'), show: (m) => <span className={m.tipo === 'entrada' ? 'move-in' : 'move-out'}>{m.motivo ? 'Descarte' : m.tipo === 'entrada' ? 'Entrada' : 'Saída'}</span>, pick: true },
        { key: 'qtd', name: 'Quantidade', right: true, v: (m) => (m.tipo === 'entrada' ? 1 : -1) * Number(m.quantidade), text: (m) => size(Number(m.quantidade)) },
        { key: 'onde', name: 'De onde, para onde', v: (m) => (m.tipo === 'entrada' ? (m.origem ? `de ${m.origem}` : m.fornecedor ? `de ${m.fornecedor}` : m.colheita ? 'da colheita' : 'não informado') : m.motivo ? m.motivo : m.acerto ? 'acerto de contagem' : m.maquina_nome || m.destino ? `para ${m.maquina_nome || m.destino}` : ''), pick: true },
        { key: 'preco', name: `Preço por ${t.tipo === 'leite' ? 'litro' : per}`, right: true, v: (m) => (m.tonel_vendas ? Number(m.tonel_vendas.preco) : m.tonel_custos?.preco != null ? Number(m.tonel_custos.preco) : null), text: (m) => (m.tonel_vendas ? reais(Number(m.tonel_vendas.preco)) : m.tonel_custos?.preco != null ? reais(Number(m.tonel_custos.preco)) : '') },
        { key: 'valor', name: 'Valor', right: true, v: (m) => (m.tonel_vendas ? Number(m.tonel_vendas.valor) : m.tonel_custos?.valor != null ? Number(m.tonel_custos.valor) : null), text: (m) => (m.tonel_vendas ? reais(Number(m.tonel_vendas.valor)) : m.tonel_custos?.valor != null ? reais(Number(m.tonel_custos.valor)) : '') },
        { key: 'nota', name: 'Nota', v: (m) => m.nota }, { key: 'obs', name: 'Observação', v: (m) => m.observacao }, { key: 'por', name: 'Lançado por', v: (m) => m.por_nome, pick: true }] as Col<Move>[]}
      acts={(m) => !m.colheita && <More of={`lançamento de ${br(m.data)}`} disabled={busy} items={[m.tipo === 'entrada' && bought && { label: m.tonel_custos?.preco != null ? 'Corrigir preço' : 'Informar preço', run: () => setPricing(m) }, t.tipo === 'leite' && m.tipo === 'saida' && !m.motivo && !!m.armazem && { label: m.tonel_vendas ? 'Corrigir preço' : 'Informar preço', run: () => setSelling(m) }, !m.motivo && !m.curral && !m.maquina_nome && !(m.ordenhas?.length) && (m.tipo === 'entrada' || t.tipo !== 'combustivel') && { label: m.tipo === 'entrada' ? 'Corrigir de onde veio' : 'Corrigir para onde foi', run: () => setFixing(m) }, { label: 'Excluir', danger: true, run: () => setAsking(m) }]} />} />
      <ShowMore shown={moves.length} limit={limit} onMore={() => { want.current = limit + STEP; return load(); }} /></section>}
    {newDepot && <DepotForm onSaved={async (d) => { setVersion((n) => n + 1); if (way === 'entrada') setFrom({ ...from, id: d.id, other: false }); else setTo(d.id); onNote(`${d.nome} cadastrado.`); }} onClose={() => setNewDepot(false)} kind={usual(t.tipo)} />}
    {selling && <PriceForm sale move={selling} label={`${size(Number(selling.quantidade))} para ${selling.destino}, ${br(selling.data)}`} per="litro" onSaved={async () => { await load(); onNote('Preço gravado. O recebido do mês foi refeito.'); }} onClose={() => setSelling(null)} />}
    {fixing && <FixPlace move={fixing} tank={t} label={`${size(Number(fixing.quantidade))}, ${br(fixing.data)}`} origins={origins} targets={targets} onSaved={async () => { await load(); onNote('Corrigido. A quantidade não mudou.'); }} onClose={() => setFixing(null)} />}
    {pricing && <PriceForm move={pricing} label={`${amountOf(Number(pricing.quantidade), t.tipo)}, entrada de ${br(pricing.data)}`} per={per} onSaved={async () => { await Promise.all([tanks.load(), load()]); onNote('Preço gravado. O custo das saídas foi refeito.'); }} onClose={() => setPricing(null)} />}
    {asking === 'tank' && <Confirm title={`Excluir ${t.nome}?`} text="Ele sai do painel da fazenda, com todas as entradas e saídas. Não dá para desfazer." ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => { tankFail((await cloud!.from('toneis').delete().eq('id', t.id)).error); onGone(); onNote(`${t.nome} foi excluído.`); })} />}
    {asking && asking !== 'tank' && <Confirm title={asking.motivo ? 'Excluir este descarte?' : `Excluir esta ${asking.tipo === 'entrada' ? 'entrada' : 'saída'}?`} text={`${size(Number(asking.quantidade))} ${asking.tipo === 'entrada' ? 'saem do' : 'voltam para o'} tonel.`} ok="Excluir" onClose={() => setAsking(null)} onYes={() => act(async () => tankFail((await cloud!.rpc('tonel_desfazer', { p_id: asking.id })).error), `${asking.motivo ? 'Descarte excluído' : asking.tipo === 'entrada' ? 'Entrada excluída' : 'Saída excluída'}.`)} />}
  </>;
}

/** Preço que faltou, ou que foi digitado errado: refaz o custo de tudo o que já saiu. */
function PriceForm({ move: m, label, per, sale, onSaved, onClose }: { /** Leite vendido, e não compra. */ sale?: boolean; move: Move; label: string; per: string; onSaved: () => Promise<void>; onClose: () => void }) {
  const old = sale ? m.tonel_vendas?.preco : m.tonel_custos?.preco, [v, setV] = useState(old != null ? String(Number(old)).replace('.', ',') : ''), [tried, setTried] = useState(false), { busy, error, act } = useAction(onSaved), p = parseNum(v);
  return (
    <Modal title={sale ? 'Preço do leite' : 'Preço pago'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if ((p ?? 0) > 0) act(async () => { tankFail((await cloud!.rpc(sale ? 'tonel_vender' : 'tonel_preco', { p_id: m.id, p_preco: p })).error); onClose(); }); }}>
        <p>{label}.</p>
        <label>Preço por {per} (R$)<input id="fix-price" inputMode="decimal" maxLength={10} autoFocus value={v} onChange={(e) => setV(e.target.value)} />{(p ?? 0) > 0 && <small>Total: {reais(sale ? Math.round(Math.round((Number(m.quantidade) / DENSITY.leite!) * 10) / 10 * p! * 100) / 100 : p! * Number(m.quantidade))}</small>}</label>
        {tried && !((p ?? 0) > 0) && <p className="warn" role="alert">Informe o preço.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Origem ou destino errado: corrige sem excluir, e a quantidade fica como está. */
function FixPlace({ move: m, tank: t, label, origins, targets, onSaved, onClose }: { move: Move; tank: Tank; label: string; origins: Origin[] | null; targets: Option[] | null; onSaved: () => Promise<void>; onClose: () => void }) {
  const enters = m.tipo === 'entrada', [v, setV] = useState(''), [text, setText] = useState(''), [tried, setTried] = useState(false), { busy, error, act } = useAction(onSaved), free = enters || t.tipo === 'beneficiamento';
  const list = enters ? (origins ?? []).filter((o) => o.tipo === 'empresa' || o.tipo === 'talhao').map((o): Option => ({ id: o.id, name: o.nome, hint: o.dica })) : t.tipo === 'beneficiamento' ? [] : targets ?? [], o = origins?.find((x) => x.id === v), bad = !v && !(free && text.trim());
  return (
    <Modal title={enters ? 'Corrigir de onde veio' : 'Corrigir para onde foi'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (bad) return; act(async () => { tankFail((await cloud!.rpc('tonel_corrigir', { p_id: m.id, p_armazem: v && o?.tipo !== 'talhao' ? v : null, p_campo: o?.tipo === 'talhao' ? v : null, p_texto: v ? null : text.trim() })).error); onClose(); }); }}>
        <p>{label}. Hoje está: {(enters ? m.origem || m.fornecedor : m.destino) || 'não informado'}.</p>
        {list.length > 0 && <Pick id="fix-place" label={enters ? 'Veio de' : 'Foi para'} placeholder="Escreva o nome" eager none="Nada cadastrado com este nome." list={list} value={v} onChange={setV} />}
        {free && !v && <label>{list.length ? 'Ou escreva' : 'Para onde foi'}<input id="fix-text" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} /></label>}
        {tried && bad && <p className="warn" role="alert">Escolha na lista{free ? ' ou escreva' : ''}.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Corrigir'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

const show = (n?: number) => (n ? Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1, useGrouping: false }) : '');
function TankForm({ crops, centers, here, cattle, tank, stock, reload, onClose }: { crops: string[]; centers: Center[]; here: string; cattle: boolean; tank?: Tank; stock: Stocked[]; reload: () => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => tank?.id ?? crypto.randomUUID()), [first] = useState(() => crypto.randomUUID()), [nome, setNome] = useState(tank?.nome ?? ''), [tipo, setTipo] = useState<TankKind>(tank?.tipo ?? 'leite'), [cap, setCap] = useState(show(tank?.capacidade)), [now, setNow] = useState(''), [from, setFrom] = useState(tank?.origem === 'estoque' ? tank.ref! : ''), [low, setLow] = useState(show(tank?.minimo ?? undefined)), [price, setPrice] = useState(''), [tried, setTried] = useState(false), [center, setCenter] = useState(tank ? centers.find((x) => x.id === tank.centro)?.id ?? '' : here), [crop, setCrop] = useState(tank?.cultura ?? '');
  const firms = useFirms(), [adding, setAdding] = useState(false), [mate, setMate] = useState<With>({ armazem: tank?.armazem ?? '', proprio: !!tank?.proprio }), /** Trocou o tipo: a escolha de antes pode não servir. */ kindTo = (k: TankKind) => { setTipo(k); if (!PARTNER[k].own && mate.proprio) setMate({ armazem: '', proprio: false }); }, tied = mate.proprio || !!mate.armazem;
  const { busy, error, act } = useAction(reload), c = parseNum(cap), q = now.trim() ? parseNum(now) : 0, fuels = useMemo(() => stock.filter((s) => (s.categoria === 'Combustível' && kiloOf(s.unidade)) || s.id === from), [stock, from]), has = tank && tank.origem === 'manual' ? Number(tank.entrou) - Number(tank.saiu) : 0, gone = !!tank && tank.origem === 'estoque' && !fuels.some((s) => s.id === tank.ref), link = tipo === 'combustivel' && (fuels.length > 0 || gone) && (!tank || tank.origem === 'estoque' || !Number(tank.entrou));
  const auto = link && !!from, fuel = tipo === 'combustivel', feed = cattle && tipo === 'beneficiamento', priced = fuel || feed, watched = fuel || feed, m = low.trim() ? parseNum(low) : null, p = parseNum(price);
  const wrong = !tied ? PARTNER[tipo].need : !nome.trim() ? 'Dê um nome.' : tipo === 'colheita' && !crop ? 'Escolha qual cultura fica neste silo.' : !((c ?? 0) > 0) ? `Informe quantos ${tipo === 'combustivel' ? 'litros' : 'quilos'} cabem.` : c! < has ? `Ele já tem ${amountOf(has, tipo)}. A capacidade não pode ser menor.` : !tank && !auto && !((q ?? -1) >= 0) ? 'Confira a quantidade que já tem.' : !tank && !auto && q! > c! ? `Cabem ${amountOf(c!, tipo)}, e você informou ${amountOf(q!, tipo)}.` : !tank && !auto && priced && q! > 0 && !((p ?? 0) > 0) ? (fuel ? 'Informe quanto pagou no litro do diesel que já tem.' : 'Informe quanto custou o quilo da ração que já tem.') : watched && low.trim() && !((m ?? 0) > 0 && m! < c!) ? 'O limite do aviso precisa ser maior que zero e menor do que cabe.' : '';
  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    act(async () => {
      const row = { nome: nome.trim(), tipo, capacidade: c, origem: auto ? 'estoque' : 'manual', ref: auto ? from : null, minimo: watched ? m : tank?.minimo ?? null, centro: center || null, cultura: tipo === 'colheita' ? crop : null, armazem: mate.armazem || null, proprio: mate.proprio };
      if (tank) tankFail((await cloud!.from('toneis').update(row).eq('id', id)).error);
      else {
        tankFail((await cloud!.from('toneis').upsert({ id, ...row }, { ignoreDuplicates: true })).error);
        if (!auto && q! > 0) tankFail((await cloud!.rpc('tonel_mover', { p_id: first, p_tonel: id, p_tipo: 'entrada', p_quilos: q, p_data: today(), ...(mate.armazem && tipo !== 'leite' ? { p_observacao: 'Quantidade inicial', p_armazem: mate.armazem } : { p_observacao: '', p_origem: 'Quantidade inicial' }), p_preco: priced ? p : null })).error);
      }
      onClose();
    }, `${nome.trim()} ${tank ? 'atualizado' : 'criado'}.`);
  }
  return (
    <Modal title={tank ? `Mudar ${tank.nome}` : 'Novo silo ou tonel'} onClose={busy ? undefined : onClose}>
      <form className="tank-form" onSubmit={save} noValidate>
        <div className="tank-kinds" role="group" aria-label="Tipo">{TANKS.map((k) => <button type="button" key={k.id} aria-pressed={tipo === k.id} onClick={() => kindTo(k.id)}><Vessel kind={k.id} color={k.color} level={0.6} label={k.name} /><b>{k.name}</b><small>{k.hint}</small></button>)}</div>
        <Partner key={tipo} kind={tipo} value={mate} onChange={setMate} firms={firms} onAdd={() => setAdding(true)} />
        {!tied && !tank ? <p className="solo-soft">Escolhida a empresa, o resto do cadastro aparece aqui.</p> : <>
        <label>Nome<input id="tank-name" value={nome} maxLength={40} autoComplete="off" placeholder={`${tankOf(tipo).name} 1`} onChange={(e) => setNome(e.target.value)} /></label>
        {tipo === 'colheita' && <label>Qual cultura<select id="tank-crop" value={crop} onChange={(e) => setCrop(e.target.value)}><option value="" disabled>Escolha a cultura</option>{[...new Set([...crops, ...(crop ? [crop] : [])])].map((x) => <option key={x}>{x}</option>)}</select></label>}
        {(centers.length > 1 || cattle) && <label>De qual fazenda ou curral<select id="tank-center" value={center} onChange={(e) => setCenter(e.target.value)}><option value="">Todas, sem separar</option>{centers.map((x) => <option key={x.id} value={x.id}>{x.pen ? `Curral: ${x.name}` : x.name}</option>)}</select><small>O custo deste tonel fica com ela.</small></label>}
        <label>Quanto cabe ({unitOf(tipo)})<input id="tank-cap" inputMode="decimal" maxLength={14} value={cap} onChange={(e) => setCap(e.target.value)} /></label>
        {watched && <label>Avisar a chefia e o Escritório quando baixar para ({unitOf(tipo)})<input id="tank-low" inputMode="decimal" maxLength={14} value={low} placeholder="Sem aviso" onChange={(e) => setLow(e.target.value)} /><small>Ele recebe o aviso de que é hora de {fuel ? 'comprar diesel' : 'repor a ração'}.</small></label>}
        {link && <label>Quantidade<select id="tank-from" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Eu registro as entradas e saídas</option>{gone && <option value={tank!.ref!}>Acompanhar o Estoque (desligado agora)</option>}{fuels.map((s) => <option key={s.id} value={s.id}>Acompanhar o Estoque: {s.nome}, tem {Number(s.saldo).toLocaleString('pt-BR')} {s.unidade}</option>)}</select></label>}
        {auto ? <p>Sobe e desce sozinho com o Estoque.</p> : !tank && <label>Quanto já tem ({unitOf(tipo)})<input id="tank-now" inputMode="decimal" maxLength={14} value={now} placeholder="0" onChange={(e) => setNow(e.target.value)} /></label>}
        {!auto && !tank && priced && (q ?? 0) > 0 && <label>Preço pago por {fuel ? 'litro' : 'quilo'} (R$)<input id="tank-first-price" inputMode="decimal" maxLength={10} value={price} placeholder="6,10" onChange={(e) => setPrice(e.target.value)} /></label>}
        </>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row">{(tied || tank) && <button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button>}<button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
      {adding && <DepotForm kind={usual(tipo)} onSaved={async (d) => { await firms.load(); setMate({ armazem: d.id, proprio: false }); }} onClose={() => setAdding(false)} />}
    </Modal>
  );
}
