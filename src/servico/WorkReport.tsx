import { orderParts } from '../os/orderRows';
import { PartsView } from '../os/OrderPaper';
import { seesCosts } from '../session';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Confirm, Modal, useAction } from '../Access';
import { formatHa } from '../geo';
import { isApp } from '../native';
import { clock, lost, motiveName, stoppedFor, type Occurrence } from '../ocorrencia/store';
import { beforeOf, hours, span, type Order } from '../os/store';
import { save } from '../sealPdf';
import type { User } from '../session';
import { PdfView } from '../solo/PdfView';
import { br } from '../solo/store';
import type { Crop } from '../types';
import { SITUATION, situationOf } from './situation';
import { call, colorOf, covers, daysOf, pct, titleOf, type Service, type Sketch } from './store';
import { readPaint } from './stroke';
import { build, hourText, loadWork, manyDays, without, type WorkData, type WorkReport } from './workReport';
import type { PaperInfo } from './workPdf';
import './report.css';

type P = [number, number];
const path = (r: P[], close = true) => (r.length ? `M${r.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}${close ? 'Z' : ''}` : '');
const km = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);

/** O talhão visto de cima, com o norte para cima. As cores vão no próprio desenho: é o mesmo que sai no papel. */
export function Plan({ sketch, color, report, picking, picked, onPick }: { sketch: Sketch; color: string; /** Com ele, o caminho por hora. Sem ele, a pintura. */ report?: WorkReport; /** Riscos para escolher, com o nome de cada um. */ picking?: { id: string; line: P[] }[]; picked?: string[]; onPick?: (id: string) => void }) {
  const all = sketch.field.flat(), w = Math.max(...all.map((p) => p[0])), h = Math.max(...all.map((p) => p[1])), pad = Math.max(w, h) * 0.03, unit = Math.max(w, h) / 320;
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="work-plan" width={Math.round(w + 2 * pad)} height={Math.round(h + 2 * pad)} viewBox={`${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`} role="img" aria-label={report ? 'O caminho do trator, por hora' : 'O que foi feito no talhão'}>
      <path d={sketch.field.map((r) => path(r)).join('')} fill="#8a6558" fillRule="evenodd" />
      <g fill={color} opacity={report || picking ? 0.22 : 1}>{sketch.shape.map((g, i) => <path key={i} d={g.map((r) => path(r)).join('')} fillRule="evenodd" />)}</g>
      {!!sketch.faint?.length && <g fill={color} opacity={report || picking ? 0.12 : 0.45}>{sketch.faint.map((g, i) => <path key={i} d={g.map((r) => path(r)).join('')} />)}</g>}
      <path d={sketch.field.map((r) => path(r)).join('')} fill="none" stroke="#1d1a17" strokeWidth={2 * unit} />
      {report && <>
        <path d={report.plain.map((l) => path(l, false)).join('')} fill="none" stroke="#f7f1e8" strokeWidth={1.6 * unit} strokeLinejoin="round" strokeLinecap="round" />
        {report.trips.map((t, i) => <path key={i} d={t.lines.map((l) => path(l, false)).join('')} fill="none" stroke={t.color} strokeWidth={1.9 * unit} strokeLinejoin="round" strokeLinecap="round" />)}
        {report.holes.filter((x) => x.kind === 'falha' && x.line.length).map((x, i) => <g key={i}><path d={path(x.line, false)} fill="none" stroke="#ffffff" strokeWidth={2 * unit} strokeDasharray={`${5 * unit} ${4 * unit}`} /><circle cx={x.line[0][0]} cy={x.line[0][1]} r={5 * unit} fill="none" stroke="#e2301c" strokeWidth={2 * unit} /></g>)}
      </>}
      {picking?.map((s) => { const on = picked!.includes(s.id), one = s.line.length < 2 ? [s.line[0], [s.line[0][0] + 0.5, s.line[0][1]] as P] : s.line; return <g key={s.id} onClick={() => onPick!(s.id)} style={{ cursor: 'pointer' }}><path d={path(one, false)} fill="none" stroke="transparent" strokeWidth={14 * unit} /><path d={path(one, false)} fill="none" stroke={on ? '#e2301c' : '#f7f1e8'} strokeWidth={(on ? 4 : 1.8) * unit} strokeLinejoin="round" strokeLinecap="round" /></g>; })}
    </svg>
  );
}

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="rep-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/** O relatório de um serviço, em duas folhas: o mapa pintado, e o caminho com a hora de cada trecho. */
export function WorkReportView({ user, service: s, order: o, place, crops, ready, troubles, own, onChanged, onSee, onClose }: { user: User; service: Service; order?: Order; place: string; crops: Crop[]; /** Suporte: o relatório que veio junto. */ ready?: WorkData & { area: Service['contorno'] }; /** O operador vendo a ordem dele: sai tudo, menos o custo. */ own?: boolean; /** As ocorrências da ordem. */ troubles?: Occurrence[]; onChanged?: () => Promise<unknown>; onSee?: (s: Service) => void; onClose: () => void }) {
  const [d, setD] = useState(ready ?? null), [failed, setFailed] = useState(''), [two, setTwo] = useState(true), [mode, setMode] = useState<'' | 'riscos' | 'sure' | 'original' | 'suporte'>(''), [picked, setPicked] = useState<string[]>([]), [text, setText] = useState(''), [note, setNote] = useState(''), [view, setView] = useState<Uint8Array | null>(null);
  const load = async () => { if (!ready) setD(await loadWork(s)); };
  useEffect(() => { load().catch((e) => setFailed((e as Error).message)); }, [s.id]);
  const { busy, error, act } = useAction(async () => {}), office = !!ready || user.papel === 'EDITOR' || user.papel === 'ADM', fixer = office && !!onChanged && s.status !== 'andando', color = colorOf(s, crops), feito = s.feito;
  const r = useMemo(() => (d ? build(d, d.area, feito, (x) => motiveName(x.motivo)) : null), [d, feito]), days = !!r && manyDays(r);
  const strokes = useMemo(() => (mode === 'riscos' || mode === 'sure') && d ? d.sheets.flatMap((x) => (readPaint(x.pintura).strokes as P[][]).map((line, i) => ({ id: `${x.por}|${i}`, line }))) : undefined, [mode, d]);
  const one = useRef<HTMLDivElement>(null), path2 = useRef<HTMLDivElement>(null);
  const bad = d?.troubles ?? [], lostMin = bad.reduce((n, x) => n + lost(x), 0), moved = o?.mudancas ?? [], timed = !!r?.trips.length;
  /** A folha da ordem: só Escritório e chefia, e nunca na folha que vai para o comprador. */
  const near = [...bad, ...(troubles ?? []).filter((x) => !bad.some((y) => y.id === x.id))], costs = seesCosts(user), full = office || !!own, parts = full && !ready && o ? orderParts(o, place, s, near, costs) : [], n = parts.length ? 1 : 0;
  const info: [string, string][] = !r ? [] : ([['Onde', place], ['Serviço', titleOf(s)], ['Quando', daysOf(s)], !parts.length && !!o && beforeOf(o).length > 0 && ['Operador anterior', beforeOf(o).join(', ')], covers(s) && ['Feito', pct(feito)], covers(s) && ['Área', formatHa(r.ha)], ['Distância', km(r.m)], r.min > 0 && ['Tempo andando', clock(r.min)], r.speed > 0 && ['Velocidade média', `${r.speed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h`], o && !o.aberta && hours(o) > 0 && ['Horas da OS', span(hours(o))], lostMin > 0 && ['Tempo parado', clock(lostMin)]] as ([string, string] | false | undefined)[]).filter((x): x is [string, string] => !!x);
  const extra: string[] = [...bad.map((x) => `Ocorrência: ${motiveName(x.motivo).toLowerCase()}${x.maquina_nome ? `, ${x.maquina_nome}` : ''}, ${new Date(x.inicio_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${x.parado ? `, ${stoppedFor(x)}` : ', sem parar'}`), ...moved.map((m) => `Mudou de dia: de ${br(m.de)} para ${br(m.para)}${m.motivo ? `, ${m.motivo.toLowerCase()}` : ''}`), ...(office && d?.fixed.length ? [`Risco errado apagado por ${d.fixed[0].quem ?? 'Escritório'} em ${new Date(d.fixed[0].em).toLocaleDateString('pt-BR')}. O original está guardado.`] : [])];
  const state = o && !o.aberta ? 'Finalizado' : SITUATION[situationOf(s)].name;
  const paper = async () => {
    const draw = (el: HTMLElement | null) => { const svg = el?.querySelector('svg'); return svg ? new XMLSerializer().serializeToString(svg) : null; };
    const p: PaperInfo = { company: user.empresa, companyName: user.empresaNome, by: user.nome, title: o ? `OS ${o.numero}` : titleOf(s), state, facts: info, extra: two && parts.length ? extra.filter((x) => /^(Ocorrência|Risco)/.test(x)) : extra, ...(two && parts.length && { parts, costs: costs && !!o?.ordens_custos }), map: draw(one.current)!, trail: two && full ? draw(path2.current) : null, report: r!, days, order: o && !o.aberta ? o.id : undefined };
    return (await import('./workPdf')).workPdf(p);
  };
  const file = `relatorio-${(o ? `os-${o.numero}` : titleOf(s)).normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}.pdf`;
  const pdf = () => act(async () => { const b = await paper(); if (isApp) setView(b); else save(b, file); });
  const print = () => {
    const tab = window.open('about:blank', '_blank');
    act(async () => { try { const url = URL.createObjectURL(new Blob([await paper() as BlobPart], { type: 'application/pdf' })); if (tab) tab.location.href = url; else throw new Error('O navegador bloqueou a janela. Use Baixar PDF.'); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { tab?.close(); throw e; } });
  };
  const fix = () => act(async () => { await call('pintura_corrigir', without({ ...s, contorno: d!.area }, d!, picked)); setPicked([]); setMode(''); await onChanged?.(); await load(); setNote('Risco apagado. O original está guardado: dá para voltar.'); });
  const back = () => act(async () => { await call('pintura_original', { p_servico: s.id }); setMode(''); await onChanged?.(); await load(); setNote('A pintura original voltou.'); });
  const send = () => act(async () => { await call('relato_mandar', { p_servico: s.id, p_texto: text }); setMode(''); setText(''); setNote('Enviado. O suporte recebeu o relatório com o seu recado.'); });

  if (mode === 'suporte') return (
    <Modal title="Mandar para o suporte" onClose={() => setMode('')}>
      <p>O relatório de {titleOf(s)}, {place.replace(/^T/, 't')}, vai junto, com a pintura e o caminho.</p>
      <label>O que aconteceu<textarea rows={4} maxLength={600} value={text} autoFocus placeholder="Exemplo: a faixa do lado direito ficou sem pintar" onChange={(e) => setText(e.target.value)} /></label>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Enviando' : 'Enviar'}</button><button disabled={busy} onClick={() => setMode('')}>Voltar</button></div>
    </Modal>
  );
  if (mode === 'riscos' && d) return (
    <Modal wide title="Apagar um risco errado" onClose={() => { setMode(''); setPicked([]); }}>
      <p>Toque no risco que não devia estar ali. Ele fica vermelho. O original continua guardado.</p>
      <div className="rep-pick"><Plan sketch={d.sketch} color={color} picking={strokes} picked={picked} onPick={(id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} /></div>
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="rep-row"><button className="danger" disabled={busy || !picked.length} onClick={() => setMode('sure')}>{picked.length > 1 ? `Apagar ${picked.length} riscos` : 'Apagar o risco'}</button><button onClick={() => { setMode(''); setPicked([]); }}>Cancelar</button></div>
    </Modal>
  );
  if (mode === 'sure' && d) { const next = without({ ...s, contorno: d.area }, d, picked).p_feito; return <Confirm title={picked.length > 1 ? `Apagar ${picked.length} riscos?` : 'Apagar este risco?'} text={`O serviço passa de ${pct(feito)} para ${pct(next)} feito. O original fica guardado e dá para voltar.${error ? ` ${error}` : ''}`} ok="Apagar" onYes={fix} onClose={() => setMode('riscos')} />; }
  if (mode === 'original') return <Confirm title="Voltar a pintura original?" text="Os riscos que foram apagados aparecem de novo, e a porcentagem volta ao que era." ok="Voltar o original" onYes={back} onClose={() => setMode('')} />;
  return (
    <Modal wide title={o ? `Relatório, OS ${o.numero}` : `Relatório, ${titleOf(s).toLowerCase()}`} onClose={onClose}>
      {failed ? <p className="warn" role="alert">{failed}</p> : !d || !r ? <p className="solo-soft">Abrindo o relatório.</p> : <>
        <div className="rep-sheets">
          {parts.length > 0 && <section aria-label="Folha da ordem" className="rep-order"><div className="rep-head"><h3>Ordem de serviço</h3><small>folha 1 de 3</small></div><div className="paper"><PartsView parts={parts} /></div></section>}
          <section aria-label="Folha 1"><div className="rep-head"><h3>Mapa pintado</h3><small>folha {1 + n}{full ? ` de ${2 + n}` : ''}</small></div>
            <div className="rep-two"><div ref={one}><Plan sketch={d.sketch} color={color} /></div><Facts rows={info} /></div>
            {extra.length > 0 && <ul className="rep-notes">{extra.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            <p className={`rep-state${o && !o.aberta ? ' ok' : ''}`}>{state}</p></section>
          <section aria-label={full ? 'Folha 2' : 'O caminho'}><div className="rep-head"><h3>O caminho do trator</h3><small>{full ? `folha ${2 + n} de ${2 + n}` : ''}</small></div>
            <div className="rep-two"><div ref={path2}><Plan sketch={d.sketch} color={color} report={r} /></div><div>
              {timed ? <>
                <ul className="rep-trips">{r.trips.slice(0, 14).map((t, i) => <li key={i}><i style={{ background: t.color }} />{hourText(t.a, t.b, days)}<span>{km(t.m)}</span></li>)}{r.trips.length > 14 && <li>e mais {r.trips.length - 14} trechos, no PDF</li>}{r.plainM > 0 && <li><i style={{ background: '#d9d0c3' }} />Sem hora guardada<span>{km(r.plainM)}</span></li>}</ul>
                <Facts rows={[['Precisão média', `${Math.round(r.acc)} m`], ['Pontos', r.points.toLocaleString('pt-BR')]]} />
                {r.holes.map((x, i) => <div key={i} className={`rep-hole ${x.kind}`}><b>{x.kind === 'falha' ? 'Sem gravar' : 'Parado'}: {clock(Math.max(1, Math.round((x.b - x.a) / 60)))}</b><span>{hourText(x.a, x.b, days)}</span><small>{x.why}</small></div>)}
              </> : <p className="solo-soft">{office ? 'Este serviço é de antes de o sistema guardar a hora. Aparece só o caminho.' : 'As linhas mostram por onde a máquina passou.'}</p>}
            </div></div>
            {r.holes.some((x) => x.kind === 'falha') && <p className="rep-key"><i />trecho sem gravação</p>}</section>
        </div>
        {note && <p className="done" role="status">{note}</p>}{error && <p className="warn" role="alert">{error}</p>}
        {full && <fieldset className="rep-choice"><legend>O que imprimir</legend><label className="check"><input type="radio" name="folhas" checked={!two} onChange={() => setTwo(false)} />Só o mapa pintado</label><label className="check"><input type="radio" name="folhas" checked={two} onChange={() => setTwo(true)} />{n ? 'Tudo: a ordem, o mapa e o caminho' : 'As duas folhas'}</label><small>{n ? 'A ordem e o caminho mostram nomes, ocorrências e onde a pessoa esteve.' : 'O caminho mostra onde a pessoa esteve.'} Para comprador ou parceiro, mande só o mapa pintado.</small></fieldset>}
        <div className="rep-row"><button className="primary" disabled={busy} onClick={pdf}>{busy ? 'Montando' : isApp ? 'Ver PDF' : 'Baixar PDF'}</button>{!isApp && <button disabled={busy} onClick={print}>Imprimir</button>}{onSee && <button onClick={() => onSee(s)}>Ver no mapa grande</button>}
          {office && !ready && <button onClick={() => setMode('suporte')}>Mandar para o suporte</button>}{fixer && <button onClick={() => { setNote(''); setMode('riscos'); }}>Apagar um risco errado</button>}{fixer && d.fixed.length > 0 && <button onClick={() => { setNote(''); setMode('original'); }}>Voltar o original</button>}<button onClick={onClose}>Fechar</button></div>
      </>}
      {view && <PdfView bytes={view} name="Relatório do serviço" onClose={() => setView(null)} />}
    </Modal>
  );
}
