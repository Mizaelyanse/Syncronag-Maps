import { useEffect, useState } from 'react';
import { Modal, useAction, values } from '../Access';
import { cloud, upTo } from '../cloud';
import { plain } from '../find';
import { Grid, type Col } from '../pasta/Grid';
import { ShowMore, STEP } from '../ShowMore';
import { num } from '../solo/store';
import { BATCH_COLUMNS, categoryOf, monthEnd, monthText, type Batch, type Sheet } from './batch';
import { badYear, check, today, type Item } from './store';

type Official = { registro: string; marca: string; ingrediente: string; classe: string; toxicidade: string };
/** Um registro pode ter várias marcas: vale a que a pessoa escreveu. */
const brandOf = (marca: string, text: string) => { const all = marca.split(';').map((m) => m.trim()).filter(Boolean), t = plain(text); return (all.find((m) => plain(m).startsWith(t)) ?? all.find((m) => t.split(/\s+/).every((w) => plain(m).includes(w))) ?? all[0] ?? marca).slice(0, 80); };
const classOf = (c: string) => c.split('/').map((x) => x.trim().toLowerCase()).filter(Boolean).join(' e ').replace(/^./, (x) => x.toUpperCase());
export type Found = { nome: string; categoria: string; ficha: Omit<Sheet, 'fecha'> };

/** Escrever o nome e escolher na lista do Ministério da Agricultura. O que não está lá também vale. */
export function Official({ label, value, onText, onPick, name, quiet = false }: { label: string; value: string; onText: (v: string) => void; onPick: (f: Found) => void; name?: string; /** Já escolheu, ou não é defensivo: só um campo de texto. */ quiet?: boolean }) {
  const [list, setList] = useState<Official[]>([]), [own, setOwn] = useState(false), [touched, setTouched] = useState(false), t = value.trim(), on = !quiet && !own && touched && t.length >= 3;
  useEffect(() => {
    if (!on) { setList([]); return; }
    let live = true;
    // sem internet ou sem achar, a pessoa continua escrevendo
    const wait = setTimeout(() => cloud!.rpc('defensivo_buscar', { p_texto: t }).then(({ data }) => { if (live) setList(Array.isArray(data) ? (data as Official[]) : []); }), 250);
    return () => { live = false; clearTimeout(wait); };
  }, [on, t]);
  const take = (d: Official) => { setTouched(false); setList([]); onPick({ nome: brandOf(d.marca, t), categoria: categoryOf(d.classe), ficha: { registro: d.registro, ingrediente: d.ingrediente, classe: classOf(d.classe), toxicidade: d.toxicidade } }); };
  return (
    <div className="pick-box official">
      <label htmlFor="os-official">{label}</label>
      <div className="pick-in"><input id="os-official" name={name} value={value} minLength={2} maxLength={80} autoComplete="off" required={!!name} onChange={(e) => { setOwn(false); setTouched(true); onText(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Escape' && list.length) { e.stopPropagation(); e.preventDefault(); setOwn(true); } }} /></div>
      {on && list.length > 0 && <ul aria-label="Lista do Ministério da Agricultura">{list.map((d) => <li key={d.registro}><button type="button" onClick={() => take(d)}><b>{brandOf(d.marca, t)}</b><span>{classOf(d.classe)}, {d.ingrediente}. Registro {d.registro}</span></button></li>)}<li><button type="button" className="own" onClick={() => setOwn(true)}><b>Não achei, quero escrever</b><span>Fica salvo só nesta fazenda</span></button></li></ul>}
    </div>
  );
}

/** Mês e ano, como vem na embalagem. A barra entra sozinha. */
function MonthField({ value }: { value?: string | null }) {
  const [v, setV] = useState(monthText(value));
  return <input name="validade" inputMode="numeric" placeholder="10/2028" maxLength={7} value={v} onChange={(e) => { const d = e.target.value.replace(/[^\d/]/g, ''); setV(/^\d{3,}$/.test(d) ? `${d.slice(0, 2)}/${d.slice(2)}` : d); }} />;
}
/** O que o formulário do lote diz. Com `must`, o que é obrigatório para salvar. */
export function batchOf(v: Record<string, string>, must: ('lote' | 'validade' | 'nota')[]) {
  const t = (k: string) => (v[k] ?? '').trim(), validade = monthEnd(t('validade'));
  if (must.includes('lote') && !t('lote')) throw new Error('Informe o lote. Ele está na embalagem, perto da validade.');
  if (t('validade') && !validade) throw new Error('Confira a validade: mês e ano, como 10/2028.');
  if (must.includes('validade') && !validade) throw new Error('Informe a validade: mês e ano, como 10/2028.');
  if (must.includes('nota') && !t('nota')) throw new Error('Informe o número da nota fiscal.');
  if (t('receita_em') && badYear(t('receita_em'))) throw new Error(badYear(t('receita_em')));
  return { lote: t('lote'), validade: validade || null, nota: t('nota'), fornecedor: t('fornecedor'), receita: t('receita'), agronomo: t('agronomo'), receita_em: t('receita_em') || null };
}
/** Lote, nota e receita de uma compra. */
export function BatchFields({ batch: b, first = false }: { batch?: Batch; /** Cadastro do que já estava guardado: nem sempre tem a nota. */ first?: boolean }) {
  return <>
    <div className="two"><label>Lote<input name="lote" maxLength={40} defaultValue={b?.lote} autoComplete="off" /></label><label>Validade (mês e ano)<MonthField value={b?.validade} /></label></div>
    <div className="two"><label>Nota fiscal{first && ' (se tiver)'}<input name="nota" maxLength={40} defaultValue={b?.nota} autoComplete="off" /></label><label>Fornecedor<input name="fornecedor" maxLength={80} defaultValue={b?.fornecedor} /></label></div>
    <fieldset className="os-rx"><legend>Receita agronômica</legend>
      <p className="solo-soft">Vem com a compra. Se não estiver com ela agora, preencha depois em Lotes e notas.</p>
      <div className="two"><label>Número<input name="receita" maxLength={40} defaultValue={b?.receita} autoComplete="off" /></label><label>Data<input type="date" name="receita_em" max={today()} defaultValue={b?.receita_em ?? ''} /></label></div>
      <label>Agrônomo que assinou<input name="agronomo" maxLength={80} defaultValue={b?.agronomo} /></label></fieldset>
  </>;
}

/** As compras de um produto, com o que ainda tem de cada uma. */
export function Batches({ item, reload, onClose }: { item: Item; reload: () => Promise<void>; onClose: () => void }) {
  const [list, setList] = useState<Batch[] | null>(null), [limit, setLimit] = useState(STEP), [edit, setEdit] = useState<Batch | null>(null);
  const load = async (n = limit) => { const { data, error } = await upTo<Batch>(n, (x, y) => cloud!.from('estoque_lotes').select(BATCH_COLUMNS).eq('item', item.id).order('criado_em', { ascending: false }).order('id').range(x, y)); check(error); setList(data); setLimit(n); };
  const { error, act } = useAction(async () => { await load(); });
  useEffect(() => { act(async () => {}); }, []);
  const loose = list && list.length < limit ? item.saldo - list.reduce((s, b) => s + b.saldo, 0) : 0, lacks = (b: Batch) => [!b.lote && 'lote', !b.validade && 'validade', !b.nota && 'nota', !b.receita && 'receita'].filter(Boolean).join(', ');
  const cols: Col<Batch>[] = [{ key: 'lote', name: 'Lote', v: (b) => b.lote }, { key: 'validade', name: 'Validade', v: (b) => b.validade, text: (b) => monthText(b.validade) }, { key: 'saldo', name: 'Ainda tem', right: true, v: (b) => b.saldo, text: (b) => `${num(b.saldo, 3)} de ${num(b.quantidade, 3)} ${item.unidade}` }, { key: 'nota', name: 'Nota', v: (b) => b.nota }, { key: 'fornecedor', name: 'Fornecedor', v: (b) => b.fornecedor }, { key: 'receita', name: 'Receita', v: (b) => b.receita }, { key: 'agronomo', name: 'Agrônomo', v: (b) => b.agronomo }, { key: 'falta', name: 'Falta preencher', v: lacks }];
  return (
    <Modal wide title={`Lotes de ${item.nome}`} onClose={onClose}>
      {loose > 1e-6 && <p className="warn">{num(loose, 3)} {item.unidade} estão sem lote e sem nota, de antes desta ficha. Saem primeiro nas próximas ordens.</p>}
      <div className="batches" />{!list ? !error && <p>Carregando.</p> : !list.length ? <p>Nenhum lote ainda. Ele é criado quando você registra uma entrada.</p> : <Grid inline name="Compras" rows={list} id={(b) => b.id} find="Buscar lote, nota ou receita" file={`lotes-${item.nome}`} empty="Nenhum lote." cols={cols} acts={(b) => <button onClick={() => setEdit(b)}>{lacks(b) ? 'Completar' : 'Corrigir'}</button>} />}
      {list && <ShowMore shown={list.length} limit={limit} onMore={() => load(limit + STEP)} />}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button onClick={onClose}>Fechar</button></div>
      {edit && <BatchForm batch={edit} item={item} reload={async () => { await load(); await reload(); }} onClose={() => setEdit(null)} />}
    </Modal>
  );
}
function BatchForm({ batch: b, item, reload, onClose }: { batch: Batch; item: Item; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  return (
    <Modal title={`Lote ${b.lote || 'sem número'} de ${item.nome}`} onClose={busy ? undefined : onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => { check((await cloud!.rpc('estoque_lote_editar', { p_id: b.id, p_lote: batchOf(v, []) })).error); onClose(); }, 'Lote atualizado.'); }}>
        <p>Entraram {num(b.quantidade, 3)} {item.unidade}. A quantidade não muda por aqui. Cada correção fica na auditoria, com o seu nome.</p>
        <BatchFields batch={b} />
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
