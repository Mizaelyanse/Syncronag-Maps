import { Failed } from '../Failed';
import { useCallback, useEffect, useState } from 'react';
import { Confirm, Modal, useAction, values } from '../Access';
import { cloud } from '../cloud';
import { docProblem, formatDoc, formatPhone } from '../doc';
import { Grid, type Col } from '../pasta/Grid';
import { br } from '../solo/store';
import type { Depot } from './Exit';
import { reais, sizeOf, type TankKind } from './tanks';

export const FIRMS: Record<NonNullable<Depot['tipo']>, string> = { posto: 'Posto de combustível', laticinio: 'Laticínio', cooperativa: 'Cooperativa', armazem: 'Armazém', fornecedor: 'Fornecedor', oficina: 'Oficina', veterinario: 'Veterinário', outro: 'Outro' };
type Sheet = { armazem: string; documento: string; ie: string; contato: string; telefone: string; email: string; endereco: string; observacao: string };
const check = (e: { message: string } | null) => { if (e) { const m = e.message; throw new Error(m.includes('ARMAZEM_REPETIDO') ? `Este CNPJ ou CPF já é de ${m.match(/ARMAZEM_REPETIDO\|([^"|]*)/)?.[1]?.trim()}.` : m.includes('ARMAZEM_DOCUMENTO') ? 'CNPJ ou CPF inválido. Confira os números.' : m.includes('ARMAZEM_USADO') ? 'Esta empresa já tem entradas ou saídas. Ela só pode ser desativada: o histórico continua.' : m.includes('ARMAZEM_TIPO') ? 'Escolha o tipo da empresa.' : m.includes('armazens_nome') ? 'Já existe uma empresa com este nome.' : m.includes('ARMAZEM_LIMITE') ? 'Cabem até 200 empresas.' : m.includes('ARMAZEM_ACESSO') ? 'Só o Escritório cadastra empresas.' : 'Não consegui gravar. Verifique a internet e tente de novo.'); } };

export function DepotForm({ depot, sheet, kind, onSaved, onClose }: { depot?: Depot; sheet?: Sheet; /** O tipo mais provável, por onde veio. */ kind?: Depot['tipo']; onSaved: (d: { id: string; nome: string }) => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => {}), [id] = useState(() => depot?.id ?? crypto.randomUUID()), [doc, setDoc] = useState(formatDoc(sheet?.documento ?? '')), [phone, setPhone] = useState(formatPhone(sheet?.telefone ?? '')), [tried, setTried] = useState(false), bad = doc ? docProblem(doc) : 'Informe o CNPJ ou o CPF.', good = !bad;
  return (
    <Modal title={depot ? 'Editar empresa' : 'Cadastrar empresa'} onClose={busy ? undefined : onClose}>
      <form className="firm-form" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); setTried(true); if (bad) return; const v = values(e); act(async () => { check((await cloud!.rpc('empresa_salvar', { p_id: id, p: { ...v, documento: doc, telefone: phone } })).error); await onSaved({ id, nome: v.nome.trim() }); onClose(); }, `${v.nome.trim()} ${depot ? 'atualizada' : 'cadastrada'}.`); }}>
        <div className="two"><label>Nome *<input name="nome" minLength={2} maxLength={80} defaultValue={depot?.nome} autoComplete="off" placeholder="Laticínio Bom Leite" required autoFocus /></label>
          <label>Tipo *<select name="tipo" defaultValue={depot?.tipo ?? kind ?? ''} required><option value="" disabled>Escolha</option>{Object.entries(FIRMS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
        <div className="two"><label>CNPJ ou CPF *<input id="firm-doc" value={doc} maxLength={18} autoComplete="off" placeholder="00.000.000/0001-00" onChange={(e) => setDoc(formatDoc(e.target.value))} />{good && <small className="good">válido</small>}{(tried || doc.replace(/\W/g, '').length >= 14) && bad && <small className="bad">{bad}</small>}</label>
          <label>Inscrição estadual<input name="ie" maxLength={30} defaultValue={sheet?.ie} autoComplete="off" /></label></div>
        <div className="two"><label>Contato<input name="contato" maxLength={80} defaultValue={sheet?.contato} autoComplete="off" /></label><label>Telefone<input type="tel" value={phone} maxLength={16} autoComplete="off" placeholder="(19) 90000-0000" onChange={(e) => setPhone(formatPhone(e.target.value))} /></label></div>
        <div className="two"><label>Cidade<input name="cidade" maxLength={80} defaultValue={depot?.cidade} autoComplete="off" /></label><label>E-mail<input name="email" type="email" maxLength={120} defaultValue={sheet?.email} autoComplete="off" /></label></div>
        <label>Endereço<input name="endereco" maxLength={160} defaultValue={sheet?.endereco} autoComplete="off" /></label>
        <label>Observação<textarea name="observacao" rows={2} maxLength={400} defaultValue={sheet?.observacao} /></label>
        <p className="solo-soft">* obrigatório</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

type Line = { id: string; tipo: 'entrada' | 'saida'; quantidade: number; data: string; nota: string; observacao: string; toneis: { nome: string; tipo: TankKind } | null; tonel_custos: { valor: number | null } | null; tonel_vendas: { valor: number } | null };
const size = (n: number, k: TankKind) => sizeOf(n, k).replace(' litros', ' L');
/** Tudo o que passou por ela: o que foi comprado e o que foi vendido. */
function Firm({ depot: d, sheet: s, onEdit, onClose }: { depot: Depot; sheet?: Sheet; onEdit?: () => void; onClose: () => void }) {
  const [list, setList] = useState<Line[] | null>(null), { error, act } = useAction(async () => {});
  useEffect(() => { act(async () => { const all: Line[] = []; for (let i = 0; ; i += 1000) { const { data, error: e } = await cloud!.from('tonel_movimentos').select('id,tipo,quantidade,data,nota,observacao,toneis(nome,tipo),tonel_custos(valor),tonel_vendas(valor)').eq('armazem', d.id).order('data', { ascending: false }).order('id').range(i, i + 999); if (e) throw new Error('Não consegui carregar. Verifique a internet.'); all.push(...(data as unknown as Line[])); if (data.length < 1000) break; } setList(all); }); }, [d.id]);
  const month = new Date().toLocaleDateString('sv').slice(0, 7), money = (m: Line) => (m.tipo === 'entrada' ? m.tonel_custos?.valor ?? null : m.tonel_vendas?.valor ?? null);
  /** Uma linha por produto e sentido: "Leite vendido, 5.930 L". */
  const sums = (l: Line[]) => { const map = new Map<string, { k: TankKind; way: string; q: number; v: number }>(); for (const m of l) { if (!m.toneis) continue; const key = `${m.toneis.tipo}|${m.tipo}`, x = map.get(key) ?? { k: m.toneis.tipo, way: m.tipo === 'entrada' ? 'Comprado' : m.toneis.tipo === 'colheita' ? 'Entregue' : 'Vendido', q: 0, v: 0 }; map.set(key, { ...x, q: x.q + Number(m.quantidade), v: x.v + Number(money(m) ?? 0) }); } return [...map.values()]; };
  const name: Record<TankKind, string> = { leite: 'leite', combustivel: 'diesel', colheita: 'colheita', beneficiamento: 'ração' };
  const facts = ([['CNPJ ou CPF', s && formatDoc(s.documento)], ['Inscrição estadual', s?.ie], ['Contato', s?.contato], ['Telefone', s?.telefone && <a href={`tel:${s.telefone}`}>{formatPhone(s.telefone)}</a>], ['E-mail', s?.email], ['Endereço', [s?.endereco, d.cidade].filter(Boolean).join(', ')], ['Observação', s?.observacao]] as const).filter(([, v]) => v);
  return (
    <Modal title={d.nome} onClose={onClose}>
      <p>{[d.tipo && FIRMS[d.tipo], d.cidade].filter(Boolean).join(', ')}{!d.ativo && ', desativada'}</p>
      {!s && <p className="warn">Falta o CNPJ. Dá para usar assim, mas complete a ficha quando puder.</p>}
      <dl className="os-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {error && <p className="warn" role="alert">{error}</p>}
      {!list ? !error && <p className="solo-soft">Carregando.</p> : !list.length ? <p className="solo-soft">Nada passou por ela ainda.</p> : <>
        <dl className="os-facts firm-sum">{sums(list.filter((m) => m.data.startsWith(month))).map((x) => <div key={`m${x.k}${x.way}`}><dt>Este mês</dt><dd>{x.way}: {size(x.q, x.k)} de {name[x.k]}{x.v > 0 && `, ${reais(x.v)}`}</dd></div>)}{sums(list).map((x) => <div key={`t${x.k}${x.way}`}><dt>Desde o começo</dt><dd>{x.way}: {size(x.q, x.k)} de {name[x.k]}{x.v > 0 && `, ${reais(x.v)}`}</dd></div>)}</dl>
        <h3>Tudo o que passou por ela</h3>
        <ul className="os-list firm-moves">{list.map((m) => { const k = m.toneis?.tipo ?? 'colheita', v = money(m); return <li key={m.id}><div><b>{br(m.data)}, {m.tipo === 'entrada' ? 'comprado' : k === 'colheita' ? 'entregue' : 'vendido'}</b><span>{[m.toneis?.nome, m.nota && `nota ${m.nota}`, m.observacao].filter(Boolean).join(', ')}</span></div><span>{size(Number(m.quantidade), k)}{v != null && <><br />{reais(Number(v))}</>}</span></li>; })}</ul></>}
      <div className="row">{onEdit && <button className="primary" onClick={onEdit}>{s ? 'Editar' : 'Completar a ficha'}</button>}<button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}

/** Postos, fornecedores, armazéns, cooperativas e laticínios: de onde se compra e para onde se vende. Só o Escritório cadastra. */
export function Depots({ full }: { /** Sozinha na tela, em Cadastros. */ full?: boolean }) {
  const [list, setList] = useState<Depot[] | null>(null), [sheets, setSheets] = useState<Map<string, Sheet>>(new Map()), [form, setForm] = useState<{ depot?: Depot } | null>(null), [removing, setRemoving] = useState<Depot | null>(null), [open, setOpen] = useState<string | null>(null), one = list?.find((d) => d.id === open), [failed, setFailed] = useState(false);
  const load = useCallback(async () => { const [a, f] = await Promise.all([cloud!.from('armazens').select('id,nome,cidade,ativo,tipo,criado_em').order('nome'), cloud!.from('armazens_fichas').select('*')]); setFailed(!a.data); if (a.data) setList(a.data as Depot[]); if (f.data) setSheets(new Map((f.data as Sheet[]).map((x) => [x.armazem, x]))); }, []);
  useEffect(() => { load(); }, [load]);
  const { busy, error, act } = useAction(load);
  const sheet = (d: Depot) => sheets.get(d.id), cols: Col<Depot>[] = [{ key: 'nome', name: 'Empresa', v: (d) => d.nome }, { key: 'tipo', name: 'Tipo', v: (d) => (d.tipo ? FIRMS[d.tipo] : ''), pick: true }, { key: 'cidade', name: 'Cidade', v: (d) => d.cidade, pick: true }, { key: 'doc', name: 'CNPJ ou CPF', v: (d) => formatDoc(sheet(d)?.documento ?? ''), show: (d) => (sheet(d) ? formatDoc(sheet(d)!.documento) : <span className="st-acabando">Falta</span>) }, { key: 'contato', name: 'Contato', v: (d) => sheet(d)?.contato }, { key: 'fone', name: 'Telefone', v: (d) => formatPhone(sheet(d)?.telefone ?? '') }, { key: 'email', name: 'E-mail', v: (d) => sheet(d)?.email }, { key: 'estado', name: 'Situação', v: (d) => (d.ativo ? 'Ativa' : 'Desativada'), pick: true }, { key: 'desde', name: 'Cadastrada em', date: true, v: (d) => d.criado_em?.slice(0, 10) }];
  return <section className={full ? undefined : 'depots'}>
    {error && <p className="warn" role="alert">{error}</p>}
    {!list && failed ? <Failed text="Não consegui carregar as empresas. Verifique a internet." onRetry={load} /> : !list ? <p className="solo-soft">Carregando.</p> : <Grid inline={!full} name="Empresas" about="De quem você compra diesel e ração, e para quem vão o leite e a colheita" rows={list} id={(d) => d.id} cols={cols} find="Buscar empresa, CNPJ ou cidade" file="empresas" by={['tipo', 'Todos os tipos']} day="desde" empty="Nenhuma empresa cadastrada." actions={<button className={full ? 'primary' : undefined} onClick={() => setForm({})}>Cadastrar empresa</button>} off={(d) => !d.ativo}
      acts={(d) => <button disabled={busy} onClick={() => setForm({ depot: d })}>Editar</button>}
      more={(d, close) => <><button disabled={busy} onClick={() => setOpen(d.id)}>Tudo o que passou por ela</button><button disabled={busy} onClick={() => act(async () => check((await cloud!.from('armazens').update({ ativo: !d.ativo }).eq('id', d.id)).error), `${d.nome} ${d.ativo ? 'desativada' : 'ativada'}.`)}>{d.ativo ? 'Desativar' : 'Ativar'}</button><button className="danger" disabled={busy} onClick={() => { close(); setRemoving(d); }}>Excluir</button></>} />}
    {one && !form && <Firm key={one.id} depot={one} sheet={sheets.get(one.id)} onEdit={() => setForm({ depot: one })} onClose={() => setOpen(null)} />}
    {form && <DepotForm depot={form.depot} sheet={form.depot && sheets.get(form.depot.id)} onSaved={load} onClose={() => setForm(null)} />}
    {removing && <Confirm title={`Excluir ${removing.nome}?`} text="Só sai quem nunca teve entrada nem saída. As outras podem ser desativadas, e o histórico continua." ok="Excluir empresa" onYes={() => act(async () => check((await cloud!.from('armazens').delete().eq('id', removing.id)).error), `${removing.nome} excluída.`)} onClose={() => setRemoving(null)} />}
  </section>;
}
