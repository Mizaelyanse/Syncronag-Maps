import { useCallback, useEffect, useState } from 'react';
import { Modal } from './Access';
import { cloud } from './cloud';
import { whats } from './contact';
import { Failed } from './Failed';
import { amount, bytes, ITEM, KIND, level, overText, percent, share, until, type Excess, type Kept, type Line, type Usage } from './limits';
import type { User } from './session';
import { read, write } from './storage';

/** O uso da fazenda contra o contrato. Só o Escritório e a chefia pedem. */
export function useUsage(user: User | null) {
  const on = !!cloud && !!user && (user.papel === 'EDITOR' || user.papel === 'ADM'), key = on ? `syncronag-maps:uso:${user!.empresa}` : '';
  const [usage, setUsage] = useState<Usage | null>(() => { const v = key ? (read(key) as Usage | null) : null; return Array.isArray(v?.itens) ? v : null; }), [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!on) return;
    const { data, error } = await cloud!.rpc('meu_uso');
    setFailed(!!error);
    if (!error && Array.isArray((data as Usage | null)?.itens)) { setUsage(data as Usage); write(key, data); }
  }, [on, key]);
  useEffect(() => {
    if (!on) { setUsage(null); return; }
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 600000);
    // um laudo ou uma foto acabou de entrar
    addEventListener('syncronag:arquivo', load);
    return () => { clearInterval(t); removeEventListener('syncronag:arquivo', load); };
  }, [on, load]);
  return { on, usage, failed, load };
}
export type UsageKit = ReturnType<typeof useUsage>;

/** O reloginho: quanto do armazenamento já foi, na cor da situação. */
export function UsageRing({ usage, onClick, disabled }: { usage: Usage; onClick: () => void; disabled?: boolean }) {
  const line = usage.itens.find((i) => i.item === 'gb');
  if (!line?.teto) return null;
  const part = share(line), other = usage.excesso ? 'cheio' : usage.itens.some((i) => i.item !== 'gb' && i.teto && share(i) >= 0.8) ? 'perto' : '', r = 8.5, c = 2 * Math.PI * r;
  const text = `Armazenamento: ${amount('gb', line.uso)} de ${amount('gb', line.teto)}${usage.excesso ? '. A fazenda passou do contrato' : other ? '. Outro limite está perto' : ''}`;
  return <button className={`use-ring ${level(part)}`} disabled={disabled} title={text} aria-label={`${text}. Abrir o uso da fazenda`} onClick={onClick}>
    <svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r={r} /><circle className="on" cx="11" cy="11" r={r} strokeDasharray={`${Math.max(part > 0 ? 1.6 : 0, Math.min(1, part) * c)} ${c}`} /></svg>
    <span>{percent(part)}</span>{other && <i className={other} aria-hidden="true" />}
  </button>;
}
/** Uma barra por limite. Sem limite, só o número. */
export const UsageBars = ({ lines }: { lines: Line[] }) => <ul className="use-bars">{lines.filter((l) => l.teto || l.uso > 0).map((l) => <li key={l.item} className={l.teto ? level(share(l)) : 'free'}><b>{ITEM[l.item]}</b>{l.teto ? <i><u style={{ width: `${Math.min(100, Math.max(l.uso > 0 ? 1 : 0, share(l) * 100))}%` }} /></i> : <em>sem limite no contrato</em>}<span>{amount(l.item, l.uso)}{l.teto ? ` de ${amount(l.item, l.teto)}` : ''}</span></li>)}</ul>;
export const ExcessNote = ({ x, chief }: { x: Excess; chief?: boolean }) => <div className="use-over" role="alert"><b>{x.travado ? 'O sistema está só para consulta' : 'A fazenda passou do contrato'}</b><p>{overText(x.itens)}. {x.travado ? 'Tire o que passou, e tudo volta sozinho.' : `Prazo para ajustar: ${until(x.prazo)}.`}{chief && x.segurado ? ` ${x.segurado}.` : ''}</p></div>;

/** O que o Escritório e a chefia veem ao clicar no reloginho. */
export function UsagePanel({ kit, fieldName, onClose }: { kit: UsageKit; fieldName: (id: string) => string; onClose: () => void }) {
  const [all, setAll] = useState(false), u = kit.usage;
  useEffect(() => { kit.load(); }, []);
  const files = u?.arquivos ?? [], shown = all ? files : files.slice(0, 6), near = u?.itens.some((i) => i.teto && share(i) >= 0.8);
  return <Modal wide title="Uso da fazenda" onClose={onClose}>
    {!u ? (kit.failed ? <Failed onRetry={kit.load} /> : <p className="empty">Contando.</p>) : <div className="use-panel">
      {u.excesso && <ExcessNote x={u.excesso} />}
      <UsageBars lines={u.itens} />
      <h3>O que ocupa espaço</h3>
      {u.tipos.length ? <p className="use-kinds">{[...u.tipos].sort((a, b) => b.bytes - a.bytes).map((t) => <span key={t.tipo}>{t.n} {KIND[t.tipo][t.n === 1 ? 0 : 1]}: <b>{bytes(t.bytes)}</b></span>)}</p> : <p className="empty">Nenhum PDF nem foto ainda. Talhões, ordens e estoque não contam.</p>}
      {files.length > 0 && <><ul className="use-files">{shown.map((f: Kept) => <li key={`${f.tipo}${f.id}${f.bytes}`}><div><b>{f.nome || KIND[f.tipo][0]}</b><span>{[f.campo && fieldName(f.campo), f.em.slice(0, 10).split('-').reverse().join('/')].filter(Boolean).join(', ')}</span></div><em>{bytes(f.bytes)}</em></li>)}</ul>
        {files.length > 6 && !all && <button className="link" onClick={() => setAll(true)}>Ver os {files.length} maiores</button>}</>}
      <p className="hint">Para abrir espaço, exclua laudos antigos em Análise de solo. Fotos de anotação saem sozinhas depois de 6 meses. Talhões, ordens, estoque e pinturas não contam.</p>
      <div className="row"><a className={`button ${near || u.excesso ? 'primary' : ''}`} href={whats('Olá! Quero aumentar o limite do plano da nossa fazenda.')} target="_blank" rel="noreferrer">Pedir mais ao suporte</a><button onClick={onClose}>Fechar</button></div>
    </div>}
  </Modal>;
}
