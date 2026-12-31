import { useCallback, useEffect, useState } from 'react';
import { Modal, useAction, type Profile } from '../Access';
import { when } from '../auditLog';
import { cloud } from '../cloud';
import { save } from '../sealPdf';
import { access } from '../session';
import { Files } from './Files';
import { between, br, FREE, HOW, hours, number, rpc, TASK, today, type Card, type Task, type Visit } from './store';

const CLOCK = 'syncronag-maps:atendimento';
export type Going = { empresa: string; desde: number } | null;
/** Começar e Terminar durante a ligação. Continua contando se a página fechar. */
export function useClock() {
  const [going, setGoing] = useState<Going>(() => { try { return JSON.parse(localStorage.getItem(CLOCK) ?? 'null'); } catch { return null; } });
  const put = (g: Going) => { g ? localStorage.setItem(CLOCK, JSON.stringify(g)) : localStorage.removeItem(CLOCK); setGoing(g); };
  return { going, put };
}
export function Clock({ since }: { since: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000)); return <>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</>;
}
export type VisitStart = { empresa?: string; minutos?: number; assunto?: string; relato?: string; old?: Visit };

const local = (iso: string) => new Date(Date.parse(iso) - new Date(iso).getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
/** Uma ajuda, com o tempo. Menos de 30 segundos para registrar. */
export function VisitForm({ start, firms, cards, clock, onDone, onClose }: { start: VisitStart; firms: { codigo: string; nome: string }[]; cards: Record<string, Card>; clock: ReturnType<typeof useClock>; onDone: (note: string) => Promise<void>; onClose: () => void }) {
  const old = start.old, [id] = useState(() => old?.id ?? crypto.randomUUID()), [em, setEm] = useState(() => local(old?.em ?? new Date().toISOString()));
  const [empresa, setEmpresa] = useState(old?.empresa ?? start.empresa ?? ''), [como, setComo] = useState<Visit['como']>(old?.como ?? 'ligacao'), [min, setMin] = useState(old ? String(old.minutos) : start.minutos ? String(start.minutos) : ''), [what, setWhat] = useState(old?.assunto ?? start.assunto ?? ''), [inside, setInside] = useState(old?.interna ?? '');
  const [free, setFree] = useState<string | null>(old ? (old.conta ? '' : old.porque) : null), [ok, setOk] = useState(old?.acordo ?? ''), [why, setWhy] = useState(''), [saved, setSaved] = useState<number | null>(null), { busy, error, act } = useAction(async () => {});
  const card = cards[empresa], young = !!card?.inicio && between(card.inicio, em.slice(0, 10)) < 30, porque = free ?? (young ? 'Primeiros 30 dias' : ''), limit = card?.horas != null ? card.horas * 60 : null, used = (card?.usados ?? 0) - (old?.conta ? old.minutos : 0), past = limit !== null && !porque && !!min && used + +min > limit;
  if (saved !== null) return <Modal title={`${number(saved)} registrado`} onClose={onClose}><p>Quer anexar uma foto ou arquivo?</p><Files company={empresa} owner={id} kinds={[{ tipo: 'atendimento', label: 'Foto ou arquivo' }]} /><div className="row"><button className="primary" onClick={onClose}>Pronto</button></div></Modal>;
  return <Modal title={old ? `Corrigir ${number(old.numero)}` : 'Registrar atendimento'} onClose={busy ? undefined : onClose}>
    <form onSubmit={(e) => { e.preventDefault(); act(async () => {
      const n = await rpc<number>('atendimento_salvar', { p: { id, empresa, como, em: new Date(em).toISOString(), minutos: +min, assunto: what, interna: inside, conta: !porque, porque, acordo: ok, relato: start.relato ?? null, motivo: old ? why : null } });
      if (!old && clock.going?.empresa === empresa) clock.put(null);
      await onDone(old ? 'Atendimento corrigido.' : `${number(n)} registrado.`); old ? onClose() : setSaved(n);
    }); }}>
      <label>Cliente<select required value={empresa} disabled={!!old} onChange={(e) => setEmpresa(e.target.value)}><option value="">Escolha</option>{firms.map((f) => <option key={f.codigo} value={f.codigo}>{f.nome}</option>)}</select></label>
      <div className="cl-two">
        <label>Como foi<select value={como} onChange={(e) => setComo(e.target.value as Visit['como'])}>{Object.entries(HOW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Durou, em minutos<input required inputMode="numeric" value={min} placeholder="25" onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
      </div>
      {!old && !start.minutos && <button type="button" className="cl-clock" disabled={!empresa || !!clock.going} onClick={() => { clock.put({ empresa, desde: Date.now() }); onClose(); }}>{clock.going ? 'Já há um atendimento contando' : 'Começar a contar agora'}</button>}
      <label>O que foi feito (o cliente vê)<input required value={what} maxLength={200} placeholder="Ensinou a dividir o talhão" onChange={(e) => setWhat(e.target.value)} /></label>
      <label>Conta nas horas do plano?<select value={porque} onChange={(e) => setFree(e.target.value)}><option value="">Sim, conta</option>{FREE.map((f) => <option key={f} value={f}>Não: {f.toLowerCase()}</option>)}{porque && !FREE.includes(porque) && <option value={porque}>Não: {porque.toLowerCase()}</option>}</select></label>
      <label>Quando<input type="datetime-local" value={em} max={local(new Date().toISOString())} onChange={(e) => e.target.value && setEm(e.target.value)} /></label>
      <label>Anotação interna (o cliente não vê)<textarea rows={2} maxLength={1000} value={inside} onChange={(e) => setInside(e.target.value)} /></label>
      {limit !== null && <p>Horas do plano: usou {hours(used)} de {hours(limit)}.</p>}
      {past && <label>Passou das horas do plano. Quem da Diretoria deu o "de acordo"?<input required value={ok} maxLength={200} placeholder="Marcos, por mensagem, dia 12" onChange={(e) => setOk(e.target.value)} /></label>}
      {old && <label>Motivo da correção<input required value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} /></label>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  </Modal>;
}

const monthName = (m: string) => { const s = new Date(`${m}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
export const monthOf = (v: Visit) => local(v.em).slice(0, 7);
export const sumOf = (l: Visit[]) => ({ all: l.reduce((n, v) => n + v.minutos, 0), counted: l.reduce((n, v) => n + (v.conta ? v.minutos : 0), 0) });
/** O que vai para o cliente. Nunca a anotação interna. */
export function summaryText(m: string, l: Visit[], card: Card): string {
  const s = sumOf(l), rows = [...l].sort((a, b) => a.em.localeCompare(b.em)).map((v) => `${br(local(v.em))}: ${HOW[v.como]}, ${v.assunto}, ${hours(v.minutos)}${v.conta ? '' : `, não conta (${v.porque.toLowerCase()})`}`);
  const head = `Atendimentos de ${monthName(m).toLowerCase()}: ${l.length}. Gastou ${hours(s.counted)} das horas do plano.${card.horas != null ? ` No contrato: ${hours(card.usados)} de ${hours(card.horas * 60)}.` : ''}`;
  let text = head, left = rows.length;
  for (const r of rows) { if (text.length + r.length > 1850) break; text += `\n${r}`; left--; }
  return left ? `${text}\nE mais ${left}. O resumo completo está no PDF.` : text;
}
async function summaryPdf(name: string, m: string, l: Visit[], card: Card, since: string): Promise<Uint8Array> {
  const [{ jsPDF }, { autoTable }, { clean, png }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('../sealPdf')]), mark = await png('./icon.svg', 200);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), M = 16, s = sumOf(l), say = (t: string, x: number, y: number, size: number, bold = false, color = 40) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(color); doc.text(clean(t), x, y); };
  doc.setProperties({ title: `Atendimentos de ${monthName(m)}`, author: 'Syncronag Maps' });
  if (mark) doc.addImage(mark.data, 'PNG', M, 12, 13, 13);
  say('Resumo de atendimento', M + 17, 18, 16, true); say(`${name}. ${monthName(m)}.`, M + 17, 24, 10, false, 90);
  const facts: [string, string][] = [['Cliente desde', br(since)], ['Dias de contrato', card.inicio ? String(Math.max(0, between(card.inicio, today()))) : '-'], ['Dias com alguém usando', String(card.dias_uso)], ['Horas do plano', card.horas != null ? `${hours(card.usados)} de ${hours(card.horas * 60)}` : hours(card.usados)]];
  facts.forEach(([k, v], i) => { const x = M + i * 45; doc.setFillColor(247, 244, 239); doc.roundedRect(x, 31, 43, 17, 2, 2, 'F'); say(v, x + 3, 39, 12, true); say(k, x + 3, 44.5, 8, false, 110); });
  autoTable(doc, { startY: 54, margin: { left: M, right: M, bottom: 18 }, theme: 'grid', styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, lineColor: 215, textColor: 40, overflow: 'linebreak' }, headStyles: { fillColor: [44, 34, 28], textColor: 255 }, columnStyles: { 4: { halign: 'right' } }, rowPageBreak: 'avoid',
    head: [['Número', 'Dia', 'Como', 'O que foi feito', 'Tempo', 'Horas do plano']], body: [...l].sort((a, b) => a.em.localeCompare(b.em)).map((v) => [number(v.numero), br(local(v.em)), HOW[v.como], v.assunto, hours(v.minutos), v.conta ? 'conta' : `não conta: ${v.porque.toLowerCase()}`].map(clean)),
    foot: [['', '', '', 'Total', hours(s.all), `${hours(s.counted)} do plano`].map(clean)], footStyles: { fillColor: [240, 236, 230], textColor: 40, halign: 'left' }, showFoot: 'lastPage' });
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); say('Falha do sistema e resposta de até 5 minutos não gastam horas.', M, 287, 8, false, 120); say(`Página ${i} de ${n}`, 176, 287, 8, false, 120); }
  return new Uint8Array(doc.output('arraybuffer'));
}

export function useVisits(company: string) {
  const [list, setList] = useState<Visit[] | null>(null);
  const load = useCallback(async () => { const { data } = await cloud!.from('atendimentos').select('id,numero,empresa,como,em,minutos,assunto,interna,conta,porque,acordo,por_nome,correcoes').eq('empresa', company).order('em', { ascending: false }).limit(1000); if (data) setList(data as Visit[]); }, [company]);
  useEffect(() => { load(); }, [load]);
  return { list, load };
}
/** Os atendimentos de um cliente, mês a mês, e o resumo que vai para ele. */
export function Visits({ company, name, card, since, stamp, onEdit }: { company: string; name: string; card: Card; since: string; /** Muda quando um atendimento é salvo. */ stamp: number; onEdit: (v: Visit) => void }) {
  const { list, load } = useVisits(company), [month, setMonth] = useState(''), [open, setOpen] = useState<string | null>(null), [sending, setSending] = useState(false), [note, setNote] = useState(''), { busy, error, act } = useAction(async () => {});
  useEffect(() => { load(); }, [stamp]);
  if (!list) return null;
  const months = [...new Set([today().slice(0, 7), ...list.map(monthOf)])].sort().reverse(), m = month || (months.find((x) => list.some((v) => monthOf(v) === x)) ?? months[0]), mine = list.filter((v) => monthOf(v) === m), s = sumOf(mine);
  return <>
    <ul className="tiles"><li><div><dd>{br(since)}</dd><dt>cliente desde</dt></div></li><li><div><dd>{card.inicio ? Math.max(0, between(card.inicio, today())) : 0}</dd><dt>dias de contrato</dt></div></li><li><div><dd>{card.dias_uso}</dd><dt>dias com alguém usando</dt></div></li></ul>
    {card.horas != null && <div className="cl-hours"><p><b>Horas do plano: usou {hours(card.usados)} de {hours(card.horas * 60)}</b></p><progress max={card.horas * 60} value={Math.min(card.usados, card.horas * 60)} className={card.usados >= card.horas * 48 ? 'hot' : ''} /></div>}
    <div className="cl-line"><label className="cl-month">Mês<select value={m} onChange={(e) => { setMonth(e.target.value); setNote(''); }}>{months.map((x) => <option key={x} value={x}>{monthName(x)}</option>)}</select></label>
      <button disabled={busy || !mine.length} onClick={() => act(async () => save(await summaryPdf(name, m, mine, card, since), `atendimentos-${company}-${m}.pdf`))}>Gerar resumo do mês em PDF</button><button disabled={busy || !mine.length} onClick={() => setSending(true)}>Mandar para o cliente</button></div>
    {error && <p className="warn" role="alert">{error}</p>}{note && <p className="done" role="status">{note}</p>}
    {mine.length ? <ul className="cl-rows">{mine.map((v) => <li key={v.id}><div><b>{number(v.numero)}, {br(local(v.em))}</b><p>{HOW[v.como]}: {v.assunto}</p><span>{hours(v.minutos)}, {v.conta ? 'conta' : `não conta: ${v.porque.toLowerCase()}`}. Por {v.por_nome}{v.acordo && `. De acordo: ${v.acordo}`}</span>{v.interna && <span>Interno: {v.interna}</span>}
      {v.correcoes.length > 0 && <><button className="link" onClick={() => setOpen(open === v.id ? null : v.id)}>{v.correcoes.length === 1 ? 'Corrigido 1 vez' : `Corrigido ${v.correcoes.length} vezes`}</button>{open === v.id && v.correcoes.map((k, i) => <span key={i}>{when(k.em)}, {k.por}: {k.motivo}. Antes: {k.antes.assunto}, {hours(k.antes.minutos)}, {k.antes.conta ? 'contava' : 'não contava'}</span>)}</>}</div><div className="cl-acts"><button onClick={() => onEdit(v)}>Corrigir</button></div></li>)}</ul> : <p className="empty">Nenhum atendimento neste mês.</p>}
    {mine.length > 0 && <p className="cl-sum">Total do mês: {hours(s.all)}, sendo {hours(s.counted)} das horas do plano.</p>}
    {sending && <Modal title="Mandar o resumo para o cliente?" onClose={() => setSending(false)}><p>Chega no sininho da Diretoria e da Coordenadoria. O operador não vê.</p><pre className="cl-preview">{summaryText(m, mine, card)}</pre>{error && <p className="warn" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy} onClick={() => act(async () => { await access({ acao: 'enviar_aviso', empresa: company, titulo: `Resumo de atendimento, ${monthName(m).toLowerCase()}`, texto: summaryText(m, mine, card), para: 'ADM', categoria: 'geral' }); setSending(false); setNote('Resumo enviado.'); })}>Mandar</button><button onClick={() => setSending(false)}>Cancelar</button></div></Modal>}
  </>;
}

/** Tarefas: ligar, visitar, mandar contrato. */
export function Tasks({ list, names, team, me, onOpen, reload }: { list: Task[]; names?: Record<string, string>; team: Profile[]; me: string; onOpen?: (codigo: string) => void; reload: () => Promise<void> }) {
  const { busy, error, act } = useAction(reload), now = today();
  return <>{error && <p className="warn" role="alert">{error}</p>}<ul className="cl-rows">{list.map((t) => <li key={t.id} className={t.para < now ? 'late' : ''}><div><b>{t.texto}</b><span>{names && <><button className="link" onClick={() => onOpen!(t.empresa)}>{names[t.empresa] ?? t.empresa}</button>. </>}{TASK[t.tipo]}, {t.para === now ? 'hoje' : t.para < now ? `era para ${br(t.para)}` : `para ${br(t.para)}`}{t.responsavel && `. ${t.responsavel === me ? 'Sua' : team.find((p) => p.id === t.responsavel)?.nome ?? ''}`}</span></div><div className="cl-acts"><button disabled={busy} onClick={() => act(async () => { await rpc('tarefa_feita', { p_id: t.id, p_sim: true }); }, 'Tarefa feita.')}>Feita</button></div></li>)}</ul></>;
}
export function TaskForm({ company, team, onDone }: { company: string; team: Profile[]; onDone: () => Promise<void> }) {
  const blank = { tipo: 'ligar', texto: '', para: today(), responsavel: '' }, [d, setD] = useState(blank), { busy, error, act } = useAction(onDone);
  return <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => { await rpc('tarefa_salvar', { p: { ...d, id: crypto.randomUUID(), empresa: company, texto: d.texto.trim() || TASK[d.tipo as 'ligar'] } }); setD(blank); }, 'Tarefa criada.'); }}>
    <label>Tarefa<select value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}>{Object.entries(TASK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Para quando<input type="date" required value={d.para} onChange={(e) => setD({ ...d, para: e.target.value })} /></label>
    <label>O que fazer<input value={d.texto} maxLength={300} placeholder="Confirmar a visita" onChange={(e) => setD({ ...d, texto: e.target.value })} /></label>
    <label>Quem<select value={d.responsavel} onChange={(e) => setD({ ...d, responsavel: e.target.value })}><option value="">Qualquer pessoa da equipe</option>{team.filter((p) => p.ativo).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
    {error && <p className="warn full" role="alert">{error}</p>}<div className="row"><button className="primary" disabled={busy}>Criar tarefa</button></div>
  </form>;
}
