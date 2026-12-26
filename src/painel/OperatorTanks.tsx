import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { amountOf, DENSITY, takesIn, fillOf, fullness, tankLabel, tankOf, unitOf, waiting, type Move, type Tank } from './tanks';
import { Target, targetArgs, targetProblem, useTargets } from './Exit';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';

/** Este operador pode dar entrada em algum? */
export const canEnter = (list: Tank[], me: string) => list.some((t) => takesIn(t.tipo) && t.entram?.includes(me));
/** O operador lança só o que o Editor liberou para ele em cada tonel, e mais nada. */
export function OperatorTanks({ me, milking = false, list, places, load, onBack }: { me: string; /** Ele registra a ordenha na Pecuária, que já põe o leite no tanque. */ milking?: boolean; list: Tank[]; /** Locais do mapa, para sugerir. */ places: string[]; load: () => Promise<void>; onBack: () => void }) {
  const [open, setOpen] = useState<string | null>(list.length === 1 ? list[0].id : null), one = list.find((t) => t.id === open);
  return (
    <Page icon="box" title={canEnter(list, me) ? 'Entrada e saída' : 'Dar saída'} back={one && list.length > 1 ? 'Todos' : 'Mapa'} onBack={() => (one && list.length > 1 ? setOpen(null) : onBack())}>
      {one ? <Out key={one.id} me={me} milking={milking} tank={one} places={places} load={load} /> : list.length ? <div className="silos big">{list.map((t) => { const f = fillOf(t, []); return <button key={t.id} className="silo" onClick={() => setOpen(t.id)}><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={t.nome} /><span className="silo-text"><b>{t.nome}</b>{t.cultura && <span className="crop">{t.cultura}</span>}<strong>{amountOf(f.amount, t.tipo)}</strong></span></button>; })}</div>
        : <p className="empty">Nenhum tonel liberado para você. Fale com o Editor.</p>}
    </Page>
  );
}

function Out({ me, milking, tank: t, places, load }: { me: string; milking: boolean; tank: Tank; places: string[]; load: () => Promise<void> }) {
  const canIn = takesIn(t.tipo) && !!t.entram?.includes(me), canOut = !!t.liberados?.includes(me), [pick, setPick] = useState<'entrada' | 'saida'>('entrada'), way = canIn && canOut ? pick : canIn ? 'entrada' : 'saida', enters = way === 'entrada', room = Math.max(0, Number(t.capacidade) - (Number(t.entrou) - Number(t.saiu)));
  const targets = useTargets(t.tipo, places), [to, setTo] = useState('');
  const d = DENSITY[t.tipo], [litres, setLitres] = useState(!!d), [amount, setAmount] = useState(''), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [done, setDone] = useState(''), [mine, setMine] = useState<Move[]>([]), f = fillOf(t, []);
  const fetchMine = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,tipo,quantidade,observacao,criado_em,exclusao,maquina_nome,destino').eq('tonel', t.id).order('criado_em', { ascending: false }).limit(10); if (data) setMine(data as Move[]); }, [t.id]);
  // quando o Editor responde, a lista muda aqui
  useEffect(() => {
    fetchMine();
    const live = cloud!.channel(`saidas:${t.id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tonel_movimentos', filter: `tonel=eq.${t.id}` }, () => { fetchMine(); }).subscribe();
    return () => { cloud!.removeChannel(live); };
  }, [fetchMine, t.saiu]);
  const [wrongOne, setWrongOne] = useState<Move | null>(null), size = (m: Move) => `${amountOf(Number(m.quantidade), t.tipo)}${d ? `, cerca de ${l(Number(m.quantidade))}` : ''}`;
  const ask = (m: Move, want: boolean) => act(async () => tankFail((await cloud!.rpc('tonel_pedir_exclusao', { p_id: m.id, p_quer: want })).error));
  const { busy, error, act } = useAction(async () => { await Promise.all([load(), fetchMine()]); }), typed = parseNum(amount), kg = typed === null ? null : +(typed * (litres && d ? d : 1)).toFixed(1), l = (n: number) => `${Math.round(n / d!).toLocaleString('pt-BR')} litros`;
  const wrong = !((kg ?? 0) > 0) ? `Digite quanto ${enters ? 'entrou' : 'saiu'}.` : enters ? (kg! > room + 0.05 ? `Só cabem mais ${amountOf(room, t.tipo)}${d ? `, cerca de ${l(room)}` : ''}.` : '') : kg! > f.amount + 0.05 ? `Só tem ${amountOf(f.amount, t.tipo)}${d ? `, cerca de ${l(f.amount)}` : ''}.` : targetProblem(t.tipo, to, note);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true); setDone('');
    if (wrong) return;
    act(async () => {
      tankFail((await cloud!.rpc('tonel_mover', { p_id: id, p_tonel: t.id, p_tipo: way, p_quilos: kg, p_data: new Date().toLocaleDateString('sv'), p_observacao: note.trim(), ...(!enters && targetArgs(t.tipo, to, targets)) })).error);
      setDone(`${enters ? 'entrada' : 'saida'}|` + (litres && d ? `${amount} litros` : amountOf(kg!, t.tipo)));
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTo(''); setTried(false);
    });
  }
  return <>
    {done && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>{done.startsWith('entrada') ? 'Entrada registrada' : 'Saída registrada'}</b><p>{done.split('|')[1]} {done.startsWith('entrada') ? 'em' : 'de'} {t.nome}</p></div></div>}
    <div className="tank-top"><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} /><div><h2>{t.nome}</h2>{t.cultura && <p className="solo-soft">{tankLabel(t)}</p>}<p className="op-has-kg">Tem {amountOf(f.amount, t.tipo)}, {fullness(f.level)}{d && <span>cerca de {l(f.amount)}</span>}</p></div></div>
    <form className="tank-form op-out" onSubmit={send} noValidate>
      {canIn && canOut && <div className="tank-way in-out" role="group" aria-label="Entrada ou saída"><button type="button" aria-pressed={enters} onClick={() => { setPick('entrada'); setTried(false); }}>Entrada</button><button type="button" aria-pressed={!enters} onClick={() => { setPick('saida'); setTried(false); }}>Saída</button></div>}
      {enters && milking && t.tipo === 'leite' && <p>Se você registrou esta ordenha na Pecuária, o leite já entrou no tanque. Não lance de novo aqui.</p>}
      {d && <div className="tank-way" role="group" aria-label="Medida"><button type="button" aria-pressed={litres} onClick={() => setLitres(true)}>Litros</button><button type="button" aria-pressed={!litres} onClick={() => setLitres(false)}>Quilos</button></div>}
      <label>Quanto {enters ? 'entrou' : 'saiu'} ({litres && d ? 'litros' : unitOf(t.tipo)})<input id="out-kg" inputMode="decimal" maxLength={10} autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(''); }} /></label>
      {!enters && <Target kind={t.tipo} list={targets} value={to} onChange={(v) => { setTo(v); if (v) setDone(''); }} />}
      <label>Observação (opcional)<input id="out-note" maxLength={120} value={note} placeholder={enters ? (t.tipo === 'leite' ? 'Ordenha da manhã' : 'Silagem própria') : t.tipo === 'combustivel' ? 'Horímetro, serviço' : t.tipo === 'beneficiamento' ? 'Lote, quem pegou' : 'Placa do caminhão, nota'} onChange={(e) => setNote(e.target.value)} /></label>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Registrando' : enters ? 'Dar entrada' : 'Dar saída'}</button>
    </form>
    {mine.length > 0 && <section><h3>{canIn ? 'Seus últimos lançamentos' : 'Suas últimas saídas'}</h3><ul className="op-moves">{mine.map((m) => <li key={m.id}><div><b className={canIn ? (m.tipo === 'entrada' ? 'move-in' : 'move-out') : ''}>{canIn && (m.tipo === 'entrada' ? 'Entrou ' : 'Saiu ')}{size(m)}</b><span>{new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{(m.maquina_nome || m.destino) && `, ${m.maquina_nome || m.destino}`}{m.observacao && `, ${m.observacao}`}</span>{waiting(m) && <em>Esperando o Editor autorizar a exclusão</em>}{m.exclusao?.recusou && <em className="no">O Editor não autorizou a exclusão</em>}</div>{waiting(m) ? <button disabled={busy} onClick={() => ask(m, false)}>Cancelar</button> : <button className="danger" disabled={busy} onClick={() => setWrongOne(m)}>Excluir</button>}</li>)}</ul></section>}
    {wrongOne && <Confirm title={wrongOne.tipo === 'entrada' ? 'Excluir esta entrada?' : 'Excluir esta saída?'} text={`${size(wrongOne)}. O Editor recebe o pedido. Se ele autorizar, ${wrongOne.tipo === 'entrada' ? 'a entrada é apagada e a quantidade sai do tonel' : 'a saída é apagada e a quantidade volta para o tonel'}.`} ok="Pedir para excluir" onYes={() => ask(wrongOne, true)} onClose={() => setWrongOne(null)} />}
  </>;
}
