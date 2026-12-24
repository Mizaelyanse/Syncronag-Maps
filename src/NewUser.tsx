import { useState, type FormEvent } from 'react';
import { Modal, newPassword, RoleSelect, useAction, type Ticket } from './Access';
import { access, code } from './session';

/** Quantas pessoas de cada função a empresa pode ter. A regra que vale é a do banco, em 014_limites.sql. */
export const LIMIT: Record<string, number> = { ADM: 2, EDITOR: 2 };

/** "Marcos Lima" vira "marcos", ou "marcos.lima" se já houver um. */
const suggest = (name: string, taken: string[]) => {
  const parts = code(name).split('-').filter(Boolean);
  const list = [parts[0], [parts[0], parts.at(-1)].join('.'), ...[2, 3, 4, 5].map((n) => `${parts[0]}${n}`)];
  return parts.length ? (list.find((l) => !taken.includes(l)) ?? '').slice(0, 40) : '';
};

/** Janela própria para criar um usuário: nome, função, usuário e senha, nesta ordem. */
export function NewUser({ company, roles, first, taken, onDone, onClose }: { company: { codigo: string; nome: string }; /** Vazio no suporte, que só tem uma função. */ roles: { id: string; full: boolean }[]; first: string; taken: string[]; onDone: (t: Ticket) => Promise<void>; onClose: () => void }) {
  const [nome, setNome] = useState('');
  const [login, setLogin] = useState('');
  const [typed, setTyped] = useState(false);
  const [senha, setSenha] = useState(newPassword);
  const [funcao, setFuncao] = useState(first);
  const { busy, error, act } = useAction(async () => {});
  function send(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      const r = await access({ acao: 'criar_usuario', empresa: company.codigo, nome, login, senha, funcao });
      await onDone({ empresa: company.nome, people: [{ nome: r.nome, funcao: r.funcao, login: r.login, senha }] });
    });
  }
  return (
    <Modal title="Criar usuário" onClose={busy ? undefined : onClose}>
      <form onSubmit={send} className="newuser">
        <label>Nome da pessoa<input value={nome} maxLength={80} autoComplete="off" required autoFocus onChange={(e) => { setNome(e.target.value); if (!typed) setLogin(suggest(e.target.value, taken)); }} /></label>
        {roles.length > 0 && <label>O que ela pode fazer<RoleSelect value={funcao} options={roles.map((r) => r.id)} full={roles.filter((r) => r.full).map((r) => r.id)} onChange={setFuncao} /></label>}
        <label>Usuário, para entrar<input value={login} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" required onChange={(e) => { setTyped(!!e.target.value); setLogin(e.target.value); }} /></label>
        <label>Senha provisória<span className="with-button"><input value={senha} minLength={8} maxLength={72} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" required onChange={(e) => setSenha(e.target.value)} /><button type="button" onClick={() => setSenha(newPassword())}>Gerar outra</button></span></label>
        <p>Ela cria a própria senha ao entrar pela primeira vez.</p>
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Criando' : 'Criar usuário'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
