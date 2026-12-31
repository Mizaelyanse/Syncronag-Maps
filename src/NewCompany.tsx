import { SetorPick } from './suporte/Client';
import { custom, limitsOf, suggest as suggestLimits, type Item, type Limits } from './limits';
import { LimitFields } from './suporte/Limits';
import { fitSize, rpc, sizesOf, type Setor, type Size } from './suporte/store';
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
  const [phone, setPhone] = useState(formatPhone(c.telefone ?? ''));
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
export function NewCompany({ lead, onDone, onCancel, sizes, dev }: { sizes: Size[]; dev: boolean; /** Pedido da página de vendas: já vem com os dados. */ lead?: Lead | null; onDone: (empresa: string, ticket: Ticket) => void; onCancel: () => void }) {
  const [people, setPeople] = useState<Person[]>(() => [{ ...person('DIRETOR'), ...(lead && { nome: lead.nome, login: suggest(lead.nome, []) }) }, person('EDITOR')]);
  const [trial, setTrial] = useState(lead ? '15' : ''), [from, setFrom] = useState(lead ? 'Site' : '');
  const [setor, setSetor] = useState<Setor>('completo'), [jeito, setJeito] = useState<'' | 'cronograma' | 'lista'>(''), [aware, setAware] = useState(false), [tv, setTv] = useState(false), [ha, setHa] = useState(''), [heads, setHeads] = useState('');
  /** Fazenda pequena trabalha melhor pela Lista. */
  const small = setor === 'pecuaria' ? true : !!ha && +ha < 250, way = jeito || (small ? 'lista' : 'cronograma');
  const [land, setLand] = useState(''), [herd, setHerd] = useState(''), landSize = land || (ha ? fitSize(sizes, 'lavoura', +ha)?.codigo : '') || '', herdSize = herd || (heads ? fitSize(sizes, 'pecuaria', +heads)?.codigo : '') || '', porte = [setor !== 'pecuaria' && landSize, setor !== 'lavoura' && herdSize].filter(Boolean).join('+');
  /** Os números do contrato: vêm do porte, e dá para mudar antes de criar. */
  const [caps, setCaps] = useState<Partial<Record<Item, string>>>({}), chosen = sizesOf(sizes, porte), base = limitsOf(chosen), count = (k: Item) => Number((caps[k] ?? '').replace(',', '.')) || undefined, tip = suggestLimits(chosen, { pessoas: Math.max(count('pessoas') ?? 0, people.length) });
  const { busy, error, act } = useAction(async () => {});
  const patch = (key: number, p: Partial<Person>) => setPeople((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)));

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { nome, cnpj, proprietario, telefone, email, endereco, cidade, uf } = values(e);
    act(async () => {
      const pessoas = people.map(({ funcao, nome, login, senha }) => ({ funcao, nome, login, senha }));
      const r = await access({ acao: 'criar_empresa', nome, cnpj, proprietario, telefone, email, endereco, cidade, uf, pessoas, teste: trial ? +trial : null, interessado: lead?.id, setor, jeito: way, ciente: aware, tv, porte, veio_por: from });
      // o cliente já existe: se isto falhar, os limites são os do porte, e dá para mudar na ficha
      const own = custom(Object.fromEntries(Object.entries(caps).flatMap(([k, v]) => (v?.trim() ? [[k, Number(v.replace(',', '.'))]] : []))) as Limits, base);
      if (dev && Object.keys(own).length) await rpc('cliente_limites', { p_empresa: r.empresa, p: own }).catch(() => {});
      onDone(r.empresa, { empresa: nome.trim(), people: r.pessoas.map((p: any, i: number) => ({ ...p, senha: pessoas[i].senha })) });
    });
  }

  return (
    <form onSubmit={save} className="newcompany">
      <h3>1. Dados</h3>
      <p>{trial ? 'No teste grátis bastam o nome, o dono e o telefone.' : 'Cliente que paga precisa de CNPJ ou CPF, dono, telefone, e-mail da cobrança e cidade.'}</p>
      <div className="sheet"><CompanyFields company={lead ? { nome: lead.fazenda, telefone: formatPhone(lead.telefone), proprietario: lead.nome, cidade: lead.cidade.replace(/[\s,/-]+[a-z]{2}$/i, ''), uf: UFS.find((u) => new RegExp(`[\\s,/-]${u}$`, 'i').test(lead.cidade)) } : undefined} />
        <label>Acesso<select value={trial} onChange={(e) => setTrial(e.target.value)}><option value="">Cliente, sem prazo</option>{(dev ? [7, 15, 30] : [7, 15]).map((n) => <option key={n} value={n}>Teste de {n} dias</option>)}</select></label>
        <label>Veio por<input value={from} maxLength={80} placeholder="Indicação" onChange={(e) => setFrom(e.target.value)} /></label></div>
      <h3>2. O que ele produz?</h3>
      <SetorPick value={setor} onPick={setSetor} />
      <div className="sheet">
        {setor !== 'pecuaria' && <label>Área, em hectares<input inputMode="numeric" value={ha} placeholder="180" onChange={(e) => { setHa(e.target.value.replace(/\D/g, '').slice(0, 6)); setLand(''); }} /></label>}
        {setor !== 'lavoura' && <label>Cabeças de gado<input inputMode="numeric" value={heads} placeholder="120" onChange={(e) => { setHeads(e.target.value.replace(/\D/g, '').slice(0, 6)); setHerd(''); }} /></label>}
        <label className="check full"><input type="checkbox" checked={tv} onChange={(e) => setTv(e.target.checked)} />Também quer a TV da fazenda</label>
      </div>
      <h3>3. Como ele trabalha?</h3>
      <div className="cl-pick" role="radiogroup" aria-label="Jeito de trabalhar">
        <button type="button" role="radio" aria-checked={way === 'cronograma'} onClick={() => setJeito('cronograma')}><b>Cronograma</b><span>Planeja a semana: cada pessoa, cada dia.</span></button>
        <button type="button" role="radio" aria-checked={way === 'lista'} onClick={() => setJeito('lista')}><b>Lista de serviços{small && <em>sugerido{setor !== 'pecuaria' && `: ${ha} ha`}</em>}</b><span>Solta o que precisa ser feito, e quem está livre faz.</span></button>
      </div>
      {way === 'lista' && <label className="check"><input type="checkbox" required checked={aware} onChange={(e) => setAware(e.target.checked)} />O dono sabe: o operador abre e encerra a própria OS</label>}
      <h3>4. Plano</h3>
      <div className="sheet">
        {setor !== 'pecuaria' && <SizeField label="Porte da lavoura" unit="ha" list={sizes.filter((x) => x.setor === 'lavoura')} value={landSize} onPick={setLand} />}
        {setor !== 'lavoura' && <SizeField label="Porte da pecuária" unit="cabeças" list={sizes.filter((x) => x.setor === 'pecuaria')} value={herdSize} onPick={setHerd} />}
        {dev && <LimitFields value={caps} base={base} setor={setor} onChange={setCaps} />}
        {dev && chosen.length > 0 && <div className="use-tip full"><b>Sugestão: {String(tip.limits.gb).replace('.', ',')} GB de armazenamento</b><p>{tip.why} Vazio usa os números do porte, que já aparecem em cinza.</p>{tip.limits.gb !== base.gb && <button type="button" onClick={() => setCaps({ ...caps, gb: String(tip.limits.gb) })}>Usar {String(tip.limits.gb).replace('.', ',')} GB</button>}</div>}
        <p className="full">O preço segue o porte, e não o jeito de trabalhar. O contrato, com valor e parcelas, é cadastrado na ficha logo depois.</p>
      </div>
      <h3>5. Pessoas</h3>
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
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Liberando' : 'Criar acesso'}</button><button type="button" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}
const SizeField = ({ label, unit, list, value, onPick }: { label: string; unit: string; list: Size[]; value: string; onPick: (v: string) => void }) => <label>{label}<select value={value} onChange={(e) => onPick(e.target.value)}><option value="">Defino depois</option>{list.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}{x.ate ? `, até ${x.ate.toLocaleString('pt-BR')} ${unit}` : ''}</option>)}</select></label>;
