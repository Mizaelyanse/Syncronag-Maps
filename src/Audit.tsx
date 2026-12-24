import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import { isApp } from './native';
import { placeType } from './places';
import { PAPEL, type User } from './session';

type Entry = { id: number; em: string; por_nome: string; papel: User['papel']; tipo: string; alvo: string; antes: Record<string, any> | null; depois: Record<string, any> | null };

const LABEL: Record<string, string> = {
  number: 'número', type: 'símbolo', phone: 'telefone', usuario: 'usuário', name: 'nome', soil: 'solo', cultura: 'cultura', variety: 'variedade', planted: 'plantio', harvest: 'colheita', yield: 'produtividade', status: 'situação', notes: 'observações',
  color: 'cor', unit: 'unidade', nome: 'nome', responsavel: 'responsável', cargo: 'cargo', telefone: 'telefone', email: 'e-mail', cnpj: 'CNPJ', observacoes: 'observações',
};
const VERB: Record<string, string> = { criou: 'Criou', alterou: 'Alterou', excluiu: 'Excluiu', entrou: 'Entrou', acesso: '' };
const PAGE = 100;

const show = (v: unknown, k = '') => {
  if (k === 'type') return placeType(String(v)).name;
  const s = String(v ?? '');
  const d = s.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  return d ? `${d[3]}/${d[2]}/${d[1]}` : s || 'vazio';
};
export const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const action = (e: Entry) => (e.tipo === 'entrou' ? `Entrou (${e.alvo})` : `${VERB[e.tipo] ?? ''} ${e.alvo}`.trim());
function detail(e: Entry): string {
  const a = e.antes ?? {}, b = e.depois ?? {};
  if (e.tipo === 'excluiu') return '';
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).map((k) => {
    if (k === 'contorno') return !e.antes ? '' : e.alvo.startsWith('Local') ? 'mudou no mapa' : 'contorno redesenhado';
    if (k === 'trajeto') return !a[k] ? 'trajeto criado' : !b[k] ? 'trajeto apagado' : 'trajeto alterado';
    if (!e.antes && !b[k]) return '';
    return e.antes ? `${LABEL[k] ?? k}: ${show(a[k], k)} → ${show(b[k], k)}` : `${LABEL[k] ?? k}: ${show(b[k], k)}`;
  }).filter(Boolean).join('; ');
}

const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Quem fez o quê na empresa. Os registros são gravados pelo servidor e ninguém consegue alterá-los. */
export function Audit({ company }: { company: { codigo: string; nome: string } }) {
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 30 * 864e5)));
  const [to, setTo] = useState(() => day(new Date()));
  const [who, setWho] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const query = useCallback(async (start: number, size: number): Promise<Entry[]> => {
    let q = cloud!.from('auditoria').select('id,em,por_nome,papel,tipo,alvo,antes,depois').eq('empresa', company.codigo);
    if (from) q = q.gte('em', new Date(`${from}T00:00:00`).toISOString());
    if (to) q = q.lte('em', new Date(`${to}T23:59:59.999`).toISOString());
    if (who) q = q.eq('por_nome', who);
    const { data, error } = await q.order('em', { ascending: false }).order('id', { ascending: false }).range(start, start + size - 1);
    if (error) throw error;
    return data as Entry[];
  }, [company.codigo, from, to, who]);

  useEffect(() => {
    let on = true;
    setError('');
    query(0, PAGE).then((r) => {
      if (!on) return;
      setRows(r);
      setMore(r.length === PAGE);
      setNames((n) => [...new Set([...n, ...r.map((x) => x.por_nome)])].sort());
    }, () => on && setError('Não consegui carregar a auditoria. Verifique a internet.'));
    return () => { on = false; };
  }, [query]);

  async function all() {
    const out: Entry[] = [];
    for (;;) {
      const part = await query(out.length, 1000);
      out.push(...part);
      if (part.length < 1000) return out;
    }
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await fn(); } catch { setError('Não consegui concluir. Verifique a internet.'); } finally { setBusy(false); }
  }
  const csv = () => run(async () => {
    // o apóstrofo impede que o Excel execute um texto que comece como fórmula
    const cell = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const lines = [['Data', 'Usuário', 'Papel', 'Ação', 'Detalhes'], ...(await all()).map((e) => [when(e.em), e.por_nome, PAPEL[e.papel] ?? e.papel, action(e), detail(e)])];
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `auditoria-${company.codigo}-${from}-a-${to}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const print = () => run(async () => {
    const list = await all();
    const el = (tag: string, text = '', ...kids: Node[]) => {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      n.append(...kids);
      return n;
    };
    const row = (tag: string, cells: string[]) => el('tr', '', ...cells.map((c) => el(tag, c)));
    const sheet = el('div', '',
      el('h1', `Auditoria: ${company.nome}`),
      el('p', `Syncronag Maps. Período de ${show(from)} a ${show(to)}${who ? `, usuário ${who}` : ''}. ${list.length} registros. Emitido em ${when(new Date().toISOString())}.`),
      el('table', '', el('thead', '', row('th', ['Data', 'Usuário', 'Papel', 'Ação', 'Detalhes'])), el('tbody', '', ...list.map((e) => row('td', [when(e.em), e.por_nome, PAPEL[e.papel] ?? e.papel, action(e), detail(e)])))));
    sheet.className = 'print-sheet';
    document.body.append(sheet);
    document.body.classList.add('printing');
    try { window.print(); } finally { document.body.classList.remove('printing'); sheet.remove(); }
  });

  return (
    <div className="audit">
      <div className="filters">
        <label>De<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Até<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <label>Usuário<select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Todos</option>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        {!isApp && <>
          <button disabled={busy || !rows?.length} onClick={csv}>Exportar planilha</button>
          <button disabled={busy || !rows?.length} onClick={print}>Imprimir ou PDF</button>
        </>}
      </div>
      {error && <p className="warn" role="alert">{error}</p>}
      {rows && (rows.length ? (
        <ul className="log">
          {rows.map((e) => (
            <li key={e.id}>
              <time dateTime={e.em}>{when(e.em)}</time>
              <div><b>{action(e)}</b>{detail(e) && <p>{detail(e)}</p>}<span>{e.por_nome}, {PAPEL[e.papel] ?? e.papel}</span></div>
            </li>
          ))}
        </ul>
      ) : <p className="empty">Nenhum registro neste período.</p>)}
      {more && <button disabled={busy} onClick={() => run(async () => { const r = await query(rows!.length, PAGE); setRows([...rows!, ...r]); setMore(r.length === PAGE); })}>Mostrar mais</button>}
    </div>
  );
}
