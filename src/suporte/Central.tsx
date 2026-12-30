import { useMemo, useState } from 'react';
import type { Profile } from '../Access';
import { Icon } from '../Icon';
import { download } from '../pasta/FolderSheet';
import { GroupNotice } from './Group';
import { between, br, dueText, nextStep, overSize, SETOR, sizeName, sizesOf, STAGE, stageOf, today, type Card, type Firm, type Size, type Task } from './store';

export type Company = Firm & { codigo: string; nome: string; responsavel: string; uf: string; ativa: boolean; excluida: boolean; excluir_em: string | null; criada_em: string; jeito?: 'cronograma' | 'lista' };
const PAGE = 25, IDLE = 15;
const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const SITUATION = { on: 'Ativos', due: 'Vencem em 60 dias', late: 'Em atraso', idle: `Parados há ${IDLE} dias`, trial: 'Em teste grátis', none: 'Falta contrato', big: 'Maior que o porte', off: 'Bloqueados', gone: 'Excluídos' };
type Situation = keyof typeof SITUATION | '';

/** Abriu a tela, já sabe para quem ligar hoje. */
export function Central({ firms, cards, sizes, tasks, profiles, used, asked, me, dev, onOpen, onNew }: { firms: Company[]; cards: Record<string, Card>; sizes: Size[]; tasks: Task[]; profiles: Profile[]; used: Record<string, string | null> | null; asked: (codigo: string) => number; me: string; dev: boolean; onOpen: (codigo: string) => void; onNew: () => void }) {
  const [query, setQuery] = useState(''), [sit, setSit] = useState<Situation>(''), [setor, setSetor] = useState(''), [porte, setPorte] = useState(''), [uf, setUf] = useState(''), [cuida, setCuida] = useState(''), [page, setPage] = useState(0), [marked, setMarked] = useState<string[]>([]), [group, setGroup] = useState(false);
  const now = today(), team = profiles.filter((p) => p.empresa === 'syncronag');
  const rows = useMemo(() => {
    const count: Record<string, Profile[]> = {}; for (const p of profiles) (count[p.empresa] ??= []).push(p);
    return firms.map((f) => {
      const c = cards[f.codigo], people = count[f.codigo] ?? [], last = used?.[f.codigo] ?? null, idle = used ? between((last ?? f.criada_em).slice(0, 10), now) : null, task = tasks.find((t) => t.empresa === f.codigo), n = c?.limite ? between(now, c.limite) : null;
      const step = c && !f.excluida ? nextStep(c, f, task, f.ativa ? idle : null, now) : { text: '', hot: false };
      return { f, c, last, idle, n, step, over: c ? overSize(sizes, c, people.length) : '', people: people.length, text: flat([f.nome, f.cnpj, f.proprietario, f.responsavel, f.telefone, f.email, f.cidade, f.uf, ...people.flatMap((p) => [p.nome, p.login])].join(' ')) };
    }).sort((a, b) => Number(b.step.hot) - Number(a.step.hot) || (a.n ?? 9e5) - (b.n ?? 9e5) || a.f.nome.localeCompare(b.f.nome, 'pt-BR'));
  }, [firms, cards, sizes, tasks, profiles, used, now]);
  type Row = (typeof rows)[number];
  const is = (r: Row, s: Situation) => (s === 'gone' ? r.f.excluida : !r.f.excluida && (!s || (s === 'off' ? !r.f.ativa : r.f.ativa && (s === 'on' || (s === 'due' ? r.n !== null && r.n >= 0 && r.n <= 60 : s === 'late' ? (r.n ?? 0) < 0 : s === 'idle' ? (r.idle ?? 0) >= IDLE : s === 'trial' ? !!r.f.teste_ate : s === 'big' ? !!r.over : !r.c?.contrato && !r.f.teste_ate)))));
  const words = query.trim().split(/\s+/).map(flat).filter(Boolean);
  const shown = rows.filter((r) => is(r, sit) && (!setor || r.c?.setor === setor) && (!porte || sizesOf(sizes, r.c?.porte ?? null).some((s) => s.codigo === porte)) && (!uf || r.f.uf === uf) && (!cuida || r.c?.cuida === cuida) && words.every((w) => r.text.includes(w)));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1), slice = shown.slice(at * PAGE, (at + 1) * PAGE), back = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const all = slice.length > 0 && slice.every((r) => marked.includes(r.f.codigo)), sel = marked.filter((m) => rows.some((r) => r.f.codigo === m && !r.f.excluida));
  const usedText = (r: Row) => (!used ? '' : !r.last ? 'nunca' : r.idle === 0 ? 'hoje' : r.idle === 1 ? 'ontem' : `há ${r.idle} dias`);
  const state = (r: Row) => (r.f.excluida ? `Excluído${r.f.excluir_em ? `, sai em ${br(r.f.excluir_em)}` : ''}` : !r.f.ativa ? 'Bloqueado' : r.f.teste_ate ? `Teste até ${br(r.f.teste_ate)}` : r.n !== null && r.n < 0 ? `Venceu ${dueText(r.c!)}` : r.n !== null ? `Vence ${dueText(r.c!)}` : 'Falta contrato');
  const sheet = () => {
    const cols = ['Cliente', 'CNPJ ou CPF', 'Dono', 'Telefone', 'E-mail', 'Cidade', 'Estado', 'Setor', 'Jeito', 'Porte', 'Área (ha)', 'Pessoas', 'Situação', 'Vence', 'Último uso', 'Cuida', 'Próximo passo'], cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
    const lines = shown.map((r) => [r.f.nome, r.f.cnpj, r.f.proprietario, r.f.telefone, r.f.email, r.f.cidade, r.f.uf, r.c ? SETOR[r.c.setor] : '', r.f.jeito === 'lista' ? 'Lista' : 'Cronograma', sizeName(sizes, r.c?.porte ?? null), r.c ? Math.round(r.c.area) : '', r.people, r.f.excluida ? 'Excluído' : !r.f.ativa ? 'Bloqueado' : r.f.teste_ate ? 'Em teste' : r.c ? stageOf(r.c) : '', r.c?.limite ? br(r.c.limite) : '', r.last ? br(r.last) : 'nunca', team.find((p) => p.id === r.c?.cuida)?.nome ?? '', r.step.text].map(cell).join(';'));
    download(`clientes-${now}.csv`, 'text/csv;charset=utf-8', `\ufeff${cols.map(cell).join(';')}\r\n${lines.join('\r\n')}`);
  };
  const ufs = [...new Set(firms.map((f) => f.uf).filter(Boolean))].sort();
  return <section aria-label="Clientes" className="cl-central">
    <div className="bar"><h2>Clientes</h2><button className="primary" onClick={onNew}>Novo cliente</button></div>
    <ul className="tiles" aria-label="Situação dos clientes">{(['on', 'due', 'late', 'idle', 'trial'] as const).map((s) => <li key={s}><button aria-pressed={sit === s} onClick={() => back(setSit)(sit === s ? '' : s)}><b>{s === 'idle' && !used ? '…' : rows.filter((r) => is(r, s)).length}</b><span>{SITUATION[s].toLowerCase()}</span></button></li>)}</ul>
    <div className="lookup"><label><Icon name="search" /><input type="search" aria-label="Buscar cliente" placeholder="Nome, CNPJ, dono, telefone, cidade ou pessoa" value={query} onChange={(e) => back(setQuery)(e.target.value)} /></label>
      <div className="cl-filters">
        <select aria-label="Situação" value={sit} onChange={(e) => back(setSit)(e.target.value as Situation)}><option value="">Situação: todas</option>{Object.entries(SITUATION).map(([k, v]) => <option key={k} value={k}>{v} ({rows.filter((r) => is(r, k as Situation)).length})</option>)}</select>
        <select aria-label="Setor" value={setor} onChange={(e) => back(setSetor)(e.target.value)}><option value="">Setor: todos</option>{Object.entries(SETOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Porte" value={porte} onChange={(e) => back(setPorte)(e.target.value)}><option value="">Porte: todos</option>{sizes.map((s) => <option key={s.codigo} value={s.codigo}>{s.nome}</option>)}</select>
        <select aria-label="Estado" value={uf} onChange={(e) => back(setUf)(e.target.value)}><option value="">Estado: todos</option>{ufs.map((u) => <option key={u}>{u}</option>)}</select>
        <select aria-label="Quem cuida" value={cuida} onChange={(e) => back(setCuida)(e.target.value)}><option value="">Cuida: todos</option>{team.map((p) => <option key={p.id} value={p.id}>{p.id === me ? 'Meus' : p.nome}</option>)}</select>
      </div></div>
    {slice.length ? <div className="cl-table" role="table" aria-label="Lista de clientes">
      <div role="row" className="cl-head"><span role="columnheader"><input type="checkbox" aria-label="Marcar os desta página" checked={all} onChange={() => { const ids = slice.map((r) => r.f.codigo); setMarked(all ? marked.filter((m) => !ids.includes(m)) : [...new Set([...marked, ...ids])]); }} /></span>{['Cliente', 'Sistema', 'Vence', 'Usou', 'Próximo passo'].map((h) => <span key={h} role="columnheader">{h}</span>)}</div>
      {slice.map((r) => <div role="row" key={r.f.codigo} className={`cl-row ${!r.f.ativa || r.f.excluida ? 'off' : ''}`}>
        <span role="cell"><input type="checkbox" aria-label={`Marcar ${r.f.nome}`} checked={marked.includes(r.f.codigo)} onChange={(e) => setMarked(e.target.checked ? [...marked, r.f.codigo] : marked.filter((m) => m !== r.f.codigo))} /></span>
        <span role="cell"><button className="cl-name" onClick={() => onOpen(r.f.codigo)}><b>{r.f.nome}</b><small>{[r.f.proprietario || r.f.responsavel || 'Sem dono cadastrado', r.f.cidade && `${r.f.cidade}${r.f.uf ? `, ${r.f.uf}` : ''}`].filter(Boolean).join(' · ')}</small>{asked(r.f.codigo) > 0 && <i>{asked(r.f.codigo) === 1 ? '1 pedido' : `${asked(r.f.codigo)} pedidos`}</i>}</button></span>
        <span role="cell" data-label="Sistema">{r.c && SETOR[r.c.setor]}, {r.f.jeito === 'lista' ? 'Lista' : 'Cronograma'}</span>
        <span role="cell" data-label="Situação" className={r.n !== null && r.n < 0 ? 'late' : ''}>{state(r)}{r.c?.etapa && r.f.ativa && r.c.etapa !== 'vencendo' && <small>{STAGE[r.c.etapa]}</small>}</span>
        <span role="cell" data-label="Usou">{usedText(r)}</span>
        <span role="cell" data-label="Próximo passo" className={r.step.hot ? 'hot' : ''}>{r.step.text || 'Nada pendente'}{r.over && <small>{r.over}</small>}</span>
      </div>)}
    </div> : <p className="empty">{query || sit || setor || porte || uf || cuida ? 'Nenhum cliente com esses filtros.' : 'Nenhum cliente ainda. Comece em Novo cliente.'}</p>}
    <div className="cl-foot"><div className="cl-line"><button className={sel.length ? 'primary' : ''} onClick={() => setGroup(true)}>{sel.length ? `Avisar ${sel.length === 1 ? 'o escolhido' : `os ${sel.length} escolhidos`}` : 'Aviso em grupo'}</button><button disabled={!shown.length} onClick={() => setMarked([...new Set([...marked, ...shown.filter((r) => !r.f.excluida).map((r) => r.f.codigo)])])}>Marcar todos ({shown.length})</button>{sel.length > 0 && <button onClick={() => setMarked([])}>Desmarcar</button>}{dev && <button disabled={!shown.length} onClick={sheet}>Baixar planilha</button>}</div>
      {shown.length > 0 && <div className="cl-pages"><button aria-label="Página anterior" disabled={!at} onClick={() => setPage(at - 1)}><Icon name="back" /></button><span>{at * PAGE + 1} a {Math.min(shown.length, (at + 1) * PAGE)} de {shown.length}</span><button aria-label="Próxima página" className="next" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}><Icon name="back" /></button></div>}</div>
    {group && <GroupNotice chosen={sel} firms={firms} profiles={profiles} dev={dev} onClose={() => setGroup(false)} />}
  </section>;
}
