import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { Page } from '../os/Page';
import { amountOf, DENSITY, takesIn, fillOf, fullness, tankLabel, tankOf, unitOf, waiting, type Move, type Tank } from './tanks';
import { Target, targetArgs, targetProblem, useTargets } from './Exit';
import { enter, fromProblem, noFrom, Source, useOrigins } from './Source';
import { Reason, reasonProblem } from './Reason';
import { launch } from '../pecuaria/outbox';
import { tankFail } from './useTanks';
import { Vessel } from './Vessel';

/** Este operador pode dar entrada em algum? */
export const canEnter = (list: Tank[], me: string) => list.some((t) => takesIn(t.tipo) && t.entram?.includes(me));
/** O operador lança só o que o Escritório liberou para ele em cada tonel, e mais nada. */
export function OperatorTanks({ me, list, places, load, onBack }: { me: string; list: Tank[]; /** Locais do mapa, para sugerir. */ places: string[]; load: () => Promise<void>; onBack: () => void }) {
  const [open, setOpen] = useState<string | null>(list.length === 1 ? list[0].id : null), one = list.find((t) => t.id === open);
  return (
    <Page icon="box" title={canEnter(list, me) ? 'Entrada e saída' : 'Saída'} back={one && list.length > 1 ? 'Todos' : 'Mapa'} onBack={() => (one && list.length > 1 ? setOpen(null) : onBack())}>
      {one ? <Out key={one.id} me={me} tank={one} places={places} load={load} /> : list.length ? <div className="silos big">{list.map((t) => { const f = fillOf(t, []); return <button key={t.id} className="silo" onClick={() => setOpen(t.id)}><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={t.nome} /><span className="silo-text"><b>{t.nome}</b>{t.cultura && <span className="crop">{t.cultura}</span>}<strong>{amountOf(f.amount, t.tipo)}</strong></span></button>; })}</div>
        : <p className="empty">Nenhum tonel liberado para você. Fale com o Escritório.</p>}
    </Page>
  );
}

function Out({ me, tank: t, places, load }: { me: string; tank: Tank; places: string[]; load: () => Promise<void> }) {
  const canIn = takesIn(t.tipo) && !!t.entram?.includes(me), canOut = !!t.liberados?.includes(me), [pick, setPick] = useState<'entrada' | 'saida' | 'descarte'>(canIn ? 'entrada' : 'saida'), way = !canOut ? 'entrada' : pick, waste = way === 'descarte', [reason, setReason] = useState(''), enters = way === 'entrada', room = Math.max(0, Number(t.capacidade) - (Number(t.entrou) - Number(t.saiu)));
  const targets = useTargets(t.tipo, places), [to, setTo] = useState(''), origins = useOrigins(t.id, canIn), [from, setFrom] = useState(noFrom);
  const d = DENSITY[t.tipo], [litres, setLitres] = useState(!!d), [amount, setAmount] = useState(''), [note, setNote] = useState(''), [id, setId] = useState(() => crypto.randomUUID()), [tried, setTried] = useState(false), [done, setDone] = useState(''), [mine, setMine] = useState<Move[]>([]), f = fillOf(t, []);
  const fetchMine = useCallback(async () => { const { data } = await cloud!.from('tonel_movimentos').select('id,tipo,quantidade,observacao,criado_em,exclusao,maquina_nome,destino,origem,motivo').eq('tonel', t.id).order('criado_em', { ascending: false }).limit(10); if (data) setMine(data as Move[]); }, [t.id]);
  // quando o Escritório responde, a lista muda aqui
  useEffect(() => {
    fetchMine();
    const live = cloud!.channel(`saidas:${t.id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tonel_movimentos', filter: `tonel=eq.${t.id}` }, () => { fetchMine(); }).subscribe();
    return () => { cloud!.removeChannel(live); };
  }, [fetchMine, t.saiu]);
  const [wrongOne, setWrongOne] = useState<Move | null>(null), size = (m: Move) => `${amountOf(Number(m.quantidade), t.tipo)}${d ? `, cerca de ${l(Number(m.quantidade))}` : ''}`;
  const ask = (m: Move, want: boolean) => act(async () => tankFail((await cloud!.rpc('tonel_pedir_exclusao', { p_id: m.id, p_quer: want })).error), want ? 'Pedido enviado. O Escritório decide.' : 'Pedido cancelado.');
  const { busy, error, act } = useAction(async () => { await Promise.all([load(), fetchMine()]); }), typed = parseNum(amount), kg = typed === null ? null : +(typed * (litres && d ? d : 1)).toFixed(1), l = (n: number) => `${Math.round(n / d!).toLocaleString('pt-BR')} litros`;
  const wrong = !((kg ?? 0) > 0) ? `Digite quanto ${enters ? 'entrou' : waste ? 'foi descartado' : 'saiu'}.` : enters ? (kg! > room + 0.05 ? `Só cabem mais ${amountOf(room, t.tipo)}${d ? `, cerca de ${l(room)}` : ''}.` : fromProblem(from, origins, note)) : kg! > f.amount + 0.05 ? `Só tem ${amountOf(f.amount, t.tipo)}${d ? `, cerca de ${l(f.amount)}` : ''}.` : waste ? reasonProblem(reason, note) : targetProblem(t.tipo, to, note);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true); setDone('');
    if (wrong) return;
    act(async () => {
      const day = new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
      let kept = false;
      if (enters) kept = await enter(t, from, origins, { id, kg: kg!, day, note: note.trim() });
      else {
        const r = await launch(waste ? { id, name: 'tonel_descartar', text: `Descarte de ${t.nome}`, args: { p_tonel: t.id, p_quilos: kg, p_data: day, p_motivo: reason, p_observacao: note.trim() } } : { id, name: 'tonel_mover', text: `Saída de ${t.nome}, ${amountOf(kg!, t.tipo)}`, args: { p_tonel: t.id, p_tipo: way, p_quilos: kg, p_data: day, p_observacao: note.trim(), ...targetArgs(t.tipo, to, targets, note) } });
        tankFail(r.error); kept = r.kept;
      }
      setDone(`${way}|` + (litres && d ? `${amount} litros` : amountOf(kg!, t.tipo)) + (kept ? '|1' : ''));
      setId(crypto.randomUUID()); setAmount(''); setNote(''); setTo(''); setReason(''); setFrom({ ...noFrom(), turno: from.turno }); setTried(false);
    });
  }
  return <>
    {done && <div className="os-sent" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><div><b>{done.startsWith('entrada') ? 'Entrada registrada' : done.startsWith('descarte') ? 'Descarte registrado' : 'Saída registrada'}</b><p>{done.split('|')[1]} {done.startsWith('entrada') ? 'em' : 'de'} {t.nome}{done.endsWith('|1') && '. Está guardado neste celular e vai sozinho quando o sinal voltar'}</p></div></div>}
    <div className="tank-top"><Vessel kind={t.tipo} color={tankOf(t.tipo).color} level={f.level} label={`${t.nome}, ${Math.floor(f.level * 100)}% cheio`} /><div><h2>{t.nome}</h2>{t.cultura && <p className="solo-soft">{tankLabel(t)}</p>}<p className="op-has-kg">Tem {amountOf(f.amount, t.tipo)}, {fullness(f.level)}{d && <span>cerca de {l(f.amount)}</span>}</p></div></div>
    <form className="tank-form op-out" onSubmit={send} noValidate>
      {canOut && <div className="tank-way in-out" role="group" aria-label="Entrada, saída ou descarte">{([...(canIn ? ['entrada'] : []), 'saida', 'descarte'] as (typeof pick)[]).map((k) => <button key={k} type="button" aria-pressed={way === k} onClick={() => { setPick(k); setTried(false); setDone(''); }}>{k === 'entrada' ? 'Entrada' : k === 'saida' ? 'Saída' : 'Descarte'}</button>)}</div>}
      {d && <div className="tank-way" role="group" aria-label="Medida"><button type="button" aria-pressed={litres} onClick={() => setLitres(true)}>Litros</button><button type="button" aria-pressed={!litres} onClick={() => setLitres(false)}>Quilos</button></div>}
      <label>Quanto {enters ? 'entrou' : waste ? 'foi descartado' : 'saiu'} ({litres && d ? 'litros' : unitOf(t.tipo)})<input id="out-kg" inputMode="decimal" maxLength={10} autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setDone(''); }} /></label>
      {enters && <Source kind={t.tipo} list={origins} value={from} onChange={(v) => { setFrom(v); setDone(''); }} />}
      {waste && <Reason kind={t.tipo} value={reason} onChange={(v) => { setReason(v); setDone(''); }} />}
      {!enters && !waste && <Target kind={t.tipo} list={targets} value={to} onChange={(v) => { setTo(v); if (v) setDone(''); }} />}
      <label>Observação{(enters ? from.other : waste ? reason === 'Outro' : to === 'outro-lugar') ? '' : ' (opcional)'}<input id="out-note" maxLength={120} value={note} placeholder={enters ? (from.other ? 'De onde veio' : '') : waste ? (reason === 'Outro' ? 'O que aconteceu' : '') : t.tipo === 'combustivel' ? 'Horímetro, serviço' : t.tipo === 'beneficiamento' ? 'Lote, quem pegou' : 'Placa do caminhão, nota'} onChange={(e) => setNote(e.target.value)} /></label>
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Registrando' : enters ? 'Dar entrada' : waste ? 'Registrar descarte' : 'Dar saída'}</button>
    </form>
    {mine.length > 0 && <section><h3>{canIn ? 'Seus últimos lançamentos' : 'Suas últimas saídas'}</h3><ul className="op-moves">{mine.map((m) => <li key={m.id}><div><b className={canIn ? (m.tipo === 'entrada' ? 'move-in' : 'move-out') : ''}>{m.motivo ? 'Descartou ' : canIn && (m.tipo === 'entrada' ? 'Entrou ' : 'Saiu ')}{size(m)}</b><span>{new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{m.motivo ? `, ${m.motivo.toLowerCase()}` : m.origem ? `, ${m.origem}` : (m.maquina_nome || m.destino) && `, ${m.maquina_nome || m.destino}`}{m.observacao && `, ${m.observacao}`}</span>{waiting(m) && <em>Esperando o Escritório autorizar a exclusão</em>}{m.exclusao?.recusou && <em className="no">O Escritório não autorizou a exclusão</em>}</div>{waiting(m) ? <button disabled={busy} onClick={() => ask(m, false)}>Cancelar</button> : <button className="danger" disabled={busy} onClick={() => setWrongOne(m)}>Excluir</button>}</li>)}</ul></section>}
    {wrongOne && <Confirm title={wrongOne.tipo === 'entrada' ? 'Excluir esta entrada?' : wrongOne.motivo ? 'Excluir este descarte?' : 'Excluir esta saída?'} text={`${size(wrongOne)}. O Escritório recebe o pedido. Se ele autorizar, ${wrongOne.tipo === 'entrada' ? 'a entrada é apagada e a quantidade sai do tonel' : `${wrongOne.motivo ? 'o descarte é apagado' : 'a saída é apagada'} e a quantidade volta para o tonel`}.`} ok="Pedir para excluir" onYes={() => ask(wrongOne, true)} onClose={() => setWrongOne(null)} />}
  </>;
}
