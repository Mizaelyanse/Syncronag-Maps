import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { DENSITY, fillOf, kilos, tankOf, type Move, type Tank } from './tanks';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';

/** O operador dá saída nos tonéis que o Editor liberou para ele, e mais nada. */
export function OperatorTanks({ list, load, onBack }: { list: Tank[]; load: () => Promise<void>; onBack: () => void }) {
  const [open, setOpen] = useState<string | null>(list.length === 1 ? list[0].id : null), one = list.find((t) => t.id === open);
  return (
    <Page icon="box" title="Dar saída" back={one && list.length > 1 ? 'Todos' : 'Mapa'} onBack={() => (one && list.length > 1 ? setOpen(null) : onBack())}>
      {one ? <Out key={one.id} tank={one} load={load} /> : list.length ? <div className="silos big">{list.map((t) => { const f = fillOf(t, []); return <button key={t.id} className="silo" onClick={() => setOpen(t.id)}><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={t.nome} /><span className="silo-text"><b>{t.nome}</b><strong>{kilos(f.amount)}</strong></span></button>; })}</div>
        : <p className="empty">Nenhum tonel liberado para você. Fale com o Editor.</p>}
    </Page>
  );
}

function Out({ tank: t, load }: { tank: Tank; load: () => Promise<void> }) {
  const d = DENSITY[t.tipo], [litres, setLitres] = useState(!!d), [amount, setAmount] = useState(''), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [done, setDone] = useState(''), [mine, setMine] = useState<Move[]>([]), f = fillOf(t, []);
  const fetchMine = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,quantidade,observacao,criado_em').eq('tonel', t.id).order('criado_em', { ascending: false }).limit(5); if (data) setMine(data as Move[]); }, [t.id]);
  useEffect(() => { fetchMine(); }, [fetchMine]);
  const { busy, error, act } = useAction(async () => { await Promise.all([load(), fetchMine()]); }), typed = parseNum(amount), kg = typed === null ? null : +(typed * (litres && d ? d : 1)).toFixed(1), l = (n: number) => `${Math.round(n / d!).toLocaleString('pt-BR')} litros`;
  const wrong = !((kg ?? 0) > 0) ? 'Digite quanto saiu.' : kg! > f.amount + 0.05 ? `Só tem ${kilos(f.amount)}${d ? `, cerca de ${l(f.amount)}` : ''}.` : '';
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true); setDone('');
    if (wrong) return;
    act(async () => {
      tankFail((await cloud!.rpc('tonel_mover', { p_id: id, p_tonel: t.id, p_tipo: 'saida', p_quilos: kg, p_data: new Date().toLocaleDateString('sv'), p_observacao: note.trim() })).error);
      setDone(litres && d ? `${amount} litros` : kilos(kg!));
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTried(false);
    });
  }
  return <>
    {done && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>Saída registrada</b><p>{done} de {t.nome}</p></div></div>}
    <div className="tank-top"><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} /><div><h2>{t.nome}</h2><p className="op-has-kg">Tem {kilos(f.amount)}{d && <span>cerca de {l(f.amount)}</span>}</p></div></div>
    <form className="tank-form op-out" onSubmit={send} noValidate>
      {d && <div className="tank-way" role="group" aria-label="Medida"><button type="button" aria-pressed={litres} onClick={() => setLitres(true)}>Litros</button><button type="button" aria-pressed={!litres} onClick={() => setLitres(false)}>Quilos</button></div>}
      <label>Quanto saiu ({litres && d ? 'litros' : 'kg'})<input id="out-kg" inputMode="decimal" maxLength={10} autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(''); }} /></label>
      <label>Para onde foi (opcional)<input id="out-note" maxLength={120} value={note} placeholder="Trator, ordenha, curral" onChange={(e) => setNote(e.target.value)} /></label>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Registrando' : 'Dar saída'}</button>
    </form>
    {mine.length > 0 && <section><h3>Suas últimas saídas</h3><ul className="os-list">{mine.map((m) => <li key={m.id}><div><b>{kilos(Number(m.quantidade))}{d && `, cerca de ${l(Number(m.quantidade))}`}</b><span>{new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{m.observacao && `, ${m.observacao}`}</span></div></li>)}</ul></section>}
  </>;
}
