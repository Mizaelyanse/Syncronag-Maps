import { useCallback, useEffect, useState } from 'react';
import { Modal, useAction } from '../Access';
import { bytes, custom, ITEM, level, limitsOf, overText, share, suggest, until, type Item, type Limits, type Usage } from '../limits';
import { UsageBars } from '../UsagePanel';
import { rpc, sizesOf, sizeName, type Card, type Size } from './store';

const LABEL: [Item, string][] = [['area', 'Área (ha)'], ['cabecas', 'Cabeças'], ['pessoas', 'Pessoas'], ['gb', 'Espaço (GB)']];
type Draft = Partial<Record<Item, string>>;
const parse = (d: Draft): Limits => Object.fromEntries(Object.entries(d).flatMap(([k, v]) => (v?.trim() ? [[k, Number(v.replace(/\./g, '').replace(',', '.'))]] : []))) as Limits;
const show = (l: Limits): Draft => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, String(v).replace('.', ',')]));
/** Os números do contrato, com a sugestão do lado. Vazio: o do porte. */
export function LimitFields({ value, base, onChange, setor }: { value: Draft; base: Limits; onChange: (d: Draft) => void; setor: string }) {
  return <>{LABEL.filter(([k]) => (k !== 'area' || setor !== 'pecuaria') && (k !== 'cabecas' || setor !== 'lavoura')).map(([k, label]) => <label key={k}>{label}<input inputMode="decimal" value={value[k] ?? ''} placeholder={base[k] !== undefined ? String(base[k]).replace('.', ',') : 'sem limite'} onChange={(e) => onChange({ ...value, [k]: e.target.value.replace(k === 'gb' ? /[^\d,]/g : /\D/g, '').slice(0, 6) })} /></label>)}</>;
}
type Full = Usage & { definidos: Limits; bloqueia: boolean };
/** O contrato contra o uso de verdade, e onde se libera mais. */
export function ClientLimits({ company, name, card, sizes, dev, used }: { company: string; name: string; card: Card; sizes: Size[]; dev: boolean; used: string }) {
  const [u, setU] = useState<Full | null>(null), [editing, setEditing] = useState(false), [holding, setHolding] = useState(false);
  const load = useCallback(async () => { const v = await rpc<Full>('cliente_uso', { p_empresa: company }); if (Array.isArray(v?.itens)) setU(v); }, [company]);
  const { busy, error, act } = useAction(load);
  useEffect(() => { act(async () => {}); }, [load, card.porte]);
  const x = u?.excesso, near = u?.itens.filter((i) => i.teto && level(share(i)) === 'perto') ?? [];
  return <section className="cl-limits"><h3>Uso do contrato</h3>
    <p className="cl-note">{card.porte ? `Porte ${sizeName(sizes, card.porte)}${card.contrato ? '' : ', previsto'}. ` : 'Sem porte definido. '}Último acesso: {used}.</p>
    {u && <UsageBars lines={u.itens} />}
    {x && <div className="use-over"><b>{x.travado ? 'Está só para consulta' : 'Passou do contrato'}</b><p>{overText(x.itens)}. {x.travado ? 'Libera sozinho quando ele tirar o que passou, ou quando você aumentar o limite.' : `O cliente foi avisado ${until(x.desde!)}. Prazo: ${until(x.prazo)}.`}{x.segurado && ` ${x.segurado}.`}</p>{!u!.bloqueia && <p>O bloqueio sozinho está desligado neste contrato: o sistema avisa, mas não trava. Ligue em Contrato, depois que o contrato assinado disser isso.</p>}</div>}
    {!x && near.length > 0 && <p className="warn">Perto do limite: {near.map((i) => ITEM[i.item].toLowerCase()).join(', ')}. O cliente já foi avisado.</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="cl-line">{dev && <button className={x ? 'primary' : ''} disabled={busy || !u} onClick={() => setEditing(true)}>Mudar os limites</button>}{x && <button disabled={busy} onClick={() => setHolding(true)}>Dar mais prazo</button>}</div>
    {editing && u && <EditLimits company={company} name={name} card={card} sizes={sizes} now={u} onDone={load} onClose={() => setEditing(false)} />}
    {holding && <MoreTime company={company} name={name} dev={dev} onDone={load} onClose={() => setHolding(false)} />}
  </section>;
}
function EditLimits({ company, name, card, sizes, now, onDone, onClose }: { company: string; name: string; card: Card; sizes: Size[]; now: Full; onDone: () => Promise<void>; onClose: () => void }) {
  const mine = sizesOf(sizes, card.porte), base = limitsOf(mine), of = (k: Item) => now.itens.find((i) => i.item === k)?.uso ?? 0;
  const [d, setD] = useState<Draft>(() => show(now.definidos)), { busy, error, act } = useAction(onDone), want = suggest(mine, { pessoas: Math.max(of('pessoas'), parse(d).pessoas ?? 0) });
  const low = LABEL.filter(([k]) => { const v = parse(d)[k] ?? base[k]; return v !== undefined && of(k) > v * (k === 'gb' ? 1e9 : 1); });
  return <Modal wide title={`Limites de ${name}`} onClose={busy ? undefined : onClose}>
    <form onSubmit={(e) => { e.preventDefault(); act(async () => { await rpc('cliente_limites', { p_empresa: company, p: custom(parse(d), base) }); onClose(); }, 'Limites salvos.'); }}>
      <p>Vazio usa o do porte. Aumentar libera na hora. Diminuir abaixo do que ele já usa começa o prazo de 24 horas.</p>
      <div className="sheet"><LimitFields value={d} base={base} setor={card.setor} onChange={setD} /></div>
      {mine.length > 0 ? <div className="use-tip"><b>Sugestão: {String(want.limits.gb).replace('.', ',')} GB</b><p>{want.why}</p><button type="button" onClick={() => setD(show(custom(want.limits, base)))}>Usar a sugestão</button></div> : <p className="hint">Defina o porte no contrato, e o sistema sugere os números.</p>}
      {low.length > 0 && <p className="warn">Ele já usa mais que isto em {low.map(([k]) => ITEM[k].toLowerCase()).join(', ')}. Ao salvar, o cliente é avisado e tem 24 horas.</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar limites'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  </Modal>;
}
function MoreTime({ company, name, dev, onDone, onClose }: { company: string; name: string; dev: boolean; onDone: () => Promise<void>; onClose: () => void }) {
  const [hours, setHours] = useState(24), [why, setWhy] = useState(''), { busy, error, act } = useAction(onDone);
  return <Modal title={`Dar mais prazo para ${name}?`} onClose={busy ? undefined : onClose}>
    <label>Quanto tempo<select value={hours} onChange={(e) => setHours(+e.target.value)}>{(dev ? [24, 48, 72, 168, 360, 720] : [24, 48, 72]).map((h) => <option key={h} value={h}>{h / 24} {h === 24 ? 'dia' : 'dias'}</option>)}</select></label>
    <label>Motivo<input value={why} maxLength={200} placeholder="Vai mudar de plano" onChange={(e) => setWhy(e.target.value)} /></label>
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="row"><button className="primary" disabled={busy || why.trim().length < 3} onClick={() => act(async () => { await rpc('limite_prazo', { p_empresa: company, p_horas: hours, p_motivo: why }); onClose(); }, 'Prazo maior.')}>Dar prazo</button><button disabled={busy} onClick={onClose}>Cancelar</button></div>
  </Modal>;
}

type All = { plano: 'gratis' | 'pro'; arquivos: number; arquivos_teto: number; banco: number; banco_teto: number; liberado: number };
/** Todos os clientes juntos, contra o plano do servidor: ninguém recebe conta de surpresa. */
export function ServerSpace({ dev }: { dev: boolean }) {
  const [s, setS] = useState<All | null>(null), { busy, error, act } = useAction(async () => {}), load = (p_plano?: string) => act(async () => setS(await rpc<All>('espaco_geral', p_plano ? { p_plano } : {})));
  useEffect(() => { load(); }, []);
  if (!s?.plano) return null;
  const lines: [string, number, number][] = [['PDFs e fotos', s.arquivos, s.arquivos_teto], ['Banco de dados', s.banco, s.banco_teto]], worst = Math.max(...lines.map(([, a, b]) => a / b));
  return <section className="cl-server" aria-label="Servidor"><div className="bar"><h2>Servidor, todos os clientes</h2>{dev && <label>Plano<select disabled={busy} value={s.plano} onChange={(e) => load(e.target.value)}><option value="gratis">Supabase grátis</option><option value="pro">Supabase Pro</option></select></label>}</div>
    <ul className="use-bars">{lines.map(([n, a, b]) => <li key={n} className={level(a / b)}><b>{n}</b><i><u style={{ width: `${Math.min(100, Math.max(1, (a / b) * 100))}%` }} /></i><span>{bytes(a)} de {bytes(b)}</span></li>)}</ul>
    {worst >= 0.8 ? <p className="warn">Está perto do limite do servidor. Aumente o plano antes de liberar mais.</p> : s.liberado > s.arquivos_teto && <p className="hint">Você já liberou {bytes(s.liberado)} somando todos os clientes, e o servidor tem {bytes(s.arquivos_teto)}. Só vira problema se todos encherem.</p>}
    {error && <p className="warn" role="alert">{error}</p>}</section>;
}
