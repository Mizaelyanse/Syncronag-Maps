import { useState } from 'react';
import { Modal } from '../Access';
import { Icon } from '../Icon';
import { MOTIVES, motiveName, type Motive, type Occurrence, type Phone } from './store';

export const MotiveArt = ({ id, size = 34 }: { id: Motive; size?: number }) => <svg className="motive-art" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={MOTIVES.find((m) => m.id === id)?.art} /></svg>;
export type NewOccurrence = { motivo: Motive; seria: boolean; parado: boolean; maquina: string | null; texto: string | null };
const hour = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Três toques: o que houve, está parado?, enviar. Máquina, serviço e hora já vêm preenchidos. Abrir sem querer não envia nada. */
export function OpenOccurrence({ about, machines, machine, phones, onSend, onClose }: { /** "Trincha, CA20". Vazio fora de um serviço. */ about: string; machines: { id: string; nome: string }[]; /** A do serviço. */ machine: string | null; phones: Phone[]; onSend: (o: NewOccurrence) => void; onClose: () => void }) {
  const [motivo, setMotivo] = useState<Motive | null>(null), [mach, setMach] = useState(machine ?? ''), [seria, setSeria] = useState<boolean | null>(null), [texto, setTexto] = useState(''), [at] = useState(() => new Date().toISOString());
  const send = (parado: boolean) => onSend({ motivo: motivo!, seria: seria === true, parado, maquina: mach || null, texto: texto.trim() || null });
  if (!motivo) return (
    <Modal title="O que houve?" onClose={onClose}>
      <p>{[machines.find((m) => m.id === mach)?.nome, about, hour(at)].filter(Boolean).join(', ')}</p>
      <div className="motives">{MOTIVES.map((m) => <button key={m.id} className={m.id === 'acidente' ? 'grave' : undefined} onClick={() => setMotivo(m.id)}><MotiveArt id={m.id} />{m.name}</button>)}</div>
      <div className="row"><button onClick={onClose}>Não foi nada</button></div>
    </Modal>
  );
  if (motivo === 'acidente') return (
    <Modal title="Acidente" onClose={() => setMotivo(null)}>
      <p><b>Alguém se machucou? Ligue primeiro.</b></p>
      <div className="calls"><a className="button grave" href="tel:192"><Icon name="phone" /><span>192<small>SAMU, ambulância</small></span></a><a className="button grave" href="tel:193"><Icon name="phone" /><span>193<small>Bombeiros</small></span></a>{phones.map((p) => <a key={p.telefone} className="button" href={`tel:${p.telefone}`}><Icon name="phone" /><span>{p.nome}<small>{p.funcao === 'EDITOR' ? 'Escritório' : 'Chefia'}</small></span></a>)}</div>
      {!phones.length && <p className="solo-soft">O telefone da chefia aparece aqui quando estiver no cadastro das pessoas.</p>}
      <label>O que aconteceu (opcional)<textarea rows={2} maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
      <div className="choices"><button className="primary" onClick={() => send(true)}>Avisar a fazenda agora</button><button onClick={() => setMotivo(null)}>Voltar</button></div>
      <p className="solo-soft">Só a chefia encerra um acidente.</p>
    </Modal>
  );
  return (
    <Modal title={motiveName(motivo)} onClose={() => setMotivo(null)}>
      <p>{[about, `às ${hour(at)}`].filter(Boolean).join(', ')}</p>
      {machines.length > 0 && <label>Máquina<select value={mach} onChange={(e) => setMach(e.target.value)}><option value="">Nenhuma</option>{machines.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>}
      {motivo === 'quebrou' && <><span className="os-label">É coisa séria, como motor ou câmbio?</span><div className="switch" role="radiogroup" aria-label="É coisa séria?"><button role="radio" aria-checked={seria !== true} onClick={() => setSeria(false)}>Não</button><button role="radio" aria-checked={seria === true} onClick={() => setSeria(true)}>Sim, é séria</button></div></>}
      {motivo === 'outro' && <label>O que houve<input value={texto} maxLength={300} placeholder="Atolou na baixada" onChange={(e) => setTexto(e.target.value)} /></label>}
      <span className="os-label">Você está parado?</span>
      <div className="choices"><button className="primary" onClick={() => send(true)}>Sim, parei</button><button onClick={() => send(false)}>Não, continuo trabalhando</button><button onClick={() => setMotivo(null)}>Voltar</button></div>
    </Modal>
  );
}

/** A ocorrência aberta fica à vista até ele dizer que resolveu. */
export function MyOccurrence({ o, old, machines, canResume, onDone, onSwap }: { o: Occurrence; /** Ficou aberta de outro dia. */ old: boolean; machines: { id: string; nome: string }[]; /** Havia um serviço quando parou. */ canResume: boolean; onDone: (back: boolean) => void; onSwap: (machine: string) => void }) {
  const [open, setOpen] = useState(old), [swap, setSwap] = useState(false), since = `${old ? `${new Date(o.inicio_em).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ` : ''}${hour(o.inicio_em)}`, others = machines.filter((m) => m.id !== o.maquina);
  const accident = o.gravidade === 'acidente';
  return <>
    <button className="oc-bar" onClick={() => setOpen(true)}><MotiveArt id={o.motivo} size={24} /><span><b>{motiveName(o.motivo)}</b>desde {since}</span><em>{accident ? 'Ver' : 'Resolver'}</em></button>
    {open && !swap && <Modal title={old ? 'Já resolveu?' : `${o.maquina_nome || motiveName(o.motivo)}${o.parado ? ' parado' : ''}`} onClose={() => setOpen(false)}>
      <p>{motiveName(o.motivo)}, desde {since}. {accident ? 'O Escritório e a chefia foram avisados. Só a chefia encerra.' : 'O Escritório e a chefia foram avisados.'}</p>
      <div className="choices">{!accident && <>{canResume && <button className="primary" onClick={() => { setOpen(false); onDone(true); }}>Resolvido, voltei</button>}<button className={canResume ? undefined : 'primary'} onClick={() => { setOpen(false); onDone(false); }}>{canResume ? 'Resolvido, continuo depois' : 'Resolvido'}</button>{canResume && others.length > 0 && <button onClick={() => setSwap(true)}>Continuar com outro trator</button>}</>}<button onClick={() => setOpen(false)}>{accident ? 'Fechar' : 'Ainda não'}</button></div>
    </Modal>}
    {swap && <Modal title="Continuar com qual trator?" onClose={() => setSwap(false)}><p>O tempo passa a contar na máquina certa.</p><div className="choices">{others.map((m) => <button key={m.id} onClick={() => { setSwap(false); setOpen(false); onSwap(m.id); }}>{m.nome}</button>)}<button onClick={() => setSwap(false)}>Voltar</button></div></Modal>}
  </>;
}
