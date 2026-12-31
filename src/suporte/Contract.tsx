import { useCallback, useEffect, useState } from 'react';
import { Modal, Reason, useAction } from '../Access';
import { cloud } from '../cloud';
import { limitsOf } from '../limits';
import { emReais } from './reais';
import { Files } from './Files';
import { between, br, dueText, fitSize, hoursOf, money as cash, PAY, plusMonths, priceOf, rpc, SETOR, sizeName, sizesOf, STAGE, today, type Card, type Contract, type Part, type Pay, type Setor, type Size } from './store';

const LINE: [string, string, string][] = [['', 'Em dia', 'contrato inteiro, tudo funciona'], ['vencendo', 'Vencendo', '60, 30, 15 e 7 dias antes, só avisos'], ['tolerancia', 'Tolerância', '7 dias, funciona com aviso'], ['consulta', 'Só consulta', 'mais 15 dias, vê e não lança'], ['bloqueado', 'Bloqueado', 'até renovar, dados guardados']];
export const StageLine = ({ card }: { card: Card }) => <ol className="cl-stages">{LINE.map(([id, name, text]) => <li key={id} className={`s-${id || 'ok'}`} aria-current={card.contrato && card.etapa === id ? 'step' : undefined}><b>{name}</b><span>{text}</span></li>)}</ol>;

export function useContract(company: string, on: boolean) {
  const [list, setList] = useState<Contract[] | null>(null), [parts, setParts] = useState<Part[]>([]);
  const load = useCallback(async () => {
    if (!on) return;
    const [c, p] = await Promise.all([cloud!.from('contratos').select('*').eq('empresa', company).order('inicio', { ascending: false }), cloud!.from('parcelas').select('id,contrato,n,vence,valor,paga_em,pago_valor,forma,nota,por_nome').eq('empresa', company).order('vence')]);
    if (c.data) setList(c.data as Contract[]);
    if (p.data) setParts(p.data as Part[]);
  }, [company, on]);
  useEffect(() => { load(); }, [load]);
  return { list, now: list?.find((c) => !c.cancelado_em), parts, load };
}

/** Como o cliente fechou, até quando vale e em que etapa está. */
export function ContractTab({ company, name, card, sizes, money, dev, kit, reload }: { company: string; name: string; card: Card; sizes: Size[]; money: boolean; dev: boolean; kit: ReturnType<typeof useContract>; reload: () => Promise<void> }) {
  const [form, setForm] = useState<'novo' | 'mudar' | 'renovar' | null>(null), [ending, setEnding] = useState(false), [holding, setHolding] = useState(false), c = kit.now;
  const done = async () => { await Promise.all([kit.load(), reload()]); }, late = card.limite ? -between(today(), card.limite) : 0;
  return <>
    {!card.contrato ? <p className="cl-note">Falta contrato. Sem ele, o sistema nunca bloqueia este cliente nem avisa de vencimento.</p> : <>
      <StageLine card={card} />
      {!card.bloqueia && <p className="cl-note">O bloqueio sozinho está desligado: o sistema só avisa{['consulta', 'bloqueado'].includes(card.prevista) ? `. Pelas datas, já estaria em ${STAGE[card.prevista as 'consulta'].toLowerCase()}` : ''}. Ligue em Mudar o contrato, depois que o contrato assinado disser isso com clareza.</p>}
      {card.segura_ate && card.segura_ate >= today() && <p className="cl-note">Bloqueio segurado até {br(card.segura_ate)} por {card.segura_por}. Motivo: {card.segura_motivo}</p>}
      <dl className="cl-facts">
        <div><dt>Plano</dt><dd>{card.plano === 'anual' ? 'Anual' : 'Semestral'}{card.porte && `, ${sizeName(sizes, card.porte)}`}</dd></div>
        {c && <div><dt>Valor combinado</dt><dd>{cash(c.valor)}</dd></div>}
        {c?.tabela != null && <div><dt>Desconto</dt><dd>{c.tabela > c.valor ? `${cash(c.tabela - c.valor)}. ${c.desconto_motivo}` : 'nenhum'}</dd></div>}
        {c && <div><dt>Forma</dt><dd>{PAY[c.forma]}, {(() => { const n = kit.parts.filter((p) => p.contrato === c.id).length; return n === 1 ? 'à vista' : `em ${n} vezes`; })()}</dd></div>}
        <div><dt>Começou</dt><dd>{card.inicio && br(card.inicio)}</dd></div>
        <div><dt>Vale até</dt><dd>{card.vale_ate && br(card.vale_ate)}</dd></div>
        <div><dt>Pago até</dt><dd className={late > 0 ? 'late' : ''}>{card.limite && `${br(card.limite)}, ${late > 0 ? 'venceu ' : ''}${dueText(card)}`}</dd></div>
        <div><dt>Contrato assinado</dt><dd>{card.assinado_em ? `sim, em ${br(card.assinado_em)}` : 'ainda não'}</dd></div>
        <div><dt>Horas de suporte</dt><dd>{card.horas == null ? 'não definidas' : `${card.horas} h no contrato`}</dd></div>
      </dl>
    </>}
    <div className="cl-line">
      {money && !card.contrato && <button className="primary" onClick={() => setForm('novo')}>Cadastrar contrato</button>}
      {money && c && <><button className={late > -60 ? 'primary' : ''} onClick={() => setForm('renovar')}>Renovar</button><button onClick={() => setForm('mudar')}>Mudar o contrato</button></>}
      {card.contrato && <button onClick={() => setHolding(true)}>Segurar bloqueio</button>}
      {money && c && <button className="danger" onClick={() => setEnding(true)}>Encerrar contrato</button>}
    </div>
    {!money && <p className="cl-note">Valores e pagamentos: só o Desenvolvedor vê.</p>}
    {money && <Files company={company} kinds={[{ tipo: 'contrato', label: 'Contrato' }]} />}
    {form && <ContractForm company={company} name={name} card={card} sizes={sizes} old={form === 'novo' ? undefined : c} renew={form === 'renovar'} parts={kit.parts} onDone={done} onClose={() => setForm(null)} />}
    {ending && c && <Reason title={`Encerrar o contrato de ${name}?`} text="O cliente saiu, ou o contrato foi desfeito. O sistema para de avisar e de bloquear por data. O histórico fica." label="Motivo" ok="Encerrar" danger required onClose={() => setEnding(false)} onSend={async (p_motivo) => { await rpc('contrato_cancelar', { p_id: c.id, p_motivo }); await done(); }} />}
    {holding && <Hold company={company} name={name} dev={dev} onDone={done} onClose={() => setHolding(false)} />}
  </>;
}
function Hold({ company, name, dev, onDone, onClose }: { company: string; name: string; dev: boolean; onDone: () => Promise<void>; onClose: () => void }) {
  const [days, setDays] = useState(3), [why, setWhy] = useState(''), { busy, error, act } = useAction(onDone);
  return <Modal title={`Segurar o bloqueio de ${name}?`} onClose={busy ? undefined : onClose}>
    <p>Para quem mandou o comprovante ou pediu uns dias. Fica registrado quem segurou.</p>
    <label>Quantos dias, a partir de hoje<select value={days} onChange={(e) => setDays(+e.target.value)}>{(dev ? [1, 2, 3, 7, 15, 30] : [1, 2, 3]).map((n) => <option key={n} value={n}>{n} {n === 1 ? 'dia' : 'dias'}</option>)}</select></label>
    <label>Motivo<input value={why} maxLength={200} placeholder="Mandou o comprovante" onChange={(e) => setWhy(e.target.value)} /></label>
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="row"><button className="primary" disabled={busy || !why.trim()} onClick={() => act(async () => { await rpc('contrato_segurar', { p_empresa: company, p_dias: days, p_motivo: why }); onClose(); }, 'Bloqueio segurado.')}>Segurar</button><button disabled={busy} onClick={onClose}>Cancelar</button></div>
  </Modal>;
}

const reais = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Divide sem perder centavo: a diferença fica na primeira. */
export const split = (total: number, n: number) => { const each = Math.floor((total * 100) / n) / 100; return Array.from({ length: n }, (_, i) => (i ? each : Math.round((total - each * (n - 1)) * 100) / 100)); };
export function ContractForm({ company, name, card, sizes, old, renew, parts, onDone, onClose }: { company: string; name: string; card: Card; sizes: Size[]; old?: Contract; renew: boolean; parts: Part[]; onDone: () => Promise<void>; onClose: () => void }) {
  const kept = old && !renew ? parts.filter((p) => p.contrato === old.id).sort((a, b) => a.n - b.n) : [];
  const [id] = useState(() => (old && !renew ? old.id : crypto.randomUUID()));
  const first = (s: 'lavoura' | 'pecuaria') => sizesOf(sizes, old?.porte ?? card.porte).find((x) => x.setor === s)?.codigo ?? fitSize(sizes, s, s === 'lavoura' ? card.area : card.cabecas)?.codigo ?? '';
  const [setor, setSetor] = useState<Setor>(old?.setor ?? card.setor), [land, setLand] = useState(() => first('lavoura')), [herd, setHerd] = useState(() => first('pecuaria')), [plano, setPlano] = useState<'semestral' | 'anual'>(old?.plano ?? 'anual');
  const porte = [setor !== 'pecuaria' && land, setor !== 'lavoura' && herd].filter(Boolean).join('+'), list = priceOf(sizes, porte, plano);
  const [valor, setValor] = useState(old && !renew ? reais(Number(old.valor)) : ''), [why, setWhy] = useState(old && !renew ? old.desconto_motivo : ''), [forma, setForma] = useState<Pay>(old?.forma ?? 'pix'), [inicio, setInicio] = useState(renew && old ? old.vale_ate : old?.inicio ?? today()), [signed, setSigned] = useState(old && !renew ? old.assinado_em ?? '' : ''), [block, setBlock] = useState(!!old?.bloqueia && !renew);
  const [horas, setHoras] = useState(old && !renew && old.horas != null ? String(old.horas) : ''), [times, setTimes] = useState(kept.length || 1), [dates, setDates] = useState<Record<number, string>>(() => Object.fromEntries(kept.map((p, i) => [i, p.vence])));
  const caps = limitsOf(sizesOf(sizes, porte));
  const total = valor.trim() ? emReais(valor) : list ?? NaN, value = Number.isFinite(total) ? total : null, needsWhy = value !== null && list !== null && value < list - 0.004, auto = hoursOf(sizes, porte, plano);
  // as já pagas ficam como estão: só o resto se divide
  const paid = kept.filter((p) => p.paga_em), rest = value === null ? [] : split(Math.max(0, value - paid.reduce((n, p) => n + Number(p.valor), 0)), Math.max(1, times - paid.length));
  const lastPaid = kept.reduce((n, p, i) => (p.paga_em ? i : n), -1), left = [...rest], plan = Array.from({ length: Math.max(times, lastPaid + 1) }, (_, i) => (kept[i]?.paga_em ? { vence: kept[i].vence, valor: Number(kept[i].valor), ok: true } : { vence: dates[i] ?? plusMonths(inicio, Math.round((i * (plano === 'anual' ? 12 : 6)) / times)), valor: left.shift() ?? 0, ok: false }));
  const { busy, error, act } = useAction(onDone);
  const pick = (s: 'lavoura' | 'pecuaria', v: string, set: (v: string) => void) => <label>{s === 'lavoura' ? 'Porte da lavoura' : 'Porte da pecuária'}<select value={v} onChange={(e) => set(e.target.value)}><option value="">Escolha</option>{sizes.filter((x) => x.setor === s).map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}{x.ate && !/até/i.test(x.nome) ? `, até ${x.ate.toLocaleString('pt-BR')} ${s === 'lavoura' ? 'ha' : 'cabeças'}` : ''}</option>)}</select></label>;
  return <Modal wide title={renew ? `Renovar ${name}` : old ? `Mudar o contrato de ${name}` : `Contrato de ${name}`} onClose={busy ? undefined : onClose}>
    <form className="sheet" onSubmit={(e) => { e.preventDefault(); act(async () => {
      if (value === null) throw new Error('Informe o valor combinado. Exemplo: 1.000,00.');
      await rpc('contrato_salvar', { p_empresa: company, p: { id, setor, porte, plano, tabela: list, valor: value, desconto_motivo: needsWhy ? why : '', forma, inicio, assinado_em: signed || null, horas: horas.trim() ? +horas : auto, bloqueia: block, parcelas: plan.map(({ vence, valor: v }) => ({ vence, valor: v })) } }); onClose();
    }); }}>
      <label>Setor<select value={setor} onChange={(e) => setSetor(e.target.value as Setor)}>{Object.entries(SETOR).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Plano<select value={plano} onChange={(e) => { setPlano(e.target.value as 'anual'); setDates({}); }}><option value="anual">Anual</option><option value="semestral">Semestral</option></select></label>
      {setor !== 'pecuaria' && pick('lavoura', land, setLand)}{setor !== 'lavoura' && pick('pecuaria', herd, setHerd)}
      <label>Começa em<input type="date" required value={inicio} onChange={(e) => { if (e.target.value) { setInicio(e.target.value); setDates({}); } }} /></label>
      <label>Vale até<input readOnly value={br(plusMonths(inicio, plano === 'anual' ? 12 : 6))} /></label>
      <label>Valor de tabela<input readOnly value={list === null ? 'Sem preço na tabela' : cash(list)} /></label>
      <label>Valor combinado<input inputMode="decimal" value={valor} placeholder={list === null ? '1.000,00' : reais(list)} onChange={(e) => setValor(e.target.value)} /></label>
      {needsWhy && <label className="full">Motivo do desconto<input required value={why} maxLength={200} placeholder="Um dos 3 primeiros clientes" onChange={(e) => setWhy(e.target.value)} /></label>}
      <label>Forma de pagamento<select value={forma} onChange={(e) => setForma(e.target.value as Pay)}>{Object.entries(PAY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Parcelas<select value={times} onChange={(e) => { setTimes(+e.target.value); setDates({}); }}>{[1, 2, 3, 4, 6, 12].filter((n) => n > lastPaid).map((n) => <option key={n} value={n}>{n === 1 ? 'À vista' : `${n} vezes`}</option>)}</select></label>
      <div className="full cl-parts">{plan.map((p, i) => <label key={i}>{i + 1}ª, {cash(p.valor)}{p.ok && ', paga'}<input type="date" required disabled={p.ok} value={p.vence} onChange={(e) => e.target.value && setDates({ ...dates, [i]: e.target.value })} /></label>)}</div>
      {land || herd ? <p className="full use-tip"><b>Com este porte: {[caps.area && `${caps.area.toLocaleString('pt-BR')} ha`, caps.cabecas && `${caps.cabecas.toLocaleString('pt-BR')} cabeças`, caps.pessoas && `${caps.pessoas} pessoas`, `${String(caps.gb).replace('.', ',')} GB`].filter(Boolean).join(', ')}.</b> Para combinar outro número, salve e use Mudar os limites, na aba Sistema.</p> : null}
      <label>Horas de suporte no contrato<input inputMode="numeric" value={horas} placeholder={auto === null ? '24' : String(auto)} onChange={(e) => setHoras(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
      <label>Assinado em (vazio se ainda não)<input type="date" value={signed} max={today()} onChange={(e) => { setSigned(e.target.value); if (!e.target.value) setBlock(false); }} /></label>
      <label className="check full"><input type="checkbox" checked={block} disabled={!signed} onChange={(e) => setBlock(e.target.checked)} />O contrato assinado explica o bloqueio: ligar "só consulta" e bloqueio sozinhos quando vencer</label>
      <p className="full">Nunca corta com trator trabalhando, em fim de semana ou feriado. Ocorrência e pintura sempre entram. Nunca escreva número de cartão nem senha.</p>
      {error && <p className="warn full" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy || !porte}>{busy ? 'Salvando' : renew ? 'Renovar' : 'Salvar contrato'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
    </form>
  </Modal>;
}

/** Parcelas e pagamentos. */
export function MoneyTab({ company, card, kit, reload }: { company: string; card: Card; kit: ReturnType<typeof useContract>; reload: () => Promise<void> }) {
  const [paying, setPaying] = useState<Part | null>(null), [undo, setUndo] = useState<Part | null>(null), done = async () => { await Promise.all([kit.load(), reload()]); };
  const now = kit.parts.filter((p) => kit.list?.some((c) => c.id === p.contrato && !c.cancelado_em)), open = now.filter((p) => !p.paga_em), sum = (l: Part[]) => l.reduce((n, p) => n + Number(p.pago_valor ?? p.valor), 0);
  if (!card.contrato) return <p className="empty">Cadastre o contrato na aba Contrato, e as parcelas aparecem aqui.</p>;
  return <>
    <ul className="tiles"><li><div><dd>{cash(sum(now.filter((p) => p.paga_em)))}</dd><dt>recebido</dt></div></li><li><div><dd>{cash(sum(open))}</dd><dt>a receber</dt></div></li><li><div><dd>{card.limite && br(card.limite)}</dd><dt>pago até</dt></div></li></ul>
    <ul className="cl-rows">{now.map((p) => {
      const late = !p.paga_em && p.vence < today();
      return <li key={p.id} className={late ? 'late' : ''}><div><b>{p.n}ª, {br(p.vence)}, {cash(p.valor)}</b><span>{p.paga_em ? `Paga em ${br(p.paga_em)}, ${p.forma ? PAY[p.forma] : ''}${Number(p.pago_valor) !== Number(p.valor) ? `, ${cash(p.pago_valor!)}` : ''}${p.nota ? `, nota ${p.nota}` : ''}. Registrado por ${p.por_nome}` : late ? 'Venceu' : 'A vencer'}</span></div><div className="cl-acts">{p.paga_em ? <button onClick={() => setUndo(p)}>Desfazer</button> : <button className={p === open[0] ? 'primary' : ''} onClick={() => setPaying(p)}>Registrar pagamento</button>}</div></li>;
    })}</ul>
    <Files company={company} kinds={[{ tipo: 'recibo', label: 'Recibo' }, { tipo: 'nota', label: 'Nota fiscal' }]} />
    {paying && <PayDialog part={paying} way={kit.now?.forma ?? 'pix'} onDone={done} onClose={() => setPaying(null)} />}
    {undo && <Reason title="Desfazer o pagamento?" text={`${undo.n}ª parcela, ${cash(undo.valor)}. Ela volta a ficar em aberto, e o prazo do cliente volta junto.`} label="Motivo" ok="Desfazer" required onClose={() => setUndo(null)} onSend={async (p_motivo) => { await rpc('parcela_desfazer', { p_id: undo.id, p_motivo }); await done(); }} />}
  </>;
}
function PayDialog({ part: p, way, onDone, onClose }: { part: Part; way: Pay; onDone: () => Promise<void>; onClose: () => void }) {
  const [day, setDay] = useState(today()), [forma, setForma] = useState<Pay>(way), [valor, setValor] = useState(reais(Number(p.valor))), [nota, setNota] = useState(''), { busy, error, act } = useAction(onDone);
  return <Modal title={`Registrar a ${p.n}ª parcela`} onClose={busy ? undefined : onClose}>
    <label>Pago em<input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value)} /></label>
    <label>Valor recebido<input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
    <label>Forma<select value={forma} onChange={(e) => setForma(e.target.value as Pay)}>{Object.entries(PAY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <label>Número da nota fiscal (se já tiver)<input value={nota} maxLength={60} onChange={(e) => setNota(e.target.value)} /></label>
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="row"><button className="primary" disabled={busy || !day} onClick={() => act(async () => { const v = emReais(valor); if (!Number.isFinite(v) || v < 0) throw new Error('Valor inválido. Exemplo: 500,00.'); await rpc('parcela_pagar', { p_id: p.id, p_em: day, p_valor: v, p_forma: forma, p_nota: nota }); onClose(); }, 'Pagamento registrado.')}>Registrar</button><button disabled={busy} onClick={onClose}>Cancelar</button></div>
  </Modal>;
}
