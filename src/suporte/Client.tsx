import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAction, type Profile } from '../Access';
import { cloud } from '../cloud';
import { whatsTo } from '../contact';
import { formatPhone } from '../doc';
import { download } from '../pasta/FolderSheet';
import { access } from '../session';
import { fitSize, missing, overSize, rpc, SETOR, SETOR_TEXT, sizeName, sizesOf, steps, type Card, type Firm, type Setor, type Size } from './store';

/** O que falta na ficha e para começar. Some quando está tudo certo. */
export function Todo({ firm, card, people, onTab }: { firm: Firm; card: Card; people: number; onTab: (t: 'cadastro' | 'contatos' | 'sistema' | 'contrato') => void }) {
  const lack = missing(firm), left = steps(card, people), open = left.filter(([, , ok]) => !ok), where = { contrato: 'contrato', mapa: 'sistema', animais: 'sistema', pessoas: 'contatos', aplicativo: 'contatos', treino: 'sistema' } as const;
  if (!lack.length && !open.length) return null;
  return <section className="cl-todo" aria-label="O que falta">
    {lack.length > 0 && <p><b>Falta no cadastro:</b> {lack.join(', ')}. <button className="link" onClick={() => onTab('cadastro')}>Completar</button></p>}
    {open.length > 0 && <><p><b>Para começar a usar, {left.length - open.length} de {left.length}:</b></p><ul>{left.map(([k, name, ok]) => <li key={k} className={ok ? 'ok' : ''}>{ok ? <span>{name}</span> : <button className="link" onClick={() => onTab(where[k as 'mapa'])}>{name}</button>}</li>)}</ul></>}
  </section>;
}

type Contact = { tipo: 'dono' | 'financeiro' | 'uso' | 'outro'; nome: string; telefone: string; email: string; nota: string };
const KIND = { dono: 'Dono', financeiro: 'Financeiro', uso: 'Usa no dia a dia', outro: 'Outro' };
const blank = (): Contact & { key: string } => ({ key: crypto.randomUUID(), tipo: 'uso', nome: '', telefone: '', email: '', nota: '' });
/** Quem chamar, com um toque. Só o suporte vê. */
export function Contacts({ company, firm }: { company: string; firm: Firm }) {
  const [list, setList] = useState<(Contact & { key: string })[] | null>(null), [was, setWas] = useState(''), text = (l: (Contact & { key: string })[]) => JSON.stringify(l.map(({ key: _, ...c }) => c));
  const load = useCallback(async () => { const { data } = await cloud!.from('clientes_contatos').select('tipo,nome,telefone,email,nota').eq('empresa', company).order('ordem'); if (data) { const l = (data as Contact[]).map((c) => ({ ...c, key: crypto.randomUUID() })); setList(l); setWas(text(l)); } }, [company]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { load(); }, [load]);
  if (!list) return null;
  const put = (key: string, p: Partial<Contact>) => setList(list.map((c) => (c.key === key ? { ...c, ...p } : c))), changed = text(list) !== was;
  return <section className="cl-contacts"><h3>Contatos</h3>
    {!list.length && <p className="cl-note">Anote o dono, quem paga e quem usa no dia a dia.{firm.proprietario && <> <button className="link" onClick={() => setList([{ ...blank(), tipo: 'dono', nome: firm.proprietario, telefone: firm.telefone, email: firm.email }])}>Começar com {firm.proprietario}</button></>}</p>}
    {list.map((c) => <div key={c.key} className="cl-contact">
      <label>Quem é<select value={c.tipo} onChange={(e) => put(c.key, { tipo: e.target.value as Contact['tipo'] })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Nome<input value={c.nome} maxLength={80} onChange={(e) => put(c.key, { nome: e.target.value })} /></label>
      <label>Telefone<input type="tel" value={c.telefone} maxLength={30} onChange={(e) => put(c.key, { telefone: formatPhone(e.target.value) })} /></label>
      <label>E-mail<input type="email" value={c.email} maxLength={120} onChange={(e) => put(c.key, { email: e.target.value })} /></label>
      <label className="wide">Anotação<input value={c.nota} maxLength={200} placeholder="Só atende depois das 18h" onChange={(e) => put(c.key, { nota: e.target.value })} /></label>
      <div className="cl-acts">{c.telefone && <a className="button" href={whatsTo(c.telefone, `Olá, ${c.nome.split(' ')[0]}! Aqui é da Syncronag.`)} target="_blank" rel="noreferrer">WhatsApp</a>}{c.email && <a className="button" href={`mailto:${c.email}`}>E-mail</a>}<button onClick={() => setList(list.filter((x) => x.key !== c.key))}>Tirar</button></div>
    </div>)}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="cl-line"><button onClick={() => setList([...list, blank()])}>Incluir contato</button>{changed && <button className="primary" disabled={busy || list.some((c) => !c.nome.trim())} onClick={() => act(async () => { await rpc('cliente_contatos', { p_empresa: company, p: list.map(({ key: _, ...c }) => c) }); }, 'Contatos salvos.')}>Salvar contatos</button>}</div>
  </section>;
}

export const SetorPick = ({ value, onPick }: { value: Setor; onPick: (s: Setor) => void }) => <div className="cl-pick" role="radiogroup" aria-label="Setor">{(Object.keys(SETOR) as Setor[]).map((s) => <button key={s} type="button" role="radio" aria-checked={value === s} onClick={() => onPick(s)}><b>{SETOR[s]}</b><span>{SETOR_TEXT[s]}</span></button>)}</div>;
/** O que o cliente produz. Liga as chaves certas, sem apagar nada. */
export function SetorSwitch({ company, card, reload }: { company: string; card: Card; reload: () => Promise<void> }) {
  const [pick, setPick] = useState<Setor>(card.setor), { busy, error, act } = useAction(reload);
  useEffect(() => setPick(card.setor), [card.setor]);
  return <section><h3>Setor</h3><SetorPick value={pick} onPick={setPick} />
    {pick !== card.setor && <p className="cl-note">{pick === 'completo' ? 'O outro setor aparece para o cliente. Nada do que ele cadastrou muda.' : `O que é ${pick === 'lavoura' ? 'da Pecuária' : 'da Lavoura'} some das telas do cliente. Nada é apagado: volta se o setor voltar.`}</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    {pick !== card.setor && <div className="cl-line"><button className="primary" disabled={busy} onClick={() => act(async () => { await rpc('setor_mudar', { p_empresa: company, p_setor: pick }); }, 'Setor trocado.')}>Trocar para {SETOR[pick]}</button><button onClick={() => setPick(card.setor)}>Cancelar</button></div>}
  </section>;
}
/** Porte contratado contra o uso de verdade. */
export function Usage({ company, card, sizes, people, used, reload }: { company: string; card: Card; sizes: Size[]; people: number; used: string; reload: () => Promise<void> }) {
  const mine = sizesOf(sizes, card.porte), over = overSize(sizes, card, people), { busy, error, act } = useAction(reload), max = (k: 'maquinas' | 'pessoas') => mine.reduce((n, s) => Math.max(n, s[k] ?? 0), 0);
  const fits = [card.setor !== 'pecuaria' && fitSize(sizes, 'lavoura', card.area), card.setor !== 'lavoura' && fitSize(sizes, 'pecuaria', card.cabecas)].filter((s): s is Size => !!s), of = (n: number, m: number) => (m ? `${n} de ${m}` : String(n));
  return <section><h3>Porte e uso</h3>
    <dl className="cl-facts">
      <div><dt>Porte {card.contrato ? 'do contrato' : 'previsto'}</dt><dd>{sizeName(sizes, card.porte) || 'não definido'}</dd></div>
      {card.setor !== 'pecuaria' && <div><dt>Área no mapa</dt><dd>{Math.round(card.area).toLocaleString('pt-BR')} ha, {card.talhoes} {card.talhoes === 1 ? 'talhão' : 'talhões'}</dd></div>}
      {card.setor !== 'lavoura' && <div><dt>Cabeças</dt><dd>{card.cabecas}</dd></div>}
      <div><dt>Máquinas</dt><dd>{of(card.maquinas, max('maquinas'))}</dd></div><div><dt>Pessoas</dt><dd>{of(people, max('pessoas'))}</dd></div><div><dt>Último acesso</dt><dd>{used}</dd></div>
    </dl>
    {over && <p className="warn">{over}. O cliente continua usando normalmente: combine na renovação.</p>}
    {!card.contrato && fits.length > 0 && fits.map((s) => s.codigo).join('+') !== card.porte && <div className="cl-line"><button disabled={busy} onClick={() => act(async () => { await rpc('cliente_salvar', { p_empresa: company, p: { porte: fits.map((s) => s.codigo).join('+') } }); }, 'Porte salvo.')}>Usar o porte sugerido: {fits.map((s) => s.nome).join(' e ')}</button></div>}
    <label className="check"><input type="checkbox" disabled={busy} checked={!!card.passos.treino} onChange={(e) => { const treino = e.target.checked; act(async () => { await rpc('cliente_salvar', { p_empresa: company, p: { passos: { treino } } }); }, 'Salvo.'); }} />Treinamento da equipe do cliente já foi feito</label>
    {error && <p className="warn" role="alert">{error}</p>}
  </section>;
}
/** A TV serve em qualquer pacote. */
export function TvKey({ company, on, reload, children }: { company: string; on: boolean; reload: () => Promise<void>; children: ReactNode }) {
  const { busy, error, act } = useAction(reload);
  return <section><h3>TV da fazenda</h3><p className="cl-note">É uma chave à parte, e funciona com qualquer setor.</p>{children}{error && <p className="warn" role="alert">{error}</p>}<div className="cl-line"><button className={on ? '' : 'primary'} disabled={busy} onClick={() => act(async () => { await access({ acao: 'definir_plugin', empresa: company, plugin: 'tv', ativo: !on }); }, on ? 'TV desligada.' : 'TV ligada.')}>{on ? 'Desligar a TV' : 'Ligar a TV'}</button></div></section>;
}
/** Quem indicou e quem da equipe cuida. */
export function Origin({ company, card, team, reload }: { company: string; card: Card; team: Profile[]; reload: () => Promise<void> }) {
  const [from, setFrom] = useState(card.veio_por), [who, setWho] = useState(card.cuida ?? ''), [ok, setOk] = useState(false), { busy, error, act } = useAction(reload);
  return <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => { await rpc('cliente_salvar', { p_empresa: company, p: { veio_por: from, cuida: who } }); setOk(true); }, 'Salvo.'); }} onChange={() => setOk(false)}>
    <label>Veio por<input value={from} maxLength={80} list="cl-origem" placeholder="Indicação" onChange={(e) => setFrom(e.target.value)} /><datalist id="cl-origem">{['Indicação', 'Instagram', 'Site', 'Visita', 'Feira'].map((x) => <option key={x} value={x} />)}</datalist></label>
    <label>Quem cuida deste cliente<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Ninguém ainda</option>{team.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
    {error && <p className="warn full" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy || (from === card.veio_por && who === (card.cuida ?? ''))}>Salvar</button>{ok && !busy && <span>Salvo</span>}</div>
  </form>;
}
/** Tudo o que é do cliente, em um arquivo, como o contrato promete a quem sai. */
export function TakeAll({ company }: { company: string }) {
  const { busy, error, act } = useAction(async () => {});
  return <section><h3>Dados do cliente que saiu</h3><p className="cl-note">Um arquivo com tudo: mapas, ordens, estoque, tonéis, animais, contas e análises. Os PDFs dos laudos não vão junto. O arquivo abre em qualquer programa que leia JSON.</p>{error && <p className="warn" role="alert">{error}</p>}<div className="cl-line"><button disabled={busy} onClick={() => act(async () => { const d = await rpc('dados_do_cliente', { p_empresa: company }); download(`dados-${company}.json`, 'application/json', JSON.stringify(d, null, 1)); })}>{busy ? 'Juntando' : 'Baixar todos os dados'}</button></div></section>;
}
/** A tabela que calcula o valor do contrato. */
export function PriceTable({ sizes, reload }: { sizes: Size[]; reload: () => Promise<void> }) {
  const [v, setV] = useState(() => Object.fromEntries(sizes.map((s) => [s.codigo, { mes: s.mes == null ? '' : String(s.mes).replace('.', ','), h: String(s.horas_mes ?? '') }]))), [ok, setOk] = useState(false), { busy, error, act } = useAction(reload);
  return <form onSubmit={(e) => { e.preventDefault(); act(async () => { const p = sizes.map((s) => ({ codigo: s.codigo, mes: v[s.codigo].mes.trim() ? Number(v[s.codigo].mes.replace(/\./g, '').replace(',', '.')) : null, horas_mes: v[s.codigo].h ? +v[s.codigo].h : null })); if (p.some((x) => x.mes !== null && !(x.mes >= 0))) throw new Error('Preço inválido. Exemplo: 100,00.'); await rpc('portes_salvar', { p }); setOk(true); }); }}>
    <p>Semestral paga 6 meses. Anual paga 10 e usa 12. No Completo, vale o setor mais caro inteiro mais metade do outro. Mudar aqui não mexe em contrato já feito.</p>
    {(['lavoura', 'pecuaria'] as const).map((k) => <section key={k}><h3>{SETOR[k]}</h3><div className="cl-prices">{sizes.filter((s) => s.setor === k).map((s) => <div key={s.codigo}><b>{s.nome}{s.ate && !/até/i.test(s.nome) ? <small> até {s.ate.toLocaleString('pt-BR')} {k === 'lavoura' ? 'ha' : 'cabeças'}</small> : null}</b><label>Por mês<input inputMode="decimal" value={v[s.codigo].mes} onChange={(e) => { setOk(false); setV({ ...v, [s.codigo]: { ...v[s.codigo], mes: e.target.value } }); }} /></label><label>Horas por mês<input inputMode="numeric" value={v[s.codigo].h} onChange={(e) => { setOk(false); setV({ ...v, [s.codigo]: { ...v[s.codigo], h: e.target.value.replace(/\D/g, '').slice(0, 3) } }); }} /></label></div>)}</div></section>)}
    {error && <p className="warn" role="alert">{error}</p>}<div className="cl-line"><button className="primary" disabled={busy}>Salvar tabela</button>{ok && !busy && <span>Salvo</span>}</div>
  </form>;
}
