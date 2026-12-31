import { tabStrip } from '../tabStrip';
import { Failed } from '../Failed';
import { useEffect, useState } from 'react';
import { Confirm, Modal, PersonSheet, PhoneField, useAction, values } from '../Access';
import { PhotoField } from '../PhotoField';
import { cloud } from '../cloud';
import { seesCosts, type User } from '../session';
import { Depots } from '../painel/Depots';
import { hasPlugin } from '../pluginCatalog';
import { useOperators, type Operator } from '../servico/store';
import { Grid, type Col } from '../pasta/Grid';
import { Page } from './Page';
import { check, MACHINES, money, parseNum, TOOLS, typed, useSetup, WIDE_MACHINES, type Machine, type Worker } from './store';

type Tab = 'workers' | 'maquina' | 'implemento' | 'armazens';
const TABS: Record<Tab, string> = { workers: 'Funcionários', maquina: 'Máquinas e veículos', implemento: 'Implementos', armazens: 'Empresas' };
const ADD: Record<Tab, string> = { workers: 'Cadastrar funcionário', maquina: 'Cadastrar máquina', implemento: 'Cadastrar implemento', armazens: '' };
const NONE: Record<Tab, string> = { workers: 'Nenhum funcionário cadastrado.', maquina: 'Nenhuma máquina cadastrada.', implemento: 'Nenhum implemento cadastrado.', armazens: '' };

/** Um número digitado, ou vazio. Recusa o que não for número. */
export function amount(text: string, what: string): number | null {
  const n = parseNum(text);
  if (n !== null && !(n >= 0)) throw new Error(`Confira ${what}: use só números.`);
  return n;
}

/** Quem trabalha, com o que, e de quem se compra. Os talhões já vêm do mapa. */
export function Registers({ user, back, onBack }: { user: User; back: string; onBack: () => void }) {
  const { setup, failed, load } = useSetup(user);
  const withOps = hasPlugin(user, 'servico'), operators = useOperators(withOps);
  /** Cada aba aparece com o plugin que a usa: a máquina serve à ordem e à saída do diesel. */
  const orders = hasPlugin(user, 'ordens'), tanks = hasPlugin(user, 'toneis'), tabs = (Object.keys(TABS) as Tab[]).filter((t) => (t === 'armazens' ? tanks : t === 'maquina' ? orders || tanks : orders));
  const [picked, setTab] = useState<Tab>(tabs[0]), tab = tabs.includes(picked) ? picked : tabs[0];
  const [form, setForm] = useState<{ worker?: Worker; machine?: Machine } | null>(null);
  const [removing, setRemoving] = useState<{ id: string; nome: string } | null>(null);
  const { busy, error, act } = useAction(load);
  const adm = seesCosts(user), table = tab === 'workers' ? 'ordens_funcionarios' : 'ordens_equipamentos';
  const wageOf = (w: Worker) => setup?.wages.find((x) => x.funcionario === w.id), state = (r: { ativo: boolean }) => (r.ativo ? 'Ativo' : 'Desativado'), since = (r: { criado_em?: string }) => r.criado_em?.slice(0, 10);
  const people: Col<Worker>[] = [{ key: 'nome', name: 'Nome', v: (w) => w.nome }, { key: 'cargo', name: 'Função', v: (w) => w.cargo, pick: true }, ...(adm ? [{ key: 'mes', name: 'Salário por mês', right: true, v: (w: Worker) => wageOf(w)?.mensal, text: (w: Worker) => { const x = wageOf(w); return x ? money(x.mensal) : w.tem_salario ? 'Informado' : 'Falta informar'; }, sum: (n: number) => (n ? money(n) : '') }, { key: 'hora', name: 'Por hora', right: true, v: (w: Worker) => { const x = wageOf(w); return x ? x.mensal / x.horas : null; }, text: (w: Worker) => { const x = wageOf(w); return x ? money(x.mensal / x.horas) : ''; } }, { key: 'horas', name: 'Horas por mês', right: true, v: (w: Worker) => wageOf(w)?.horas }] : []), { key: 'estado', name: 'Situação', v: state, pick: true }, { key: 'desde', name: 'Cadastrado em', date: true, v: since }];
  const gear: Col<Machine>[] = [{ key: 'nome', name: 'Nome ou modelo', v: (m) => m.nome }, { key: 'tipo', name: 'Tipo', v: (m) => m.tipo, pick: true }, { key: 'id', name: 'Placa, série ou frota', v: (m) => m.identificacao }, { key: 'horimetro', name: 'Horímetro', right: true, v: (m) => m.horimetro }, { key: 'consumo', name: 'Diesel por hora (L)', right: true, v: (m) => m.consumo }, { key: 'largura', name: 'Largura (m)', right: true, v: (m) => m.largura }, { key: 'estado', name: 'Situação', v: state, pick: true }, { key: 'desde', name: 'Cadastrado em', date: true, v: since }];
  const more = (r: { id: string; nome: string; ativo: boolean }, close: () => void) => <><button disabled={busy} onClick={() => act(async () => check((await cloud!.from(table).update({ ativo: !r.ativo }).eq('id', r.id)).error), `${r.nome} ${r.ativo ? 'desativado' : 'ativado'}.`)}>{r.ativo ? 'Desativar' : 'Ativar'}</button><button className="danger" disabled={busy} onClick={() => { close(); setRemoving(r); }}>Excluir</button></>;
  const add = <button className="primary" disabled={!setup} onClick={() => setForm({})}>{ADD[tab]}</button>, count = (n: number) => (n ? `${n} ${n === 1 ? 'cadastro' : 'cadastros'}` : undefined);
  return (
    <Page icon="list" title="Cadastros" back={back} onBack={onBack}>
      <div className="tabs" role="tablist" ref={tabStrip}>{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{TABS[t]}</button>)}</div>
      {tab === 'armazens' ? <Depots full /> : <>
      {failed && <Failed onRetry={load} />}
      {error && <p className="warn" role="alert">{error}</p>}
      {!setup ? !failed && <p className="solo-soft">Carregando.</p> : tab === 'workers' ? <Grid key={tab} name={TABS[tab]} about={count(setup.workers.length)} rows={setup.workers} id={(w) => w.id} cols={people} find="Buscar funcionário" file="funcionarios" by={['cargo', 'Todas as funções']} day="desde" empty={NONE[tab]} actions={add} off={(w) => !w.ativo} acts={(w) => <button disabled={busy} onClick={() => setForm({ worker: w })}>Editar</button>} more={more} note={(w) => (adm && !wageOf(w) && !w.tem_salario ? <p className="warn">Sem salário, o custo do talhão não é calculado.</p> : null)} />
        : <Grid key={tab} name={TABS[tab]} about={count(setup.machines.filter((m) => m.classe === tab).length)} rows={setup.machines.filter((m) => m.classe === tab)} id={(m) => m.id} cols={gear} find={tab === 'maquina' ? 'Buscar máquina, placa ou frota' : 'Buscar implemento'} file={tab === 'maquina' ? 'maquinas' : 'implementos'} by={['tipo', 'Todos os tipos']} day="desde" empty={NONE[tab]} actions={add} off={(m) => !m.ativo} acts={(m) => <button disabled={busy} onClick={() => setForm({ machine: m })}>Editar</button>} more={more} />}
      </>}
      {form && tab !== 'armazens' && (tab === 'workers' ? <WorkerForm me={user} operators={withOps ? operators : undefined} worker={form.worker} wage={setup?.wages.find((x) => x.funcionario === form.worker?.id)} adm={adm} reload={load} onClose={() => setForm(null)} /> : <MachineForm classe={tab} machine={form.machine} reload={load} onClose={() => setForm(null)} />)}
      {removing && <Confirm title={`Excluir ${removing.nome}?`} text="Só dá para excluir o que nunca foi usado em uma ordem de serviço. O que já foi usado pode ser desativado." ok="Excluir" onYes={() => act(async () => check((await cloud!.from(table).delete().eq('id', removing.id)).error), `${removing.nome} excluído.`)} onClose={() => setRemoving(null)} />}
    </Page>
  );
}

/** Com o Acompanhamento ativo, funcionário é sempre um operador que já tem acesso: é para ele que a ordem vai. */
function WorkerForm({ me, worker, wage, adm, operators, reload, onClose }: { me: User; worker?: Worker; /** Sem o plugin, não vem, e o nome é livre. */ operators?: Operator[] | null; wage?: { mensal: number; horas: number }; adm: boolean; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  const [id] = useState(() => worker?.id ?? crypto.randomUUID());
  const [made, setMade] = useState(!!worker), [login, setLogin] = useState(worker?.usuario ?? operators?.find((o) => o.nome === worker?.nome)?.id ?? ''), [sheet, setSheet] = useState(false), [phone, setPhone] = useState<string | null>(null);
  useEffect(() => { if (!login && worker && operators) setLogin(worker.usuario ?? operators.find((o) => o.nome === worker.nome)?.id ?? ''); }, [!!operators]);
  /** Quem tem acesso: a foto e o telefone são os mesmos de Usuários da empresa. */
  const who = operators?.find((o) => o.id === login), manages = me.papel === 'ADM' || me.papel === 'EDITOR';
  useEffect(() => { setPhone(null); if (!login || !manages) return; let live = true; cloud!.from('perfis').select('telefone').eq('id', login).maybeSingle().then(({ data }) => { if (live) setPhone((data as { telefone: string | null } | null)?.telefone ?? ''); }); return () => { live = false; }; }, [login, sheet]);
  return (
    <Modal title={worker ? 'Editar funcionário' : 'Cadastrar funcionário'} onClose={busy ? undefined : onClose}>
      <form className="worker-form" onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const who = operators?.find((o) => o.id === v.usuario);
        if (operators !== undefined && !who) throw new Error('Escolha o operador.');
        const row = { nome: who?.nome ?? v.nome.trim(), cargo: v.cargo.trim(), ...(who && { usuario: who.id }) }, mensal = amount(v.mensal, 'o salário'), horas = amount(v.horas, 'as horas');
        if (mensal !== null && !((horas ?? 0) >= 1 && horas! <= 744)) throw new Error('Informe quantas horas ele trabalha por mês.');
        const t = cloud!.from('ordens_funcionarios');
        check((made ? await t.update(row).eq('id', id) : await t.insert({ id, ...row })).error);
        setMade(true);
        if (mensal !== null) { if (mensal !== wage?.mensal || horas !== wage.horas) check((await cloud!.rpc('salario_informar', { p_funcionario: id, p_mensal: mensal, p_horas: horas })).error); }
        else if (wage) check((await cloud!.from('ordens_salarios').delete().eq('funcionario', id)).error);
        onClose();
      }, `${worker ? 'Cadastro atualizado' : 'Funcionário cadastrado'}: ${operators?.find((o) => o.id === v.usuario)?.nome ?? v.nome?.trim() ?? ''}.`); }}>
        {operators === undefined ? <label>Nome completo<input name="nome" minLength={3} maxLength={80} defaultValue={worker?.nome} autoComplete="off" required /></label>
          : <label>Operador<select key={operators?.length} name="usuario" value={login} onChange={(e) => setLogin(e.target.value)} required><option value="" disabled>{!operators ? 'Carregando' : operators.length ? 'Escolha o operador' : 'Nenhum operador cadastrado'}</option>{operators?.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>}
        {operators !== undefined && <p>Só aparece quem já tem acesso de operador. Falta alguém? Cadastre em Usuários da empresa.</p>}
        {who && manages && <PhotoField key={who.id} id={who.id} name={who.nome} company={me.empresaNome} />}
        {who && phone !== null && <PhoneField key={`${who.id}|${phone}`} id={who.id} value={phone} />}
        {who && manages && <button type="button" className="os-link" onClick={() => setSheet(true)}>Setor, senha e celular de {who.nome.split(' ')[0]}</button>}
        <label>Função<input name="cargo" maxLength={60} defaultValue={worker?.cargo} placeholder="Tratorista" /></label>
        <div className="two"><label>Salário por mês (R$)<input name="mensal" inputMode="decimal" maxLength={14} defaultValue={typed(wage?.mensal)} placeholder={!adm && worker?.tem_salario ? 'Já informado' : ''} /></label><label>Horas por mês<input name="horas" inputMode="decimal" maxLength={6} defaultValue={typed(wage?.horas ?? 220)} /></label></div>
        <p>{!adm && worker?.tem_salario ? 'O salário já foi informado. Preencha só para trocar.' : 'Com os encargos, o custo do talhão fica mais certo.'} Só o Escritório, a Diretoria e a Coordenadoria veem o valor.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
      {sheet && who && <PersonSheet me={me} id={who.id} onClose={() => setSheet(false)} />}
    </Modal>
  );
}

function MachineForm({ classe, machine, reload, onClose }: { classe: 'maquina' | 'implemento'; machine?: Machine; reload: () => Promise<void>; onClose: () => void }) {
  const { busy, error, act } = useAction(reload);
  const engine = classe === 'maquina', kinds = engine ? MACHINES : TOOLS;
  const [tipo, setTipo] = useState(machine?.tipo ?? kinds[0]);
  const meter = engine && tipo !== 'Drone', wide = !engine || WIDE_MACHINES.includes(tipo);
  return (
    <Modal title={`${machine ? 'Editar' : 'Cadastrar'} ${engine ? 'máquina' : 'implemento'}`} onClose={busy ? undefined : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); const v = values(e); act(async () => {
        const row = { tipo, nome: v.nome.trim(), identificacao: v.identificacao.trim(), consumo: meter ? amount(v.consumo, 'o consumo') : null, horimetro: meter ? amount(v.horimetro, 'o horímetro') : null, largura: wide ? amount(v.largura, 'a largura') : null };
        if (row.largura !== null && !(row.largura >= 0.5 && row.largura <= 60)) throw new Error('A largura vai de 0,5 a 60 metros.');
        check((machine ? await cloud!.from('ordens_equipamentos').update(row).eq('id', machine.id) : await cloud!.from('ordens_equipamentos').insert({ classe, ...row })).error);
        onClose();
      }, `${v.nome.trim()} ${machine ? 'atualizado' : 'cadastrado'}.`); }}>
        <label>Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>Nome ou modelo<input name="nome" maxLength={80} defaultValue={machine?.nome} placeholder={engine ? 'John Deere 6125J' : 'Grade aradora 16 discos'} required /></label>
        <label>Placa, série ou número da frota<input name="identificacao" maxLength={60} defaultValue={machine?.identificacao} /></label>
        {wide && <label>Largura de trabalho (m)<input name="largura" inputMode="decimal" maxLength={5} defaultValue={typed(machine?.largura)} placeholder="Quanto cobre em uma passada" /></label>}
        {meter && <div className="two"><label>Horímetro atual<input name="horimetro" inputMode="decimal" maxLength={10} defaultValue={typed(machine?.horimetro)} /></label><label>Diesel por hora (L)<input name="consumo" inputMode="decimal" maxLength={8} defaultValue={typed(machine?.consumo)} /></label></div>}
        {meter && <p>Com o consumo por hora, o sistema já sugere o diesel de cada ordem.{machine && ' Diminuir o consumo ou voltar o horímetro fica sinalizado na auditoria.'}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
