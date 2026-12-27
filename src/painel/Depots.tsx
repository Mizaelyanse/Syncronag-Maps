import { useCallback, useEffect, useState } from 'react';
import { Confirm, Modal, useAction, values } from '../Access';
import { More } from '../More';
import { cloud } from '../cloud';
import type { Depot } from './Exit';

const check = (e: { message: string } | null) => { if (e) throw new Error(e.message.includes('armazens_nome') ? 'Já existe uma empresa com este nome.' : e.message.includes('ARMAZEM_LIMITE') ? 'Cabem até 200 empresas.' : 'Não consegui gravar. Verifique a internet e tente de novo.'); };
export function DepotForm({ depot, onSaved, onClose }: { depot?: Depot; onSaved: (d: { id: string; nome: string }) => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(async () => {}), [id] = useState(() => depot?.id ?? crypto.randomUUID());
  return (
    <Modal title={depot ? 'Editar empresa' : 'Cadastrar empresa'} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); const v = values(e), row = { nome: v.nome.trim(), cidade: v.cidade.trim() }; act(async () => { check((depot ? await cloud!.from('armazens').update(row).eq('id', id) : await cloud!.from('armazens').insert({ id, ...row })).error); await onSaved({ id, nome: row.nome }); onClose(); }); }}>
        <label>Nome<input name="nome" minLength={2} maxLength={80} defaultValue={depot?.nome} autoComplete="off" placeholder="Cooxupé" required /></label>
        <label>Cidade (opcional)<input name="cidade" maxLength={80} defaultValue={depot?.cidade} autoComplete="off" placeholder="Guaxupé" /></label>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Postos, fornecedores, armazéns, cooperativas e laticínios: de onde se compra e para onde se vende. Só o Escritório cadastra. */
export function Depots() {
  const [list, setList] = useState<Depot[] | null>(null), [form, setForm] = useState<{ depot?: Depot } | null>(null), [removing, setRemoving] = useState<Depot | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('armazens').select('id,nome,cidade,ativo').order('nome'); if (data) setList(data as Depot[]); }, []);
  useEffect(() => { load(); }, [load]);
  const { busy, error, act } = useAction(load);
  return <section className="depots">
    <div className="solo-title"><div><h3>Empresas</h3><p className="solo-soft">De quem você compra diesel e ração, e para quem vão o leite e a colheita</p></div><button onClick={() => setForm({})}>Cadastrar empresa</button></div>
    {error && <p className="warn" role="alert">{error}</p>}
    {!list ? <p className="solo-soft">Carregando.</p> : !list.length ? <p className="solo-soft">Nenhuma empresa cadastrada.</p> : <ul className="solo-list">{list.map((d) => <li key={d.id} className={d.ativo ? '' : 'os-off'}><div><b>{d.nome}{!d.ativo && ' (desativado)'}</b>{d.cidade && <span>{d.cidade}</span>}</div><div className="acts"><button disabled={busy} onClick={() => setForm({ depot: d })}>Editar</button><More of={d.nome} disabled={busy} items={[{ label: d.ativo ? 'Desativar' : 'Ativar', run: () => act(async () => check((await cloud!.from('armazens').update({ ativo: !d.ativo }).eq('id', d.id)).error)) }, { label: 'Excluir', danger: true, run: () => setRemoving(d) }]} /></div></li>)}</ul>}
    {form && <DepotForm depot={form.depot} onSaved={load} onClose={() => setForm(null)} />}
    {removing && <Confirm title={`Excluir ${removing.nome}?`} text="Ela sai da lista. As entradas e saídas já lançadas continuam com o nome." ok="Excluir" onYes={() => act(async () => check((await cloud!.from('armazens').delete().eq('id', removing.id)).error))} onClose={() => setRemoving(null)} />}
  </section>;
}
