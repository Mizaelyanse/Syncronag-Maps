import { useState } from 'react';
import { Confirm, Modal, useAction, values } from '../Access';
import { cloud } from '../cloud';
import type { User } from '../session';
import { num } from '../solo/store';
import { Page } from './Page';
import { check, MACHINES, money, parseNum, TOOLS, typed, useSetup, type Machine, type Worker } from './store';

type Tab = 'workers' | 'maquina' | 'implemento';
const TABS: Record<Tab, string> = { workers: 'Funcionários', maquina: 'Máquinas e veículos', implemento: 'Implementos' };
const ADD: Record<Tab, string> = { workers: 'Cadastrar funcionário', maquina: 'Cadastrar máquina', implemento: 'Cadastrar implemento' };
const NONE: Record<Tab, string> = { workers: 'Nenhum funcionário cadastrado.', maquina: 'Nenhuma máquina cadastrada.', implemento: 'Nenhum implemento cadastrado.' };

/** Um número digitado, ou vazio. Recusa o que não for número. */
export function amount(text: string, what: string): number | null {
  const n = parseNum(text);
  if (n !== null && !(n >= 0)) throw new Error(`Confira ${what}: use só números.`);
  return n;
}

/** Cadastramento: quem trabalha e com o que. Os talhões já vêm do mapa. */
export function Registers({ user, back, onBack }: { user: User; back: string; onBack: () => void }) {
  const { setup, failed, load } = useSetup(user);
  const [tab, setTab] = useState<Tab>('workers');
  const [form, setForm] = useState<{ worker?: Worker; machine?: Machine } | null>(null);
  const [removing, setRemoving] = useState<{ id: string; nome: string } | null>(null);
  const { busy, error, act } = useAction(load);
  const adm = user.papel === 'ADM', table = tab === 'workers' ? 'ordens_funcionarios' : 'ordens_equipamentos';
  const rows = !setup ? [] : tab === 'workers' ? setup.workers.map((w) => { const s = setup.wages.find((x) => x.funcionario === w.id); return { ...w, text: [w.cargo, adm && (s ? `${money(s.mensal)} por mês, ${money(s.mensal / s.horas)} por hora` : 'sem salário: o custo não será calculado')], edit: () => setForm({ worker: w }) }; })
    : setup.machines.filter((m) => m.classe === tab).map((m) => ({ ...m, text: [m.tipo, m.identificacao, m.horimetro !== null && `horímetro ${num(m.horimetro, 1)}`, m.consumo !== null && `${num(m.consumo)} L por hora`], edit: () => setForm({ machine: m }) }));
  return (
    <Page icon="list" title="Cadastramento" back={back} onBack={onBack}>
      <div className="tabs" role="tablist">{(Object.keys(TABS) as Tab[]).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TABS[t]}</button>)}</div>
      <div className="solo-title"><p className="solo-soft">{tab === 'workers' ? (adm ? 'O salário só aparece para o administrador.' : 'O salário é preenchido pelo administrador.') : tab === 'maquina' ? 'O horímetro acompanha sozinho a última ordem lançada.' : 'Grade, plantadeira, roçadeira e o que mais a máquina puxa.'}</p><button className="primary" disabled={!setup} onClick={() => setForm({})}>{ADD[tab]}</button></div>
      {failed && <p className="warn">Não consegui carregar. Verifique a internet.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      {!setup ? !failed && <p className="solo-soft">Carregando.</p> : !rows.length ? <p className="solo-soft">{NONE[tab]}</p> : (
        <ul className="solo-list">{rows.map((r) => <li key={r.id} className={r.ativo ? '' : 'os-off'}><div><b>{r.nome}{!r.ativo && ' (desativado)'}</b><span>{r.text.filter(Boolean).join(', ')}</span></div>
          <div className="acts"><button disabled={busy} onClick={r.edit}>Editar</button><button disabled={busy} onClick={() => act(async () => check((await cloud!.from(table).update({ ativo: !r.ativo }).eq('id', r.id)).error))}>{r.ativo ? 'Desativar' : 'Ativar'}</button><button className="danger" disabled={busy} onClick={() => setRemoving(r)}>Excluir</button></div></li>)}</ul>)}
      {form && (tab === 'workers' ? <WorkerForm worker={form.worker} wage={setup?.wages.find((x) => x.funcionario === form.worker?.id)} adm={adm} reload={load} onClose={() => setForm(null)} /> : <MachineForm classe={tab} machine={form.machine} reload={load} onClose={() => setForm(null)} />)}
      {removing && <Confirm title={`Excluir ${removing.nome}?`} text="Só dá para excluir o que nunca foi usado em uma ordem de serviço. O que já foi usado pode ser desativado." ok="Excluir" onYes={() => act(async () => check((await cloud!.from(table).delete().eq('id', removing.id)).error))} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

function WorkerForm({ worker, wage, adm, reload, onClose }: { worker?: Worker; wage?: { mensal: number; horas: number }; adm: boolean; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  const [id] = useState(() => worker?.id ?? crypto.randomUUID());
  const [made, setMade] = useState(!!worker);
  return (
    <Modal title={worker ? 'Editar funcionário' : 'Cadastrar funcionário'} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const row = { nome: v.nome.trim(), cargo: v.cargo.trim() }, mensal = adm ? amount(v.mensal, 'o salário') : null, horas = adm ? amount(v.horas, 'as horas') : null;
        if (adm && mensal !== null && !((horas ?? 0) >= 1 && horas! <= 744)) throw new Error('Informe quantas horas ele trabalha por mês.');
        const t = cloud!.from('ordens_funcionarios');
        check((made ? await t.update(row).eq('id', id) : await t.insert({ id, ...row })).error);
        setMade(true);
        if (mensal !== null) check((await cloud!.from('ordens_salarios').upsert({ funcionario: id, mensal, horas }, { onConflict: 'funcionario' })).error);
        else if (wage) check((await cloud!.from('ordens_salarios').delete().eq('funcionario', id)).error);
        onClose();
      }); }}>
        <label>Nome completo<input name="nome" minLength={3} maxLength={80} defaultValue={worker?.nome} autoComplete="off" required /></label>
        <label>Função<input name="cargo" maxLength={60} defaultValue={worker?.cargo} placeholder="Tratorista" /></label>
        {adm && <div className="two"><label>Custo por mês (R$)<input name="mensal" inputMode="decimal" maxLength={14} defaultValue={typed(wage?.mensal)} /></label><label>Horas por mês<input name="horas" inputMode="decimal" maxLength={6} defaultValue={typed(wage?.horas ?? 220)} /></label></div>}
        {adm && <p>Use o salário com os encargos para o custo ficar mais certo. Só o administrador vê.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

function MachineForm({ classe, machine, reload, onClose }: { classe: 'maquina' | 'implemento'; machine?: Machine; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  const engine = classe === 'maquina', kinds = engine ? MACHINES : TOOLS;
  const [tipo, setTipo] = useState(machine?.tipo ?? kinds[0]);
  const meter = engine && tipo !== 'Drone';
  return (
    <Modal title={`${machine ? 'Editar' : 'Cadastrar'} ${engine ? 'máquina' : 'implemento'}`} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const row = { tipo, nome: v.nome.trim(), identificacao: v.identificacao.trim(), consumo: meter ? amount(v.consumo, 'o consumo') : null, horimetro: meter ? amount(v.horimetro, 'o horímetro') : null };
        check((machine ? await cloud!.from('ordens_equipamentos').update(row).eq('id', machine.id) : await cloud!.from('ordens_equipamentos').insert({ classe, ...row })).error);
        onClose();
      }); }}>
        <label>Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Nome ou modelo<input name="nome" maxLength={80} defaultValue={machine?.nome} placeholder={engine ? 'John Deere 6125J' : 'Grade aradora 16 discos'} required /></label>
        <label>Placa, série ou número da frota<input name="identificacao" maxLength={60} defaultValue={machine?.identificacao} /></label>
        {meter && <div className="two"><label>Horímetro atual<input name="horimetro" inputMode="decimal" maxLength={10} defaultValue={typed(machine?.horimetro)} /></label><label>Diesel por hora (L)<input name="consumo" inputMode="decimal" maxLength={8} defaultValue={typed(machine?.consumo)} /></label></div>}
        {meter && <p>Com o consumo por hora, o sistema já sugere o diesel gasto em cada ordem.</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
