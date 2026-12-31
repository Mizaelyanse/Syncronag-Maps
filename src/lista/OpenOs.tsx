import { useState } from 'react';
import { Modal } from '../Access';
import { Icon } from '../Icon';
import { HAND, SERVICES } from '../os/store';
import { kindOf, type Kind } from '../servico/store';
import type { Field } from '../types';
import type { Support } from './store';

export type Opening = { /** Talhão, ou vazio quando é outro lugar. */ campo: string | null; local: string | null; oque: string; tipo: string; /** Hoje ou ontem. */ yesterday: boolean; /** Já fez: só registra. Senão, começa agora. */ done: boolean; /** Com máquina no talhão: o mapa pinta. */ paint: { kind: Kind; largura: number } | null };
const OFTEN = ['Conserto e manutenção', 'Limpeza', 'Roçada', 'Trato dos animais', 'Carga e descarga', 'Cerca e porteira'];

/** Surgiu outra coisa: o operador abre a própria OS. Três respostas e um toque. */
export function OpenOs({ fields, places, support, onOpen, onClose }: { fields: Field[]; /** Lugares que já apareceram em outras ordens. */ places: string[]; support: Support; onOpen: (o: Opening) => void; onClose: () => void }) {
  const [where, setWhere] = useState(''), [local, setLocal] = useState(''), [what, setWhat] = useState(''), [yesterday, setYesterday] = useState(false), [machine, setMachine] = useState(false), [tipo, setTipo] = useState(''), [tool, setTool] = useState(''), [tried, setTried] = useState(false);
  const other = where === 'outro', kind = SERVICES.find((g) => g.list.includes(tipo))?.kind, name = machine ? tipo : what.trim(), missing = !where || (other && !local.trim()) ? 'Diga onde é.' : !name ? (machine ? 'Escolha o serviço.' : 'Diga o que foi feito.') : '';
  const go = (done: boolean) => {
    setTried(true);
    if (missing) return;
    const paint = machine && !other && kind && kind !== 'outro' ? { kind: kind as Kind, largura: support.implementos.find((i) => i.id === tool)?.largura ?? kindOf(kind as Kind).width } : null;
    // o que tem nome certo no sistema guarda o nome certo; o resto vai com as palavras dele
    const known = machine ? tipo : [...HAND, ...SERVICES.flatMap((g) => g.list)].find((x) => x !== 'Outro serviço' && x.toLowerCase() === what.trim().toLowerCase());
    onOpen({ campo: other ? null : where, local: other ? local.trim() : null, oque: name.slice(0, 60), tipo: known ?? 'Outro serviço', yesterday, done, paint: done ? null : paint });
  };
  return (
    <Modal title="Abrir serviço" onClose={onClose}>
      <form className="tank-form open-os" onSubmit={(e) => { e.preventDefault(); go(true); }}>
        <label>Onde<select id="open-where" value={where} onChange={(e) => { setWhere(e.target.value); if (e.target.value === 'outro') setMachine(false); }}><option value="" disabled>Escolha</option><option value="outro">Outro lugar: curral, sede, estrada</option>{fields.map((f) => <option key={f.id} value={f.id}>Talhão {f.number}{f.name && `, ${f.name}`}</option>)}</select></label>
        {other && <><label>Qual lugar<input id="open-local" value={local} maxLength={60} autoComplete="off" placeholder="Curral de baixo" onChange={(e) => setLocal(e.target.value)} /></label>{places.length > 0 && <div className="chips">{places.slice(0, 6).map((p) => <button type="button" key={p} aria-pressed={local === p} onClick={() => setLocal(p)}>{p}</button>)}</div>}</>}
        {where && !other && <label className="check"><input type="checkbox" checked={machine} onChange={(e) => setMachine(e.target.checked)} />Com máquina no talhão, pintando o mapa</label>}
        {machine ? <><label>Serviço<select id="open-kind" value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="" disabled>Escolha</option>{SERVICES.filter((g) => g.kind !== 'outro').map((g) => <optgroup key={g.kind} label={g.name}>{g.list.map((x) => <option key={x}>{x}</option>)}</optgroup>)}</select></label>
          {support.implementos.length > 0 && <label>Implemento<select value={tool} onChange={(e) => setTool(e.target.value)}><option value="">Não está na lista</option>{support.implementos.map((i) => <option key={i.id} value={i.id}>{i.nome}, {i.largura.toLocaleString('pt-BR')} m</option>)}</select></label>}</>
          : <><label>O que foi feito, ou vai fazer<input id="open-what" value={what} maxLength={60} autoComplete="off" placeholder="Vaca atolada, tiramos com o trator" onChange={(e) => setWhat(e.target.value)} /></label><div className="chips">{OFTEN.map((x) => <button type="button" key={x} aria-pressed={what === x} onClick={() => setWhat(x)}>{x}</button>)}</div></>}
        <span className="os-label">Dia</span>
        <div className="switch" role="radiogroup" aria-label="Dia"><button type="button" role="radio" aria-checked={!yesterday} onClick={() => setYesterday(false)}>Hoje</button><button type="button" role="radio" aria-checked={yesterday} onClick={() => setYesterday(true)}>Ontem</button></div>
        {tried && missing && <p className="warn" role="alert">{missing}</p>}
        <div className="choices"><button className="primary"><Icon name="check" />Já fiz, registrar</button>{!yesterday && <button type="button" onClick={() => go(false)}><Icon name="play" />Começar agora</button>}<button type="button" onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
