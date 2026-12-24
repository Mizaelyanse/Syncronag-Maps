import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { formatHa, hectares } from '../geo';
import { Icon } from '../Icon';
import type { Data, Field } from '../types';
import { isTop, lime, status, TARGET_V } from './interpret';
import { complete, type Key, type Report } from './parse';
import { PdfView } from './PdfView';
import { FieldSelect, Review } from './Review';
import { History } from './History';
import { LayerView, Notice, Pies, ToDo, Verdict } from './SoilView';
import { br, check, latest, num, type Latest, type ReportRow, type SoilRow, type Treatment } from './store';
import './solo.css';

type File_ = { name: string; bytes: Uint8Array };
const MAX = 5 * 1024 * 1024;

function Lime({ current, ha }: { current: Latest; ha: number }) {
  const [target, setTarget] = useState(String(TARGET_V)), [prnt, setPrnt] = useState('80');
  if (!isTop(current.main)) return null;
  const n = (s: string) => +s.replace(',', '.'), t = lime(current.main.valores, n(target), n(prnt));
  if (t === null || Number.isNaN(t)) return null;
  return (
    <section>
      <h3>Conta do calcário</h3>
      <div className="solo-grid solo-lime">
        <label>Meta de V%<input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        <label>PRNT do calcário, em %<input inputMode="decimal" value={prnt} onChange={(e) => setPrnt(e.target.value)} /></label>
      </div>
      <p className="solo-result">{t < 0.05 ? <b>Não precisa de calcário para esta meta.</b> : <><b>{num(t, 1)} t por hectare</b>, cerca de {num(t * ha, 0)} t nos {formatHa(ha)} do talhão.</>}</p>
      <p className="solo-soft">A meta muda com a cultura e o manejo: 60% é só um ponto de partida. O PRNT vem na nota do calcário. Confirme com o agrônomo antes de comprar.</p>
    </section>
  );
}

const TREND: [Key, string][] = [['ph', 'pH'], ['v', 'V%'], ['p', 'Fósforo'], ['k', 'Potássio'], ['ca', 'Cálcio'], ['mg', 'Magnésio'], ['mo', 'Matéria orgânica']];
function Trend({ current }: { current: Latest }) {
  const old = current.before?.layers.find(isTop);
  if (!old || !isTop(current.main)) return null;
  const a = complete(old.valores), b = complete(current.main.valores), rows = TREND.filter(([k]) => a[k] !== undefined && b[k] !== undefined);
  if (!rows.length) return null;
  return (
    <section>
      <h3>O que mudou desde a anterior</h3>
      <table className="solo-trend"><thead><tr><th>Camada de cima</th><th>{br(current.before!.data)}</th><th>{br(current.data)}</th><th /></tr></thead>
        <tbody>{rows.map(([k, name]) => <tr key={k}><td>{name}</td><td>{num(a[k]!)}</td><td>{num(b[k]!)}</td><td>{Math.abs(b[k]! - a[k]!) < Math.abs(a[k]!) * 0.03 ? 'igual' : b[k]! > a[k]! ? 'subiu' : 'caiu'}</td></tr>)}</tbody></table>
      <p className="solo-soft">Laboratórios e profundidades diferentes também mudam os números.</p>
    </section>
  );
}

/** Aba própria do plugin Análise de solo. Só o administrador entra; quem garante isso é o banco. */
export function SoilPage({ data, rows, treatments, reload, first, onShow, onClose }: { data: Data; rows: SoilRow[]; treatments: Treatment[]; reload: () => Promise<void>; /** Talhão que já abre. */ first?: string; onShow: (field: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null), body = useRef<HTMLDivElement>(null);
  const [reports, setReports] = useState<ReportRow[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState<string | null>(first ?? null);
  /** Análise antiga aberta pelo histórico. Vazio é a mais nova. */
  const [when, setWhen] = useState<string>();
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<{ file: File_; report: Report } | null>(null);
  const [pdf, setPdf] = useState<File_ | null>(null);
  const [removing, setRemoving] = useState<ReportRow | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await cloud!.from('solo_laudos').select('id,laboratorio,numero,data,arquivo,por_nome').order('data', { ascending: false }).order('criado_em', { ascending: false });
    setOffline(!!error);
    if (data) setReports(data as ReportRow[]);
    await reload();
  }, [reload]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); load(); }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [open, draft]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setNote('');
    if (f.size > MAX) return setNote('Este PDF passa de 5 MB. Peça ao laboratório uma versão menor.');
    setReading(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF')) return setNote('Este arquivo não é um PDF.');
      const { readPdf } = await import('./pdf');
      setDraft({ file: { name: f.name, bytes }, report: await readPdf(bytes) });
    } catch (e: any) {
      setNote(e?.name === 'PasswordException' ? 'Este PDF tem senha. Peça ao laboratório uma versão sem senha.' : 'Não consegui abrir este PDF. Verifique a internet e o arquivo.');
    } finally { setReading(false); }
  }

  const openPdf = (r: ReportRow) => act(async () => {
    const { data, error } = await cloud!.from('solo_arquivos').select('pdf').eq('laudo', r.id).maybeSingle();
    if (error || !data) throw new Error('Não consegui buscar o PDF. Verifique a internet.');
    const hex = (data.pdf as string).replace(/^\\x/, ''), bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    setPdf({ name: r.arquivo, bytes });
  });

  const back = () => { if (draft) setLeaving(true); else if (open) show(null); else onClose(); };
  const field = open ? data.fields.find((f) => f.id === open) : undefined, current = open ? latest(rows, open, when) : null, dates = open ? [...new Set(rows.filter((x) => x.campo === open).map((x) => x.data))].sort().reverse() : [];
  const show = (id: string | null, date?: string) => { setOpen(id); setWhen(date); body.current?.scrollTo(0, 0); };
  const linked = data.fields.map((f) => ({ f, l: latest(rows, f.id) })).filter((x): x is { f: Field; l: Latest } => !!x.l).sort((a, b) => a.f.number.localeCompare(b.f.number, 'pt-BR', { numeric: true }));
  const lost = rows.filter((r) => !data.fields.some((f) => f.id === r.campo)), lostWork = treatments.filter((t) => !data.fields.some((f) => f.id === t.campo));
  const farmOf = (f: Field) => (data.farms.length > 1 ? data.farms.find((x) => x.id === f.farmId)?.name : '');

  return (
    <dialog ref={ref} className="solo-page" onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); back(); }} onClose={(e) => { if (e.target === ref.current) onClose(); }}>
      <header><button onClick={back}><Icon name="back" />{open || draft ? 'Voltar' : 'Mapa'}</button><Icon name="soil" /><h1>Análise de solo</h1></header>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="solo-body" ref={body}><div className="solo-width">
        {draft ? (
          <Review data={data} first={open ?? undefined} report={draft.report} file={draft.file} onView={() => setPdf(draft.file)} onCancel={() => setLeaving(true)} onSaved={async (campo) => { await load(); setDraft(null); show(campo); }} />
        ) : field ? <>
          <div className="solo-title"><div><h2>Talhão {field.number}{field.name && `, ${field.name}`}</h2><p className="solo-soft">{[formatHa(hectares(field.geometry)), current?.main.cultura, farmOf(field)].filter(Boolean).join(', ')}</p></div>
            <div className="acts"><button className="primary" disabled={reading} onClick={() => input.current?.click()}>{reading ? 'Lendo o PDF' : current ? 'Adicionar outra análise' : 'Adicionar análise'}</button><button onClick={() => onShow(field.id)}><Icon name="pin" />Ver no mapa</button></div></div>
          {note && <p className="warn" role="alert">{note}</p>}
          {dates.length > 1 && <div className="chips solo-dates" role="group" aria-label="Análises deste talhão">{dates.map((d, i) => <button key={d} aria-pressed={d === current?.data} onClick={() => setWhen(i ? d : undefined)}>{br(d)}{i === 0 && ', atual'}</button>)}</div>}
          {current && <>
            <Verdict current={current} />
            <Pies current={current} />
          </>}
          <div className="solo-columns">
            <div>
              {current ? <details className="solo-numbers"><summary>Ver número por número</summary>{current.layers.map((l) => <LayerView key={l.id} layer={l} />)}</details> : <p className="solo-soft">Este talhão ainda não tem análise de solo.</p>}
              <History campo={field.id} title={`talhão ${field.number}`} ha={hectares(field.geometry)} rows={rows} treatments={treatments} canLog reload={reload} onAnalysis={(d) => show(field.id, d === dates[0] ? undefined : d)} />
            </div>
            {current && <div>
              <section><h3>O que fazer</h3><ToDo current={current} /></section>
              <Lime key={current.main.id} current={current} ha={hectares(field.geometry)} />
              <Trend current={current} />
              <Notice />
            </div>}
          </div>
        </> : <>
          <div className="solo-send">
            <div><h2>Envie o laudo do laboratório</h2><p>O sistema lê o PDF aqui mesmo, explica cada número e guarda no talhão que você escolher.</p></div>
            <button className="primary" disabled={reading || !data.fields.length} onClick={() => input.current?.click()}>{reading ? 'Lendo o PDF' : 'Enviar laudo em PDF'}</button>
          </div>
          {!data.fields.length && <p className="warn">Antes, o Editor precisa desenhar os talhões: cada análise fica ligada a um deles.</p>}
          {note && <p className="warn" role="alert">{note}</p>}
          {error && <p className="warn" role="alert">{error}</p>}
          {lostWork.length > 0 && <section><h2>Tratos sem talhão</h2><p className="solo-soft">O talhão destes registros foi excluído ou dividido. Escolha outro para não perder o histórico.</p>
            <ul className="solo-list">{lostWork.map((t) => <li key={t.id}><div><b>{t.tipo}</b><span>{br(t.data)}{t.produto && `, ${t.produto}`}</span></div><FieldSelect data={data} value="" label="Novo talhão" onChange={(c) => act(async () => check((await cloud!.from('solo_tratos').update({ campo: c }).eq('id', t.id)).error))} /></li>)}</ul></section>}
          {lost.length > 0 && <section><h2>Sem talhão</h2><p className="solo-soft">O talhão destas amostras foi excluído ou dividido. Escolha outro para voltarem a aparecer no mapa.</p>
            <ul className="solo-list">{lost.map((r) => <li key={r.id}><div><b>{r.descricao || 'Amostra'}</b><span>{br(r.data)}, de {r.de} a {r.ate} cm</span></div><FieldSelect data={data} value="" label="Novo talhão" onChange={(c) => act(async () => check((await cloud!.rpc('solo_vincular', { p_amostra: r.id, p_campo: c })).error))} /></li>)}</ul></section>}
          <section><h2>Talhões analisados</h2>
            {linked.length ? <ul className="solo-fields">{linked.map(({ f, l }) => { const s = status(l.main); return (
              <li key={f.id}><button className={`v-${s.tone}`} onClick={() => show(f.id)}><b>Talhão {f.number}</b><em>{s.title}</em><span>{s.text}</span><small>{[br(l.data), farmOf(f)].filter(Boolean).join(', ')}</small></button></li>); })}</ul>
              : <p className="solo-soft">Nenhum ainda. Envie o primeiro laudo.</p>}
            {data.fields.length > 0 && <label className="solo-other">Abrir o histórico de um talhão<FieldSelect data={data} value="" label="Abrir o histórico de um talhão" onChange={(id) => show(id)} /></label>}</section>
          <section><h2>Laudos enviados</h2>
            {offline ? <p className="warn">Não consegui carregar os laudos. Verifique a internet.</p> : reports?.length ? <ul className="solo-list">{reports.map((r) => (
              <li key={r.id}><div><b>{r.laboratorio || 'Laudo'}{r.numero && ` nº ${r.numero}`}</b><span>{br(r.data)}, enviado por {r.por_nome}</span></div><div className="acts"><button disabled={busy} onClick={() => openPdf(r)}>Ver PDF</button><button className="danger" disabled={busy} onClick={() => setRemoving(r)}>Excluir</button></div></li>))}</ul>
              : <p className="solo-soft">{reports ? 'Nenhum laudo.' : 'Carregando.'}</p>}</section>
        </>}
      </div></div>
      {pdf && <PdfView bytes={pdf.bytes} name={pdf.name} onClose={() => setPdf(null)} />}
      {removing && <Modal title="Excluir este laudo?" onClose={() => setRemoving(null)}><p>O PDF e os resultados saem da ficha dos talhões. Não dá para desfazer.</p>
        <div className="row"><button className="danger" onClick={() => { const r = removing; setRemoving(null); act(async () => check((await cloud!.from('solo_laudos').delete().eq('id', r.id)).error)); }}>Excluir laudo</button><button onClick={() => setRemoving(null)}>Cancelar</button></div></Modal>}
      {leaving && <Modal title="Sair sem salvar?" onClose={() => setLeaving(false)}><p>O que você conferiu deste laudo será perdido.</p>
        <div className="row"><button className="primary" onClick={() => setLeaving(false)}>Continuar conferindo</button><button onClick={() => { setLeaving(false); setDraft(null); }}>Sair sem salvar</button></div></Modal>}
    </dialog>
  );
}
