import { Failed } from '../Failed';
import { useEffect, useState } from 'react';
import { Confirm, Modal, useAction, values } from '../Access';
import { cloud, upTo } from '../cloud';
import { hasPlugin } from '../pluginCatalog';
import type { User } from '../session';
import { num } from '../solo/store';
import { Grid, type Col } from '../pasta/Grid';
import { Page } from './Page';
import { Reason, reasonProblem } from '../painel/Reason';
import { amount } from './Registers';
import { badYear, CATEGORIES, check, FUEL, MEDICINE, money, today, typed, UNITS, useSetup, type Item, type Move } from './store';
import { ShowMore, STEP } from '../ShowMore';
import { BatchFields, batchOf, Batches, Official, type Found } from './Batches';
import { CHEM, CLOSED_HOURS, isChem, monthText } from './batch';

const low = (i: Item) => i.ativo && (i.saldo <= 0 || (i.minimo !== null && i.saldo < i.minimo));

/** Estoque: o saldo só muda por entrada, ajuste ou ordem de serviço, e cada mudança fica no histórico. */
export function Stock({ user, orders, back, onBack }: { user: User; orders: Map<string, string>; back: string; onBack: () => void }) {
  const { setup, failed, load } = useSetup(user);
  const [open, setOpen] = useState<{ what: 'item' | 'entrada' | 'ajuste' | 'descarte' | 'historico' | 'lotes'; item?: Item } | null>(null);
  const [removing, setRemoving] = useState<Item | null>(null);
  const { busy, error, act } = useAction(load);
  const items = setup?.items ?? [], total = items.reduce((s, i) => s + i.saldo * i.custo, 0), few = items.filter(low), bare = items.filter((i) => i.ativo && isChem(i) && !i.ficha), old = (setup?.batches ?? []).filter((b) => b.validade && b.validade < today()).map((b) => `${items.find((i) => i.id === b.item)?.nome ?? 'Produto'}, lote ${b.lote || 'sem número'}, em ${monthText(b.validade)}`), [last, setLast] = useState<Map<string, string>>(new Map());
  // a última compra de cada produto, para achar por data
  useEffect(() => { if (!setup) return; let live = true; cloud!.rpc('estoque_ultimas').then(({ data }) => { if (live && data && typeof data === 'object' && !Array.isArray(data)) setLast(new Map(Object.entries(data as Record<string, string>))); }); return () => { live = false; }; }, [setup]);
  const stateOf = (i: Item) => (!i.ativo ? 'Desativado' : i.saldo <= 0 ? 'Acabou' : low(i) ? 'Acabando' : 'Em dia');
  const cols: Col<Item>[] = [{ key: 'nome', name: 'Produto', v: (i) => i.nome }, { key: 'categoria', name: 'Categoria', v: (i) => i.categoria, pick: true }, { key: 'saldo', name: 'Em estoque', right: true, v: (i) => i.saldo, text: (i) => `${num(i.saldo)} ${i.unidade}` }, { key: 'minimo', name: 'Mínimo', right: true, v: (i) => i.minimo, text: (i) => (i.minimo === null ? '' : `${num(i.minimo)} ${i.unidade}`) }, { key: 'estado', name: 'Situação', v: stateOf, pick: true, show: (i) => <span className={`st-${stateOf(i).split(' ')[0].toLowerCase()}`}>{stateOf(i)}</span> }, { key: 'custo', name: 'Custo médio', right: true, v: (i) => i.custo || null, text: (i) => (i.custo > 0 ? `${money(i.custo)}/${i.unidade}` : '') }, { key: 'valor', name: 'Valor em estoque', right: true, v: (i) => i.saldo * i.custo, text: (i) => (i.saldo * i.custo ? money(i.saldo * i.custo) : ''), sum: money }, { key: 'entrou', name: 'Última entrada', date: true, v: (i) => last.get(i.id) }, { key: 'desde', name: 'Cadastrado em', date: true, v: (i) => i.criado_em?.slice(0, 10) }];
  return (
    <Page icon="box" title="Estoque" back={back} onBack={onBack}>
      {failed && <Failed onRetry={load} />}
      {error && <p className="warn" role="alert">{error}</p>}
      {few.length > 0 && <p className="warn">Acabando: {few.slice(0, 6).map((i) => `${i.nome} (${num(i.saldo)} ${i.unidade})`).join(', ')}{few.length > 6 && ` e mais ${few.length - 6}. Filtre a coluna Situação para ver todos`}.</p>}
      {old.length > 0 && <p className="warn">Vencido: {old.slice(0, 4).join('; ')}{old.length > 4 && ` e mais ${old.length - 4}`}. Use Descarte para tirar do estoque.</p>}
      {bare.length > 0 && <p className="warn">Falta completar a ficha: {bare.slice(0, 6).map((i) => i.nome).join(', ')}{bare.length > 6 && ` e mais ${bare.length - 6}`}. Toque em Editar e escolha o produto na lista.</p>}
      {!setup && !failed && <p className="solo-soft">Carregando.</p>}
      {setup && <Grid name="Produtos da fazenda" about={items.length ? `${items.length} ${items.length === 1 ? 'produto' : 'produtos'}, ${money(total)} em estoque` : 'Cadastre defensivos, adubos, sementes e o diesel do tanque.'} rows={items} id={(i) => i.id} cols={cols} find="Buscar produto" file="estoque" by={['categoria', 'Todas as categorias']} day="entrou" empty="Nenhum produto ainda. A pulverização só pode ser lançada com o produto cadastrado aqui."
        actions={<button className="primary" onClick={() => setOpen({ what: 'item' })}>Cadastrar produto</button>} off={(i) => !i.ativo} alert={low}
        acts={(i) => <><button disabled={busy} onClick={() => setOpen({ what: 'entrada', item: i })}>Entrada</button><button disabled={busy} onClick={() => setOpen({ what: 'item', item: i })}>Editar</button></>}
        more={(i) => <><button disabled={busy} onClick={() => setOpen({ what: 'ajuste', item: i })}>Ajustar o saldo</button><button disabled={busy} onClick={() => setOpen({ what: 'descarte', item: i })}>Descarte: venceu, vazou</button><button disabled={busy} onClick={() => setOpen({ what: 'historico', item: i })}>Histórico</button>{isChem(i) && <button disabled={busy} onClick={() => setOpen({ what: 'lotes', item: i })}>Lotes e notas</button>}</>} />}
      {open?.what === 'item' && <ItemForm cattle={hasPlugin(user, 'pecuaria')} item={open.item} reload={load} onClose={() => setOpen(null)} onOff={open.item && (() => { const i = open.item!; setOpen(null); act(async () => check((await cloud!.from('estoque_itens').update({ ativo: !i.ativo }).eq('id', i.id)).error), `${i.nome} ${i.ativo ? 'desativado' : 'ativado'}.`); })} onRemove={open.item && (() => { setRemoving(open.item!); setOpen(null); })} />}
      {(open?.what === 'entrada' || open?.what === 'ajuste') && <MoveForm kind={open.what} item={open.item!} reload={load} onClose={() => setOpen(null)} />}
      {open?.what === 'descarte' && <WasteForm item={open.item!} reload={load} onClose={() => setOpen(null)} />}
      {open?.what === 'historico' && <History item={open.item!} orders={orders} reload={load} onClose={() => setOpen(null)} />}
      {open?.what === 'lotes' && <Batches item={open.item!} reload={load} onClose={() => setOpen(null)} />}
      {removing && <Confirm title={`Excluir ${removing.nome}?`} text="O saldo e as entradas dele também saem, e isso fica sinalizado na auditoria. O que já foi usado em uma ordem não pode ser excluído, só desativado." ok="Excluir produto" onYes={() => act(async () => check((await cloud!.from('estoque_itens').delete().eq('id', removing.id)).error), `${removing.nome} excluído do estoque.`)} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

/** A entrada do defensivo abre um lote, com a nota e a receita dela. */
const enter = async (id: string, item: string, quantidade: number, valor: number | null, data: string, lote: ReturnType<typeof batchOf>, observacao = '') => check((await cloud!.rpc('estoque_entrada', { p_id: id, p_item: item, p_quantidade: quantidade, p_valor: valor, p_data: data, p_observacao: observacao, p_lote: lote })).error);
const move = async (id: string, item: string, tipo: 'entrada' | 'ajuste', quantidade: number | null, valor: number | null, data: string, observacao = '') => check((await cloud!.rpc('estoque_mover', { p_id: id, p_item: item, p_tipo: tipo, p_quantidade: quantidade, p_valor: valor, p_data: data, p_observacao: observacao })).error);

function ItemForm({ cattle, item, reload, onClose, onOff, onRemove }: { cattle: boolean; item?: Item; reload: () => Promise<void>; onClose: () => void; onOff?: () => void; onRemove?: () => void }) {
  const { busy, error, act } = useAction(reload);
  const [[id, first]] = useState(() => [item?.id ?? crypto.randomUUID(), crypto.randomUUID()]);
  const [made, setMade] = useState(!!item);
  const [unit, setUnit] = useState(item?.unidade ?? 'L'), [cat, setCat] = useState(item?.categoria ?? CATEGORIES[0]);
  const [name, setName] = useState(item?.nome ?? ''), [seek, setSeek] = useState(item?.nome ?? ''), [sheet, setSheet] = useState<Found['ficha'] | null>(item?.ficha ?? null), [amountIn, setAmountIn] = useState('');
  const u = cat === FUEL ? 'L' : unit, chem = isChem({ categoria: cat, ficha: item?.ficha }) || !!sheet, official = !!sheet?.registro;
  return (
    <Modal title={item ? 'Editar produto' : 'Cadastrar produto'} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const row = { nome: v.nome.trim(), categoria: cat, minimo: amount(v.minimo, 'o mínimo'), ...(chem && { ficha: { ...sheet, ...(!official && { ingrediente: (v.ingrediente ?? '').trim() }), fecha: closed(v.fecha) } }) }, q = item ? null : amount(v.quantidade, 'a quantidade'), price = item ? null : amount(v.valor, 'o valor');
        if (q && price === null) throw new Error('Informe quanto custou cada unidade, para o custo do talhão sair certo.');
        const lot = q && chem ? batchOf(v, ['lote', 'validade']) : null;
        const t = cloud!.from('estoque_itens');
        check((made ? await t.update(row).eq('id', id) : await t.insert({ id, unidade: u, ...row })).error);
        setMade(true);
        if (q && lot) await enter(first, id, q, price, today(), lot, 'Estoque inicial');
        else if (q) await move(first, id, 'entrada', q, price, today(), 'Estoque inicial');
        onClose();
      }, `${v.nome.trim()} ${item ? 'atualizado' : 'cadastrado no estoque'}.`); }}>
        <Official label="Nome do produto" name="nome" value={name} onText={setName} quiet={!!item || official || cat === FUEL || cat === MEDICINE} onPick={(f) => { setName(f.nome); setCat(f.categoria); setSheet(f.ficha); }} />
        <div className="two"><label>Categoria<select value={cat} disabled={item?.categoria === FUEL} onChange={(e) => setCat(e.target.value)}>{CATEGORIES.filter((c) => (cattle || c !== MEDICINE || c === item?.categoria) && (!item || c === item.categoria || c !== FUEL)).map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Medido em<select value={u} disabled={made || cat === FUEL} onChange={(e) => setUnit(e.target.value)}>{UNITS.map((x) => <option key={x}>{x}</option>)}</select></label></div>
        {official ? <><dl className="os-facts">{([['Classe', sheet!.classe], ['Ingrediente', sheet!.ingrediente], ['Registro', sheet!.registro], ['Toxicidade', sheet!.toxicidade]] as const).map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><button type="button" className="os-link" onClick={() => { setSheet(null); setSeek(name); }}>Não é este produto</button></>
          : chem && <>{item && <Official label="Achar na lista do Ministério" value={seek} onText={setSeek} onPick={(f) => { setSheet(f.ficha); if (CHEM.includes(f.categoria)) setCat(f.categoria); }} />}<label>Ingrediente ativo (opcional)<input name="ingrediente" maxLength={200} defaultValue={sheet?.ingrediente} placeholder="Está no rótulo" /></label></>}
        {chem && <label>Depois de pulverizar, talhão fechado por (horas)<input name="fecha" inputMode="numeric" maxLength={4} defaultValue={item?.ficha?.fecha ?? CLOSED_HOURS} /><small className="solo-soft">Confira as horas na bula.</small></label>}
        {!item && <div className="two"><label>Já tem ({u})<input name="quantidade" inputMode="decimal" maxLength={12} value={amountIn} onChange={(e) => setAmountIn(e.target.value)} /></label><label>Valor de cada {u} (R$)<input name="valor" inputMode="decimal" maxLength={12} /></label></div>}
        {!item && chem && !!amountIn.trim() && <BatchFields first />}
        <label>Avisar quando ficar abaixo de ({u})<input name="minimo" inputMode="decimal" maxLength={12} defaultValue={typed(item?.minimo)} /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
      {item && <div className="row"><button onClick={onOff}>{item.ativo ? 'Desativar' : 'Ativar'}</button><button className="danger" onClick={onRemove}>Excluir</button></div>}
    </Modal>
  );
}

/** Horas com o talhão fechado. */
function closed(text: string): number { const h = amount(text ?? '', 'as horas'); if (h !== null && h > 2000) throw new Error('Confira as horas com o talhão fechado.'); return h ?? CLOSED_HOURS; }

function MoveForm({ kind, item, reload, onClose }: { kind: 'entrada' | 'ajuste'; item: Item; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  const [id] = useState(() => crypto.randomUUID());
  const entry = kind === 'entrada', chem = entry && isChem(item);
  return (
    <Modal title={entry ? `Entrada de ${item.nome}` : `Ajustar ${item.nome}`} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const q = amount(v.quantidade, 'a quantidade'), price = entry ? amount(v.valor, 'o valor') : null;
        if (q === null || (entry && (!q || price === null))) throw new Error('Preencha a quantidade e o valor.');
        if (badYear(v.data)) throw new Error(badYear(v.data));
        if (chem) await enter(id, item.id, q, price, v.data, batchOf(v, ['lote', 'validade', 'nota']));
        else await move(id, item.id, kind, q, price, v.data ?? today(), v.observacao.trim());
        onClose();
      }, entry ? `Entrada de ${item.nome} registrada: ${v.quantidade} ${item.unidade}.` : `Saldo de ${item.nome} ajustado.`); }}>
        <p>O estoque tem {num(item.saldo)} {item.unidade}.</p>
        {entry ? <>
          <div className="two"><label>Quantidade ({item.unidade})<input name="quantidade" inputMode="decimal" maxLength={12} required /></label><label>Valor de cada {item.unidade} (R$)<input name="valor" inputMode="decimal" maxLength={12} defaultValue={item.custo ? typed(+item.custo.toFixed(2)) : ''} required /></label></div>
          <label>Data da compra<input type="date" name="data" max={today()} defaultValue={today()} required /></label>
          {chem && <BatchFields />}
        </> : <label>Quanto tem de verdade, contado ({item.unidade})<input name="quantidade" inputMode="decimal" maxLength={12} required /></label>}
        {!entry && isChem(item) && <p>Comprou mais? Use Entrada, com a nota e o lote. Aqui o saldo só volta até o que foi comprado.</p>}
        {!entry && <p>Diminuir o saldo à mão fica sinalizado na auditoria, com o seu nome.</p>}
        {!chem && <label>{entry ? 'Nota ou fornecedor (opcional)' : 'Motivo'}<input name="observacao" maxLength={200} required={!entry} placeholder={entry ? '' : 'Contagem'} /></label>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Veneno, adubo ou outro produto que se perdeu. Sai do estoque e soma em Perdas. */
function WasteForm({ item, reload, onClose }: { item: Item; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload), [id] = useState(() => crypto.randomUUID()), [why, setWhy] = useState(''), [tried, setTried] = useState(false);
  return (
    <Modal title={`Descarte de ${item.nome}`} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setTried(true); const v = values(e), bad = reasonProblem(why, v.observacao); if (bad) return; act(async () => {
        const q = amount(v.quantidade, 'a quantidade');
        if (!q) throw new Error('Informe a quantidade.');
        if (badYear(v.data)) throw new Error(badYear(v.data));
        if (q > item.saldo) throw new Error(`Só tem ${num(item.saldo)} ${item.unidade}.`);
        check((await cloud!.rpc('estoque_descartar', { p_id: id, p_item: item.id, p_quantidade: q, p_data: v.data, p_motivo: why, p_observacao: v.observacao.trim() })).error);
        onClose();
      }, `Descarte de ${item.nome} registrado. Soma em Perdas.`); }}>
        <p>O estoque tem {num(item.saldo)} {item.unidade}.</p>
        <div className="two"><label>Quantidade ({item.unidade})<input name="quantidade" inputMode="decimal" maxLength={12} required /></label><label>Data<input type="date" name="data" max={today()} defaultValue={today()} required /></label></div>
        <Reason kind="estoque" value={why} onChange={setWhy} />
        <label>Observação{why === 'Outro' ? '' : ' (opcional)'}<input name="observacao" maxLength={200} required={why === 'Outro'} /></label>
        {tried && !why && <p className="warn" role="alert">Escolha o motivo do descarte.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Registrar descarte</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

const NAME = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste' };
function History({ item, orders, reload, onClose }: { item: Item; orders: Map<string, string>; reload: () => Promise<void>; onClose: () => void }) {
  const [list, setList] = useState<Move[] | null>(null);
  const [undoing, setUndoing] = useState<Move | null>(null);
  const [limit, setLimit] = useState(STEP);
  const load = async (n = limit) => { const { data, error } = await upTo<Move>(n, (x, y) => cloud!.from('estoque_movimentos').select('id,tipo,quantidade,valor,data,ordem,observacao,por_nome,motivo').eq('item', item.id).order('criado_em', { ascending: false }).order('id').range(x, y)); check(error); setList(data); setLimit(n); };
  const { busy, error, act } = useAction(async () => { await load(); await reload(); });
  useEffect(() => { act(async () => {}); }, []);
  return (
    <Modal wide title={`Histórico de ${item.nome}`} onClose={onClose}>
      {!list ? !error && <p>Carregando.</p> : !list.length ? <p>Nenhum movimento.</p> : <Grid inline newest name="Lançamentos" rows={list} id={(m) => m.id} day="data" by={['tipo', 'Entradas e saídas']} find="Buscar por OS, motivo, pessoa" file={`historico-${item.nome}`} empty="Nenhum movimento."
        cols={[{ key: 'data', name: 'Data', v: (m) => m.data, date: true }, { key: 'tipo', name: 'Lançamento', v: (m) => (m.motivo ? 'Descarte' : NAME[m.tipo]), pick: true }, { key: 'qtd', name: 'Quantidade', right: true, v: (m) => m.quantidade, text: (m) => `${m.quantidade > 0 ? '+' : ''}${num(m.quantidade)} ${item.unidade}` }, { key: 'os', name: 'OS', v: (m) => (m.ordem ? orders.get(m.ordem) ?? '' : '') }, { key: 'valor', name: `Preço por ${item.unidade}`, right: true, v: (m) => (m.tipo === 'entrada' ? m.valor : null), text: (m) => (m.tipo === 'entrada' ? money(m.valor) : '') }, { key: 'motivo', name: 'Motivo', v: (m) => m.motivo }, { key: 'obs', name: 'Observação', v: (m) => m.observacao }, { key: 'por', name: 'Lançado por', v: (m) => m.por_nome, pick: true }] as Col<Move>[]}
        acts={(m) => m.tipo === 'entrada' && <button className="danger" disabled={busy} onClick={() => setUndoing(m)}>Desfazer</button>} />}
      {list && <ShowMore shown={list.length} limit={limit} onMore={() => load(limit + STEP)} />}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
      {undoing && <Confirm title="Desfazer esta entrada?" text={`Saem ${num(undoing.quantidade)} ${item.unidade} do estoque. Isso fica sinalizado na auditoria, com o seu nome.`} ok="Desfazer entrada" onYes={() => act(async () => check((await cloud!.rpc('estoque_desfazer', { p_id: undoing.id })).error), 'Entrada desfeita. O saldo foi refeito.')} onClose={() => setUndoing(null)} />}
    </Modal>
  );
}
