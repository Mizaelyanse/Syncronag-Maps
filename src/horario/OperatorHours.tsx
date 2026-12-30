import { useEffect, useState } from 'react';
import { Modal } from '../Access';
import { read, write } from '../storage';
import { titleOf, type Service } from '../servico/store';
import type { Field } from '../types';
import { farmNow, notStarted, outside, pastEnd, reminders, short, type Hours } from './rules';
import type { Change, HoursKit } from './store';
import { setReminders } from '../servico/phone';

type Later = (key: string, name: string, args: Record<string, unknown>) => Promise<unknown> | void;
const SAID = (user: string) => `syncronag-maps:horario-dito:${user}`;
/** O que ele já respondeu hoje, para não perguntar de novo. */
function useSaid(user: string) {
  const day = farmNow().day, [all, setAll] = useState<string[]>(() => { const v = read(SAID(user)); return Array.isArray(v) ? v : []; });
  return { has: (k: string) => all.includes(`${day}:${k}`), days: all.filter((x) => x.endsWith(':inicio')).map((x) => x.slice(0, 10)), put: (k: string) => { const v = [...all.filter((x) => x.slice(0, 10) >= new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10)), `${day}:${k}`]; write(SAID(user), v); setAll(v); } };
}
export const hoursOfField = (kit: HoursKit, fields: Field[]) => (campo: string): Hours | undefined => { const f = fields.find((x) => x.id === campo); return f && kit.hours.find((h) => h.fazenda === f.farmId); };

/** Avisos do Cronograma na tela do operador. Nenhum impede de trabalhar, e sem horário preenchido nenhum aparece. */
export function OperatorHours({ me, kit, mine, fields, working, starting, old, later, onStarted, onStop, onTrouble }: { me: string; kit: HoursKit; mine: Service[]; fields: Field[]; working?: Service; /** Tocou em Iniciar: espera o ciente, se for fora do horário. */ starting: { s: Service; go: () => void } | null; /** Ficou aberto de outro dia. */ old?: Service; later: Later; onStarted: () => void; onStop: () => void; onTrouble: () => void }) {
  const said = useSaid(me), hours = hoursOfField(kit, fields), [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  const tell = (tipo: string, servico?: string) => { const id = crypto.randomUUID(); later(`hora:${id}`, 'horario_ciente', { p_id: id, p_servico: servico ?? null, p_tipo: tipo, p_em: new Date().toISOString() }); };
  const h = starting && hours(starting.s.campo), warn = !!starting && outside(h ?? undefined) && !said.has('fora');
  // dentro do horário, ou já ciente hoje: começa direto
  useEffect(() => { if (starting && !warn) { starting.go(); onStarted(); } }, [starting, warn]);
  const plan = JSON.stringify(reminders(hours, mine, old, new Date(), said.days));
  useEffect(() => { setReminders(JSON.parse(plan)); }, [plan]);
  const first = mine.find((s) => s.dia <= farmNow().day && hours(s.campo)), end = working && hours(working.campo);
  if (starting && warn && h) return <Modal title="Fora do horário" onClose={onStarted}>
    <p>O horário da propriedade é das {short(h.inicio)} às {short(h.saida)}{h.almoco && `, com almoço das ${short(h.almoco)} às ${short(h.volta)}`}. Pode trabalhar normalmente: só fica anotado.</p>
    <div className="choices"><button className="primary" onClick={() => { said.put('fora'); tell('fora', starting.s.id); starting.go(); onStarted(); }}>Estou ciente, começar</button><button onClick={onStarted}>Agora não</button></div>
  </Modal>;
  const got = kit.changes.find((c) => c.origem === 'chefia' && c.pessoa === me && c.situacao === 'aberta' && !said.has(`recebi:${c.id}`));
  if (got) return <Modal title="Mudaram o seu serviço"><p><b>{[got.o_que, got.onde].filter(Boolean).join(', ')}</b></p><p>{got.quem_nome} mandou{got.de && `, no lugar de ${got.de}`}. O serviço de antes continua na lista, com o que já foi feito.</p><div className="choices"><button className="primary" onClick={() => { said.put(`recebi:${got.id}`); later(`muda:${got.id}`, 'mudanca_recebi', { p_id: got.id, p_em: new Date().toISOString() }); if (working && got.servico === working.id) onStop(); }}>Recebi</button></div></Modal>;
  if (working && end && pastEnd(end) && !said.has('saida')) return <Modal title={`Já passou das ${short(end.saida)}`} onClose={() => said.put('saida')}><p>{titleOf(working)} continua gravando. O sistema não encerra sozinho.</p><div className="choices"><button className="primary" onClick={() => { said.put('saida'); tell('continua', working.id); }}>Vou continuar</button><button onClick={() => { said.put('saida'); onStop(); }}>Parar por hoje</button></div></Modal>;
  if (!working && !old && first && notStarted(hours(first.campo), mine) && !said.has('inicio')) return <Modal title="Você ainda não iniciou" onClose={() => said.put('inicio')}><p>Está com alguma ocorrência?</p><div className="choices"><button onClick={() => { said.put('inicio'); tell('esqueci', first.id); }}>Não, esqueci</button><button className="primary" onClick={() => { said.put('inicio'); tell('ocorrencia', first.id); onTrouble(); }}>Sim, aconteceu algo</button></div></Modal>;
  return null;
}

/** Respondeu que terminou, ou que parou, em outro dia: a que horas? Vem sugerido pelo último movimento. */
export function AskHour({ s, span, onSave, onSkip }: { s: Service; span: { dia: string; sistema_fim: string | null; comecou_em: string }; onSave: (iso: string) => void; onSkip: () => void }) {
  const local = (iso: string) => new Date(Date.parse(iso) - 3 * 36e5).toISOString().slice(11, 16), [t, setT] = useState(local(span.sistema_fim ?? s.mudou_em));
  return <Modal title="A que horas você parou?" onClose={onSkip}><p>{titleOf(s)}, {span.dia.split('-').reverse().slice(0, 2).join('/')}. O último movimento foi às {local(span.sistema_fim ?? s.mudou_em).replace(':', 'h')}.</p><label>Hora em que parou<input type="time" value={t} onChange={(e) => setT(e.target.value)} /></label><div className="choices"><button className="primary" disabled={!t} onClick={() => onSave(new Date(`${span.dia}T${t}:00-03:00`).toISOString())}>Confirmar</button><button onClick={onSkip}>Não lembro</button></div></Modal>;
}

/** O operador avisa e já vai trabalhar. Não espera autorização. */
export function ChangeForm({ s, fields, chiefs, onSend, onClose }: { s?: Service; fields: Field[]; chiefs: { id: string; nome: string }[]; onSend: (x: { quem: string | null; oque: string; campo: string | null; onde: string }) => void; onClose: () => void }) {
  const [quem, setQuem] = useState(''), [oque, setOque] = useState(''), [campo, setCampo] = useState(''), [onde, setOnde] = useState('');
  return <Modal title="Mudaram o seu serviço?" onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (oque.trim()) onSend({ quem: quem || null, oque: oque.trim(), campo: campo || null, onde: campo ? '' : onde.trim() }); }}>
    {s && <p>{titleOf(s)} fica na sua lista, com o que já foi feito.</p>}
    <label>Quem pediu<select value={quem} onChange={(e) => setQuem(e.target.value)}><option value="">A administração</option>{chiefs.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
    <label>Para fazer o quê<input required autoFocus maxLength={120} value={oque} placeholder="Roçada" onChange={(e) => setOque(e.target.value)} /></label>
    <label>Onde<select value={campo} onChange={(e) => setCampo(e.target.value)}><option value="">Outro lugar</option>{fields.map((f) => <option key={f.id} value={f.id}>Talhão {f.number}</option>)}</select></label>
    {!campo && <label>Qual lugar (opcional)<input maxLength={80} value={onde} placeholder="Sede" onChange={(e) => setOnde(e.target.value)} /></label>}
    <div className="choices"><button className="primary" disabled={!oque.trim()}>Avisar e começar</button><button type="button" onClick={onClose}>Voltar</button></div></form></Modal>;
}
const time = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** O histórico da própria pessoa, para sempre. */
export function MyChanges({ list, onEnd, onClose }: { list: Change[]; onEnd: (c: Change) => void; onClose: () => void }) {
  return <Modal title="Mudanças do meu serviço" onClose={onClose}>{list.length ? <ul className="os-list">{list.map((c) => <li key={c.id}><div><b>{[c.o_que, c.onde].filter(Boolean).join(', ')}</b><span>{time(c.em)}{c.ate && ` às ${time(c.ate).slice(-5)}`}. Pediu: {c.quem_nome}{c.de && `. No lugar de ${c.de}`}</span></div>{!c.ate && <button onClick={() => onEnd(c)}>Terminei</button>}</li>)}</ul> : <p className="empty">Nenhuma mudança registrada.</p>}<div className="row"><button onClick={onClose}>Fechar</button></div></Modal>;
}
