import { useMemo, useState, type FormEvent } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { Icon } from '../Icon';
import { money } from '../os/store';
import { br } from '../solo/store';
import { accountFail, cents, COLS, draftsOf, parseDate, parseMoney, readSheet, twice, type Account, type Col } from './store';

type Place = { campo: string | null; fazenda: string | null };
const TWICE = 'Diesel, adubo, veneno, semente e ração já entram pelos Silos e tonéis e pelo Estoque. Lançando aqui também, o custo sai dobrado.';
type Form = { id?: string; data: string; descricao: string; quem: string; nota: string; valor: string };
const blank = (): Form => ({ data: '', descricao: '', quem: '', nota: '', valor: '' });
const problem = (f: Form) => (!parseDate(f.data) ? 'Confira a data. Exemplo: 09/10/2026.' : f.descricao.trim().length < 2 ? 'Diga o que foi.' : !(parseMoney(f.valor) > 0) ? 'Confira o valor.' : '');

/** Contas digitadas como na planilha: a última linha é a nova. */
export function Accounts({ list, place, firms, small, onSaved, onNote }: { list: Account[]; place: Place; /** Nomes de empresas e pessoas já usados. */ firms: string[]; small: boolean; onSaved: () => Promise<void>; onNote: (t: string) => void }) {
  const [line, setLine] = useState<Form>(blank), [edit, setEdit] = useState<Form | null>(null), [asking, setAsking] = useState<Account | null>(null), [warn, setWarn] = useState<Form | null>(null), [tried, setTried] = useState(''), { busy, error, act } = useAction(onSaved);
  const save = (f: Form, sure = false) => {
    const bad = problem(f);
    setTried(bad);
    if (bad) return;
    if (!sure && twice(f.descricao)) return setWarn(f);
    act(async () => {
      accountFail((await cloud!.rpc('contas_salvar', { p: [{ id: f.id ?? crypto.randomUUID(), ...place, data: parseDate(f.data), descricao: f.descricao.trim(), quem: f.quem.trim(), nota: f.nota.trim(), valor: Math.round(parseMoney(f.valor) * 100) / 100 }] })).error);
      if (f.id) setEdit(null); else setLine(blank());
      onNote(f.id ? 'Conta corrigida.' : 'Conta lançada.');
    });
  };
  const input = (f: Form, set: (v: Form) => void, k: keyof Omit<Form, 'id'>, label: string, ph: string, more = {}) => <input aria-label={label} value={f[k]} placeholder={ph} autoComplete="off" onChange={(e) => { setTried(''); set({ ...f, [k]: e.target.value }); }} {...more} />;
  const cells = (f: Form, set: (v: Form) => void) => <><td>{input(f, set, 'data', 'Data', 'dd/mm/aaaa', { inputMode: 'numeric', maxLength: 10 })}</td><td>{input(f, set, 'descricao', 'O que foi', 'Digite aqui, como na planilha', { maxLength: 160 })}</td><td>{input(f, set, 'quem', 'Para quem', '', { maxLength: 80, list: 'contas-quem' })}</td><td>{input(f, set, 'nota', 'Nota', '', { maxLength: 40 })}</td><td className="r">{input(f, set, 'valor', 'Valor', '0,00', { inputMode: 'decimal', maxLength: 16 })}</td></>;
  const start = (a: Account) => { setTried(''); setEdit({ id: a.id, data: br(a.data), descricao: a.descricao, quem: a.quem, nota: a.nota, valor: cents(a.valor) }); }, enter = (f: Form) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); save(f); } if (e.key === 'Escape' && f.id) { e.stopPropagation(); setEdit(null); } };
  const total = list.reduce((n, a) => n + a.valor, 0), form = small && (edit ?? null);
  return (
    <div className="fs-costs accounts">
      <p className="solo-soft">Energia, oficina, frete, arrendamento. O que não passa por uma OS. Diesel e produto não entram aqui.</p>
      {small && <button className="primary" onClick={() => setEdit({ ...blank(), data: new Date().toLocaleDateString('pt-BR') })}>Lançar conta</button>}
      <div className="fs-grid"><table>
        <thead><tr>{!small && <th className="n" aria-label="Linha" />}<th>Data</th><th>O que foi</th><th>Para quem</th><th>Nota</th><th className="r">Valor</th><th aria-label="Ações" /></tr></thead>
        <tbody>
          {list.map((a, i) => (!small && edit?.id === a.id ? <tr key={a.id} className="typing" onKeyDown={enter(edit)}><td className="n">{i + 1}</td>{cells(edit, setEdit)}<td className="c-do"><button className="primary" disabled={busy} onClick={() => save(edit)}>Salvar</button><button disabled={busy} onClick={() => setEdit(null)}>Cancelar</button></td></tr>
            : <tr key={a.id}>{!small && <td className="n">{i + 1}</td>}<td>{br(a.data)}</td><td><b>{a.descricao}</b></td><td>{a.quem}</td><td>{a.nota}</td><td className="r">{cents(a.valor)}</td><td className="c-do"><button disabled={busy} onClick={() => start(a)}>Editar</button><button className="danger" disabled={busy} onClick={() => setAsking(a)}>Excluir</button></td></tr>))}
          {!small && <tr className="typing new" onKeyDown={enter(line)}><td className="n">{list.length + 1}</td>{cells(line, setLine)}<td className="c-do"><button className="primary" disabled={busy} onClick={() => save(line)}>{busy ? 'Salvando' : 'Lançar'}</button></td></tr>}
        </tbody>
        <tfoot><tr>{!small && <td className="n" />}<td colSpan={4}>Total de contas</td><td className="r">{cents(total)}</td><td /></tr></tfoot>
      </table></div>
      <datalist id="contas-quem">{firms.map((f) => <option key={f} value={f} />)}</datalist>
      {!form && tried && <p className="warn" role="alert">{tried}</p>}{!form && error && <p className="warn" role="alert">{error}</p>}
      {form && <Modal title={form.id ? 'Editar conta' : 'Lançar conta'} onClose={() => setEdit(null)}><form className="tank-form" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); save(form); }}>
        <label>Data{input(form, setEdit, 'data', 'Data', 'dd/mm/aaaa', { inputMode: 'numeric', maxLength: 10 })}</label><label>O que foi{input(form, setEdit, 'descricao', 'O que foi', 'Energia da bomba', { maxLength: 160 })}</label><label>Para quem (opcional){input(form, setEdit, 'quem', 'Para quem', '', { maxLength: 80, list: 'contas-quem' })}</label><label>Nota (opcional){input(form, setEdit, 'nota', 'Nota', '', { maxLength: 40 })}</label><label>Valor (R$){input(form, setEdit, 'valor', 'Valor', '0,00', { inputMode: 'decimal', maxLength: 16 })}</label>
        {(tried || error) && <p className="warn" role="alert">{tried || error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={() => setEdit(null)}>Cancelar</button></div></form></Modal>}
      {warn && <Modal title="Isto é diesel ou produto?" onClose={() => setWarn(null)}><p>{TWICE}</p><div className="choices"><button className="primary" onClick={() => setWarn(null)}>É, não vou lançar aqui</button><button onClick={() => { const f = warn; setWarn(null); save(f, true); }}>Não é, pode lançar</button></div></Modal>}
      {asking && <Confirm title="Excluir esta conta?" text={`${asking.descricao}, ${br(asking.data)}, ${money(asking.valor)}. Fica na auditoria.`} ok="Excluir" onYes={() => act(async () => { accountFail((await cloud!.rpc('conta_excluir', { p_id: asking.id })).error); onNote('Conta excluída.'); })} onClose={() => setAsking(null)} />}
    </div>
  );
}

/** Copia no Excel, cola aqui, confere e salva. Entram todas as marcadas, ou nenhuma. */
export function ImportAccounts({ place, name, known, onSaved, onNote, onClose }: { place: Place; name: string; /** As que já estão nesta pasta. */ known: Account[]; onSaved: () => Promise<void>; onNote: (t: string) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [cols, setCols] = useState<Col[] | null>(null), [flip, setFlip] = useState<Set<number>>(new Set()), { busy, error, act } = useAction(onSaved);
  const sheet = useMemo(() => readSheet(text), [text]), use = cols ?? sheet.cols, list = useMemo(() => draftsOf(sheet.rows, use, known), [sheet, use, known]);
  // vem marcada a que está certa. Repetida, e a que parece diesel ou produto, a pessoa decide
  const on = (i: number) => !list[i].bad && (list[i].again || list[i].warn ? flip.has(i) : !flip.has(i)), picked = list.filter((_, i) => on(i)), sum = picked.reduce((n, d) => n + d.valor, 0), bad = list.filter((d) => d.bad).length;
  const save = () => act(async () => { accountFail((await cloud!.rpc('contas_salvar', { p: picked.map(({ data, descricao, quem, nota, valor }) => ({ id: crypto.randomUUID(), ...place, data, descricao, quem, nota, valor })) })).error); onNote(`${picked.length} ${picked.length === 1 ? 'conta entrou' : 'contas entraram'}, somando ${money(sum)}.`); onClose(); });
  const pick = (i: number, c: Col) => setCols(use.map((x, k) => (k === i ? c : x === c ? '' : x)));
  return (
    <Modal wide title={`Importar do Excel, ${name}`} onClose={busy ? undefined : onClose}>
      <p>No Excel, selecione as linhas, copie com Ctrl+C e cole aqui com Ctrl+V. Precisa ter a data, o que foi e o valor.</p>
      <label>Linhas da planilha<textarea id="paste" rows={sheet.rows.length ? 3 : 8} value={text} autoFocus spellCheck={false} placeholder={'09/10/2026\tEnergia da bomba\tCPFL\t5521\t312,40'} onChange={(e) => { setText(e.target.value); setCols(null); setFlip(new Set()); }} /></label>
      {sheet.rows.length > 500 && <p className="warn">Cole até 500 linhas por vez.</p>}
      {sheet.rows.length > 0 && <>
        <div className="import-cols"><b>Confira o que é cada coluna</b>{use.map((c, i) => <label key={i}><small>{sheet.rows.find((r) => r[i])?.[i]?.slice(0, 22) || 'vazia'}</small><select aria-label={`Coluna ${i + 1}`} value={c} onChange={(e) => pick(i, e.target.value as Col)}><option value="">Não usar</option>{Object.entries(COLS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>)}</div>
        <div className="fs-grid import-grid"><table><thead><tr><th aria-label="Entra" /><th>Data</th><th>O que foi</th><th>Para quem</th><th>Nota</th><th className="r">Valor</th><th>Aviso</th></tr></thead>
          <tbody>{list.map((d, i) => <tr key={i} className={d.bad ? 'bad' : on(i) ? '' : 'off'}><td><input type="checkbox" aria-label={`Entra: ${d.descricao}`} checked={on(i)} disabled={!!d.bad} onChange={() => setFlip((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} /></td><td>{d.data && br(d.data)}</td><td>{d.descricao}</td><td>{d.quem}</td><td>{d.nota}</td><td className="r">{d.valor > 0 ? cents(d.valor) : ''}</td><td>{d.bad ? `Falta ${d.bad}` : d.again ? 'Já está lançada' : d.warn ? 'Diesel ou produto?' : ''}</td></tr>)}</tbody></table></div>
        <p className="import-sum" role="status"><b>{picked.length} {picked.length === 1 ? 'conta' : 'contas'}, {money(sum)}</b>{bad > 0 && `. ${bad} ${bad === 1 ? 'linha não entra' : 'linhas não entram'}, por falta de dado`}{list.some((d) => d.warn) && `. ${TWICE}`}</p></>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="rep-row"><button className="primary" disabled={busy || !picked.length || picked.length > 500} onClick={save}><Icon name="check" />{busy ? 'Salvando' : picked.length ? `Salvar ${picked.length} ${picked.length === 1 ? 'conta' : 'contas'}` : 'Salvar'}</button><button disabled={busy} onClick={onClose}>Cancelar</button></div>
    </Modal>
  );
}
