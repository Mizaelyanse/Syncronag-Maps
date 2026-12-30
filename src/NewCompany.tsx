import { useRef, useState, type FormEvent } from 'react';
import { newPassword, ROLES_SUPPORT, RoleSelect, type Ticket, useAction, values } from './Access';
import { Icon } from './Icon';
import { docProblem, formatDoc, formatPhone, UFS } from './doc';
import { LIMIT, suggest } from './NewUser';
import type { Lead } from './Leads';
import { access, code } from './session';

type Company = { nome?: string; cnpj?: string; proprietario?: string; telefone?: string; email?: string; endereco?: string; cidade?: string; uf?: string };

/** Dados da empresa, iguais no cadastro e na pasta. */
export function CompanyFields({ company: c = {} }: { company?: Company }) {
  const [doc, setDoc] = useState(formatDoc(c.cnpj ?? ''));
  const [phone, setPhone] = useState(c.telefone ?? '');
  const box = useRef<HTMLInputElement>(null);
  return <>
    <label>Nome da empresa<input name="nome" defaultValue={c.nome} maxLength={80} required /></label>
    <label>CNPJ ou CPF<input ref={box} name="cnpj" value={doc} maxLength={18} autoComplete="off" onChange={(e) => { const v = formatDoc(e.target.value); setDoc(v); e.target.setCustomValidity(docProblem(v)); }} /></label>
    <label>Proprietário<input name="proprietario" defaultValue={c.proprietario} maxLength={80} /></label>
    <label>Celular ou telefone<input name="telefone" type="tel" value={phone} maxLength={30} onChange={(e) => setPhone(formatPhone(e.target.value))} /></label>
    <label>E-mail<input name="email" type="email" defaultValue={c.email} maxLength={120} /></label>
    <label>Endereço<input name="endereco" defaultValue={c.endereco} maxLength={160} /></label>
    <label>Cidade<input name="cidade" defaultValue={c.cidade} maxLength={80} /></label>
    <label>Estado<select name="uf" defaultValue={c.uf ?? ''}><option value="">Selecione</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select></label>
  </>;
}

type Person = { key: number; funcao: string; nome: string; login: string; senha: string };
let serial = 0;
const person = (funcao: string): Person => ({ key: ++serial, funcao, nome: '', login: '', senha: newPassword() });

/** Cadastro de cliente: a empresa e as pessoas dela, cada uma com a sua função. */
export function NewCompany({ lead, onDone, onCancel }: { /** Pedido da página de vendas: já vem com os dados. */ lead?: Lead | null; onDone: (empresa: string, ticket: Ticket) => void; onCancel: () => void }) {
  const [people, setPeople] = useState<Person[]>(() => [{ ...person('DIRETOR'), ...(lead && { nome: lead.nome, login: suggest(lead.nome, []) }) }, person('EDITOR')]);
  const [trial, setTrial] = useState(lead ? '15' : '');
  const { busy, error, act } = useAction(async () => {});
  const patch = (key: number, p: Partial<Person>) => setPeople((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { nome, cnpj, proprietario, telefone, email, endereco, cidade, uf } = values(e);
    act(async () => {
      const pessoas = people.map(({ funcao, nome, login, senha }) => ({ funcao, nome, login, senha }));
      const r = await access({ acao: 'criar_empresa', nome, cnpj, proprietario, telefone, email, endereco, cidade, uf, pessoas, teste: trial ? +trial : null, interessado: lead?.id });
      onDone(r.empresa, { empresa: nome.trim(), people: r.pessoas.map((p: any, i: number) => ({ ...p, senha: pessoas[i].senha })) });
    });
  }

  return (
    <form onSubmit={save} className="newcompany">
      <h3>Empresa</h3>
      <div className="sheet"><CompanyFields company={lead ? { nome: lead.fazenda, telefone: formatPhone(lead.telefone), proprietario: lead.nome, cidade: lead.cidade.replace(/[\s,/-]+[a-z]{2}$/i, ''), uf: UFS.find((u) => new RegExp(`[\\s,/-]${u}$`, 'i').test(lead.cidade)) } : undefined} />
        <label>Acesso<select value={trial} onChange={(e) => setTrial(e.target.value)}><option value="">Cliente, sem prazo</option>{[7, 15, 30].map((n) => <option key={n} value={n}>Teste de {n} dias</option>)}</select></label></div>
      <h3>Pessoas</h3>
      <p>A primeira é a pessoa responsável, da Diretoria ou da Coordenadoria: acompanha a fazenda e cuida das pessoas. Quem trabalha no sistema é o Escritório, com até 4 pessoas. Você pode tirar ou incluir pessoas agora, ou depois, na pasta da empresa.</p>
      {people.map((p, i) => (
        <div key={p.key} className="sheet person">
          <label>Função{i === 0 ? <RoleSelect short value={p.funcao} options={['DIRETOR', 'ADM']} onChange={(funcao) => patch(p.key, { funcao })} /> : <RoleSelect value={p.funcao} options={ROLES_SUPPORT.filter((f) => f !== 'VISITANTE')} full={Object.keys(LIMIT).filter((f) => people.filter((x) => x.funcao === f).length >= LIMIT[f])} onChange={(funcao) => patch(p.key, { funcao })} />}</label>
          <label>Nome<input value={p.nome} maxLength={80} required onChange={(e) => { const others = people.filter((x) => x.key !== p.key).map((x) => code(x.login, '.')), auto = !p.login || p.login === suggest(p.nome, others); patch(p.key, { nome: e.target.value, ...(auto ? { login: suggest(e.target.value, others) } : {}) }); }} /></label>
          <label>Usuário<input value={p.login} maxLength={40} autoCapitalize="none" autoComplete="off" required onChange={(e) => patch(p.key, { login: e.target.value })} />{!!p.login && people.some((x) => x.key < p.key && code(x.login, '.') === code(p.login, '.')) && <small className="warn">Já usado acima. Ponha o sobrenome ou um número.</small>}</label>
          <label>Senha inicial<input value={p.senha} minLength={8} maxLength={72} autoComplete="off" required onChange={(e) => patch(p.key, { senha: e.target.value })} /></label>
          {i > 0 && <button type="button" className="remove" aria-label={`Tirar ${p.nome || 'pessoa'}`} title="Tirar" onClick={() => setPeople((l) => l.filter((x) => x.key !== p.key))}><Icon name="close" /></button>}
        </div>
      ))}
      <button type="button" disabled={people.length >= 20} onClick={() => setPeople((l) => [...l, person('OPERADOR')])}>Incluir outra pessoa</button>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Liberando' : 'Liberar empresa'}</button><button type="button" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}
