import { cached, launch } from './outbox';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Modal, useAction } from '../Access';
import { cloud } from '../cloud';
import { parseNum } from '../num';
import { matches, Pick } from '../painel/Pick';
import { placeTitle } from '../placeTypes';
import type { Place } from '../types';
import { bothNumbers, cleanOfficial, ageOf, animalTitle, EVENTS, farmDay, fits, freeOn, HEALTH, held, MILKS, herdFail, kindName, SPECIES, type Animal, type EventKind, type Health, type Herd, type Lot, type Medicine, type Pen, type Species } from './store';

export type Goal = { animal: Animal } | { lot: Lot };
export const goalName = (g: Goal) => ('animal' in g ? `${kindName(g.animal)} ${animalTitle(g.animal)}` : /^lote\b/i.test(g.lot.nome) ? g.lot.nome : `Lote ${g.lot.nome}`);

/** Um registro novo na ficha do animal ou do lote. */
export function EventForm({ kind, goal, manage, onSaved, onClose }: { kind: EventKind; goal: Goal; /** O Escritório escolhe a data. */ manage: boolean; onSaved: (text: string) => Promise<void>; onClose: () => void }) {
  const lot = 'lot' in goal ? goal.lot : null, meat = 'animal' in goal ? goal.animal.carne_ate : goal.lot.carne_ate, drug = kind === 'medicacao' || kind === 'vacina', [id] = useState(() => crypto.randomUUID()), [v, setV] = useState<Record<string, string>>({ data: farmDay(), saude: 'saudavel', motivo: 'vendido', prenhe: 'sim' }), [item, setItem] = useState(''), [list, setList] = useState<Medicine[] | null>(null), [tried, setTried] = useState(false), { busy, error, act } = useAction(async () => {});
  useEffect(() => { if (drug) cached<Medicine[]>('remedios', () => cloud!.rpc('medicacoes')).then((l) => setList(l ?? [])); }, [drug]);
  const put = (k: string) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value })), n = (k: string) => (v[k]?.trim() ? parseNum(v[k]) : null), chosen = list?.find((m) => m.id === item), q = n('quantidade');
  const wrong = drug && !chosen && !v.texto?.trim() ? (list?.length ? 'Escolha a medicação, ou escreva o que foi aplicado.' : 'Escreva o que foi aplicado.') : drug && chosen && !((q ?? 0) > 0) ? 'Informe quanto foi usado.' : chosen && q! > chosen.saldo ? `O estoque tem ${chosen.saldo.toLocaleString('pt-BR')} ${chosen.unidade}.` : ['carencia', 'carne'].some((k) => v[k]?.trim() && !Number.isInteger(n(k) ?? NaN)) ? 'A carência é em dias inteiros.' : drug && v.proxima && v.proxima <= v.data ? 'A próxima dose precisa ser depois desta.' : kind === 'peso' && !((q ?? 0) > 0) ? 'Informe o peso.' : kind === 'receita' && !v.veterinario?.trim() ? 'Informe o veterinário.' : (kind === 'receita' || kind === 'nota') && !v.texto?.trim() ? 'Escreva o que foi.' : kind === 'chegada' && !v.texto?.trim() ? 'Escreva de quem ou de onde veio.' : v.compra?.trim() && n('compra') === null ? 'Confira o valor.' : kind === 'baixa' && lot && !((q ?? 0) >= 1 && Number.isInteger(q)) ? 'Informe quantas cabeças.' : kind === 'baixa' && lot && q! > lot.cabecas ? `O lote tem ${lot.cabecas === 1 ? '1 cabeça' : `${lot.cabecas} cabeças`} sem cadastro.` : v.venda?.trim() && n('venda') === null ? 'Confira o valor.' : '';
  function save(e: FormEvent) {
    e.preventDefault(); setTried(true);
    if (wrong) return;
    act(async () => {
      const went = kind === 'baixa' && v.motivo !== 'morto' ? v.destino?.trim() : '', p = { tipo: kind, data: v.data, texto: [went && `Para ${went}`, v.texto?.trim()].filter(Boolean).join('. '), ...(kind === 'chegada' && { compra: n('compra') }), ...('animal' in goal ? { animal: goal.animal.id } : { lote: goal.lot.id }), ...(drug && { item: chosen?.id ?? null, quantidade: chosen ? q : null, carencia: n('carencia'), carne: n('carne'), proxima: v.proxima || null }), ...(kind === 'peso' && { quantidade: q }), ...(kind === 'saude' && { saude: v.saude }), ...(kind === 'receita' && { veterinario: v.veterinario, crmv: v.crmv ?? '', ate: v.ate || null }), ...(kind === 'prenhez' && { prenhe: v.prenhe === 'sim', proxima: v.prenhe === 'sim' ? v.proxima || null : null }), ...(kind === 'baixa' && { motivo: v.motivo, quantidade: lot ? q : null, venda: v.motivo === 'vendido' ? n('venda') : null }) };
      // receita, prenhez, parto e baixa são do Escritório, com sinal
      const field = kind === 'medicacao' || kind === 'vacina' || kind === 'peso' || kind === 'saude' || kind === 'nota', r = field ? await launch({ id, name: 'pecuaria_evento', text: `${kind === 'medicacao' ? 'Remédio' : EVENTS[kind]}, ${'animal' in goal ? goal.animal.numero : goal.lot.nome}`, args: { p } }) : { error: (await cloud!.rpc('pecuaria_evento', { p_id: id, p })).error, kept: false };
      herdFail(r.error);
      onSaved(r.kept ? `${EVENTS[kind]}: guardado neste celular. Vai sozinho quando o sinal voltar.` : `${EVENTS[kind]}: registro salvo.`).catch(() => {}); onClose();
    });
  }
  const field = (k: string, label: ReactNode, more: object = {}) => <label>{label}<input id={`ev-${k}`} value={v[k] ?? ''} onChange={put(k)} autoComplete="off" {...more} /></label>;
  return (
    <Modal title={`${EVENTS[kind]}: ${goalName(goal)}`} onClose={busy ? undefined : onClose}>
      <form className="tank-form herd-form" onSubmit={save} noValidate>
        {drug && list && list.length > 0 && <Pick id="ev-item" label={kind === 'vacina' ? 'Vacina do estoque' : 'Medicação do estoque'} placeholder="Escreva o nome" none="Não está no Estoque. Escreva embaixo o que foi aplicado." list={list.map((m) => ({ id: m.id, name: m.nome, hint: `tem ${m.saldo.toLocaleString('pt-BR')} ${m.unidade}` }))} value={item} onChange={setItem} />}
        {drug && list && !list.length && <p>Não há medicação no Estoque. Dá para registrar assim mesmo, mas sem custo e sem baixa.</p>}
        {drug && chosen && field('quantidade', `Quanto foi usado ao todo (${chosen.unidade})`, { inputMode: 'decimal', maxLength: 10 })}
        {drug && <div className="two">{field('carencia', 'Carência do leite (dias)', { inputMode: 'numeric', maxLength: 3, placeholder: '0' })}{field('carne', 'Carência da carne (dias)', { inputMode: 'numeric', maxLength: 3, placeholder: '0' })}</div>}
        {drug && <small>A carência está na bula ou na receita. Até ela acabar, o sistema não deixa o leite ir para o tanque.</small>}
        {drug && field('proxima', 'Próxima dose (opcional)', { type: 'date', min: farmDay(1) })}
        {kind === 'peso' && field('quantidade', 'Peso (kg)', { inputMode: 'decimal', maxLength: 7, autoFocus: true })}
        {kind === 'saude' && <div className="herd-pick" role="group" aria-label="Estado de saúde">{(Object.keys(HEALTH) as Health[]).map((h) => <button type="button" key={h} className={h} aria-pressed={v.saude === h} onClick={() => setV({ ...v, saude: h })}>{HEALTH[h]}</button>)}</div>}
        {kind === 'receita' && <div className="two">{field('veterinario', 'Veterinário', { maxLength: 80 })}{field('crmv', 'CRMV', { maxLength: 30 })}</div>}
        {kind === 'prenhez' && <><div className="herd-pick" role="group" aria-label="Prenhez"><button type="button" aria-pressed={v.prenhe === 'sim'} onClick={() => setV({ ...v, prenhe: 'sim' })}>Está prenhe</button><button type="button" aria-pressed={v.prenhe === 'nao'} onClick={() => setV({ ...v, prenhe: 'nao' })}>Não está</button></div>{v.prenhe === 'sim' && field('proxima', 'Parto previsto', { type: 'date', min: farmDay() })}</>}
        {kind === 'cobertura' && <p>Escreva o touro ou o sêmen usado. Ele fica no histórico dela.</p>}
        {kind === 'chegada' && field('compra', 'Quanto custou (R$, opcional)', { inputMode: 'decimal', maxLength: 14 })}
        {kind === 'parto' && <p>Ela deixa de aparecer como prenhe. Depois, cadastre o filhote e informe o número da mãe.</p>}
        {kind === 'baixa' && v.motivo === 'vendido' && held({ carencia_ate: meat }) && <p className="herd-stop" role="alert"><b>Carência da carne.</b> Não pode ir para abate antes de {freeOn(meat!)}.</p>}
        {kind === 'baixa' && <><label>O que aconteceu<select id="ev-motivo" value={v.motivo} onChange={put('motivo')}><option value="vendido">Venda</option><option value="morto">Morte</option><option value="transferido">Transferência para fora</option><option value="outro">Outro motivo</option></select></label>{lot && field('quantidade', `Quantas cabeças (o lote tem ${lot.cabecas} sem cadastro)`, { inputMode: 'numeric', maxLength: 6 })}{v.motivo !== 'morto' && field('destino', 'Para quem ou para onde foi (opcional)', { maxLength: 120 })}{v.motivo === 'vendido' && field('venda', 'Valor da venda, total (R$, opcional)', { inputMode: 'decimal', maxLength: 14 })}</>}
        <label>{kind === 'receita' ? 'O que foi receitado: remédio, dose e por quantos dias' : kind === 'nota' ? 'Anotação' : kind === 'chegada' ? 'De quem ou de onde veio' : kind === 'cobertura' ? 'Touro ou sêmen (opcional)' : drug && !chosen ? 'O que foi aplicado' : 'Observação (opcional)'}{kind === 'receita' || kind === 'nota' ? <textarea id="ev-texto" rows={4} maxLength={1000} value={v.texto ?? ''} onChange={put('texto')} /> : <input id="ev-texto" maxLength={300} value={v.texto ?? ''} onChange={put('texto')} />}</label>
        {kind === 'receita' && field('ate', 'Tratamento até (opcional)', { type: 'date' })}
        {manage && field('data', 'Data', { type: 'date', max: farmDay() })}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy || (drug && !list)}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

const Species_ = ({ value, onChange }: { value: Species; onChange: (s: Species) => void }) => <label>Animal<select id="herd-kind" value={value} onChange={(e) => onChange(e.target.value as Species)}>{SPECIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>;
const Where = ({ pens, pen, onPen, areas, area, onArea, off }: { pens: Pen[]; pen: string; onPen: (v: string) => void; areas: Place[]; area: string; onArea: (v: string) => void; /** Está em um lote: fica onde o lote está. */ off?: boolean }) => <>
  {pens.length > 1 && <label>Curral<select id="herd-pen" value={pen} onChange={(e) => onPen(e.target.value)}>{pens.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
  {!off && <label>Lugar<select id="herd-area" value={area} onChange={(e) => onArea(e.target.value)}><option value="">Sem lugar definido</option>{areas.filter((a) => a.farmId === pen).map((a) => <option key={a.id} value={a.id}>{placeTitle(a)}</option>)}</select></label>}
</>;

export function AnimalForm({ animal, pens, here, areas, herd, onSaved, onMade, onClose }: { /** Terminou um cadastro novo: mostra o QR Code. */ onMade?: (a: Animal) => void; animal?: Animal; pens: Pen[]; here: string; /** Áreas em que ficam animais. */ areas: Place[]; herd: Herd; onSaved: (text: string) => Promise<void>; onClose: () => void }) {
  const mother = herd.animals.find((a) => a.id === animal?.mae), father = herd.animals.find((a) => a.id === animal?.pai), [dad, setDad] = useState(father ? animalTitle(father) : animal?.pai_nome ?? ''), [from, setFrom] = useState<{ de: string; em: string; valor: string } | null>(null), made = useRef<[string, string] | null>(null);
  const [id] = useState(() => animal?.id ?? crypto.randomUUID()), [v, setV] = useState({ numero: animal?.numero ?? '', oficial: animal?.oficial ?? '', nome: animal?.nome ?? '', raca: animal?.raca ?? '', nascimento: animal?.nascimento ?? '', peso: '', observacao: animal?.observacao ?? '' }), [kind, setKind] = useState<Species>(animal?.especie ?? 'bovino'), [sex, setSex] = useState(animal?.sexo ?? 'F'), [milk, setMilk] = useState(animal?.leite ?? false), [pen, setPen] = useState(animal?.curral ?? here), [lot, setLot] = useState(animal?.lote ?? ''), [area, setArea] = useState(animal?.area ?? ''), [mom, setMom] = useState(mother?.id ?? ''), [tried, setTried] = useState(false), { busy, error, act } = useAction(async () => {});
  const put = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }), kg = v.peso.trim() ? parseNum(v.peso) : null, lots = herd.lots.filter((l) => l.curral === pen && (l.ativo || l.id === lot) && fits(l, kind)), wrong = !v.numero.trim() ? 'Informe o número do brinco.' : v.nascimento > farmDay() ? 'O nascimento não pode ser no futuro.' : v.peso.trim() && !((kg ?? 0) > 0) ? 'Confira o peso.' : from && !from.de.trim() ? 'Escreva de quem ou de onde ele veio.' : from && !(from.em && from.em <= farmDay()) ? 'Confira o dia em que ele chegou.' : from?.valor.trim() && parseNum(from.valor) === null ? 'Confira o valor.' : '';
  const save = (more: boolean) => {
    setTried(true);
    if (wrong) return;
    act(async () => {
      const bull = herd.animals.find((a) => a.sexo === 'M' && a.especie === kind && a.id !== id && animalTitle(a) === dad.trim());
      const row = { pai: bull?.id ?? (animal?.pai && !father && !dad.trim() && kind === animal.especie ? animal.pai : null), pai_nome: bull ? '' : dad.trim(), curral: pen, lote: lot || null, area: lot ? (pen === animal?.curral ? animal.area : null) : area || null, numero: v.numero.trim(), oficial: cleanOfficial(v.oficial), nome: v.nome.trim(), especie: kind, raca: v.raca.trim(), sexo: sex, nascimento: v.nascimento || null, mae: mom || (animal?.mae && !mother && kind === animal.especie ? animal.mae : null), leite: sex === 'F' && MILKS.includes(kind) && milk, observacao: v.observacao.trim() };
      herdFail((animal ? await cloud!.from('animais').update(row).eq('id', id) : await cloud!.from('animais').upsert({ id: (made.current ??= [more ? crypto.randomUUID() : id, crypto.randomUUID()])[0], ...row, peso: kg }, { ignoreDuplicates: true })).error);
      if (from && made.current) herdFail((await cloud!.rpc('pecuaria_evento', { p_id: made.current[1], p: { tipo: 'chegada', animal: made.current[0], data: from.em, texto: from.de.trim(), compra: from.valor.trim() ? parseNum(from.valor) : null } })).error);
      const made_ = made.current?.[0] ?? id; made.current = null;
      await onSaved(animal ? 'Animal atualizado.' : `${kindName({ especie: kind, sexo: sex })} ${row.numero} no cadastro.`);
      if (!more) { onClose(); if (!animal) onMade?.({ id: made_, numero: row.numero, nome: row.nome, especie: kind, sexo: sex, nascimento: row.nascimento } as Animal); return; }
      setV({ ...v, numero: '', oficial: '', nome: '', peso: '', observacao: '' }); setTried(false); document.getElementById('herd-number')?.focus();
    });
  };
  return (
    <Modal title={animal ? `Editar ${animalTitle(animal)}` : 'Cadastrar animal'} onClose={busy ? undefined : onClose}>
      <form className="tank-form herd-form" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <div className="two"><Species_ value={kind} onChange={(k) => { setKind(k); setMom(''); if (!herd.lots.some((l) => l.id === lot && fits(l, k))) setLot(''); }} /><label>Número do brinco<input id="herd-number" maxLength={20} autoComplete="off" value={v.numero} onChange={put('numero')} /></label></div>
        <div className="herd-pick" role="group" aria-label="Sexo">{(['F', 'M'] as const).map((s) => <button type="button" key={s} aria-pressed={sex === s} onClick={() => setSex(s)}>{kindName({ especie: kind, sexo: s })}<small>{s === 'F' ? 'Fêmea' : 'Macho'}</small></button>)}</div>
        <div className="two"><label>Nome (opcional)<input maxLength={60} autoComplete="off" value={v.nome} onChange={put('nome')} /></label><label>Raça (opcional)<input maxLength={60} value={v.raca} onChange={put('raca')} placeholder={kind === 'bovino' ? 'Girolando' : ''} /></label></div>
        <div className="two"><label>Nascimento (opcional)<input type="date" max={farmDay()} value={v.nascimento} onChange={put('nascimento')} /></label>{!animal && <label>Peso em kg (opcional)<input inputMode="decimal" maxLength={7} value={v.peso} onChange={put('peso')} /></label>}</div>
        {(kind === 'bovino' || kind === 'bufalo') && <label>Número oficial (opcional)<input id="herd-official" maxLength={40} autoComplete="off" inputMode="numeric" value={v.oficial} onChange={put('oficial')} /><small>O da identificação do governo, se o animal já tiver. Não é o brinco da fazenda.</small></label>}
        {sex === 'F' && MILKS.includes(kind) && <label className="check"><input type="checkbox" checked={milk} onChange={(e) => setMilk(e.target.checked)} />Está dando leite</label>}
        <div className="two"><Where pens={pens} pen={pen} onPen={(p) => { setPen(p); setLot(''); setArea(''); }} areas={areas} area={area} onArea={setArea} off={!!lot} />
          <label>Lote<select id="herd-lot" value={lot} onChange={(e) => setLot(e.target.value)}><option value="">Sem lote</option>{lots.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label></div>
        <Pick id="herd-mom" label="Mãe (opcional)" placeholder="Número ou nome" none="Nenhuma fêmea com este número." list={herd.animals.filter((a) => a.sexo === 'F' && a.especie === kind && a.id !== id).map((a) => ({ id: a.id, name: animalTitle(a), hint: kindName(a), also: bothNumbers(a) }))} value={mom} onChange={setMom} />
        <Pick free id="herd-dad" label="Pai (opcional)" placeholder="Número, nome ou o sêmen" none="Não está no rebanho. Fica só o nome." list={herd.animals.filter((a) => a.sexo === 'M' && a.especie === kind && a.id !== id).map((a) => ({ id: a.id, name: animalTitle(a), hint: kindName(a), also: bothNumbers(a) }))} value={dad} onChange={setDad} />
        {!animal && <label className="check"><input type="checkbox" checked={!!from} onChange={(e) => setFrom(e.target.checked ? { de: '', em: farmDay(), valor: '' } : null)} />Veio de fora, não nasceu aqui</label>}
        {from && <><label>De quem ou de onde<input id="herd-from" maxLength={120} value={from.de} onChange={(e) => setFrom({ ...from, de: e.target.value })} /></label><div className="two"><label>Chegou em<input type="date" max={farmDay()} value={from.em} onChange={(e) => setFrom({ ...from, em: e.target.value })} /></label><label>Quanto custou (R$, opcional)<input inputMode="decimal" maxLength={14} value={from.valor} onChange={(e) => setFrom({ ...from, valor: e.target.value })} /></label></div></>}
        <label>Observação (opcional)<input maxLength={500} value={v.observacao} onChange={put('observacao')} /></label>
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button>{!animal && <button type="button" disabled={busy} onClick={() => save(true)}>Salvar e cadastrar outro</button>}<button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}

/** Quem está no lote: os cadastrados da espécie, neste curral. */
function Members({ list, lots, id, value, onChange }: { list: Animal[]; lots: Lot[]; id: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(''), on = new Set(value), found = text.trim() ? new Set(matches(list.map((a) => ({ id: a.id, name: a.numero, hint: `${a.nome} ${a.raca} ${kindName(a)}`, also: bothNumbers(a) })), text).map((o) => o.id)) : null, shown = list.filter((a) => !found || found.has(a.id)), all = shown.length > 0 && shown.every((a) => on.has(a.id));
  return <div className="lot-pick" role="group" aria-label="Animais do lote">
    <div className="lot-pick-head"><b>{value.length ? `${value.length} ${value.length === 1 ? 'escolhido' : 'escolhidos'}` : 'Nenhum escolhido'}</b><button type="button" onClick={() => onChange(all ? value.filter((x) => !shown.some((a) => a.id === x)) : [...new Set([...value, ...shown.map((a) => a.id)])])}>{all ? 'Tirar todos' : found ? 'Marcar estes' : 'Marcar todos'}</button></div>
    {list.length > 8 && <input type="search" aria-label="Procurar animal" placeholder="Procurar pelo número ou nome" value={text} onChange={(e) => setText(e.target.value)} />}
    <ul>{shown.slice(0, 300).map((a) => { const other = a.lote && a.lote !== id ? lots.find((l) => l.id === a.lote && l.ativo) : null; return <li key={a.id}><label className="check"><input type="checkbox" checked={on.has(a.id)} onChange={(e) => onChange(e.target.checked ? [...value, a.id] : value.filter((x) => x !== a.id))} /><span><b>{animalTitle(a)}</b><small>{[kindName(a), a.raca, a.nascimento && ageOf(a.nascimento), other && (on.has(a.id) ? `sai do lote ${other.nome}` : `está no lote ${other.nome}`)].filter(Boolean).join(', ')}</small></span></label></li>; })}</ul>
    {!shown.length && <p>Nenhum com este número.</p>}{shown.length > 300 && <p>Mostrando 300 de {shown.length}. Procure pelo número para achar os outros.</p>}
  </div>;
}

/** O lote nasce com os animais dele. Só a quantidade serve para quem não numera, como carneiros. */
export function LotForm({ lot, herd, pens, here, areas, onAnimal, onSaved, onClose }: { lot?: Lot; herd: Herd; pens: Pen[]; here: string; areas: Place[]; /** Ainda não há o que escolher: cadastra um animal antes. */ onAnimal?: () => void; onSaved: (text: string, id: string) => Promise<void>; onClose: () => void }) {
  const [id] = useState(() => lot?.id ?? crypto.randomUUID()), [nome, setNome] = useState(lot?.nome ?? ''), [pen, setPen] = useState(lot?.curral ?? here), was = herd.animals.filter((a) => lot && a.lote === lot.id), can = (k: Species, p: string) => herd.animals.filter((a) => (a.curral === p || (lot && a.lote === lot.id)) && (k === 'outro' || a.especie === k));
  const [kind, setKind] = useState<Species>(() => lot?.especie ?? SPECIES.find((s) => can(s.id, here).length)?.id ?? 'bovino'), [count, setCount] = useState(lot?.cabecas ? String(lot.cabecas) : ''), [area, setArea] = useState(lot?.area ?? ''), [ids, setIds] = useState<string[]>(() => was.map((a) => a.id)), [loose, setLoose] = useState(!!lot?.cabecas), [tried, setTried] = useState(false), { busy, error, act } = useAction(async () => {});
  const list = can(kind, pen), chosen = ids.filter((x) => list.some((a) => a.id === x)), name = SPECIES.find((s) => s.id === kind)!.name.toLowerCase(), byCount = loose || !list.length, n = byCount && count.trim() ? parseNum(count) : 0;
  const wrong = !nome.trim() ? 'Dê um nome ao lote.' : n === null || !Number.isInteger(n) || n < 0 ? 'Confira a quantidade de cabeças.' : !lot && !chosen.length && !n ? (list.length ? 'Escolha pelo menos um animal.' : 'Cadastre os animais antes, ou informe a quantidade.') : '';
  return (
    <Modal title={lot ? `Editar ${lot.nome}` : 'Novo lote'} onClose={busy ? undefined : onClose}>
      <form className="tank-form herd-form" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (!wrong) act(async () => { herdFail((await cloud!.rpc('pecuaria_lote', { p_id: id, p: { nome: nome.trim(), especie: kind, cabecas: n, curral: pen, area: area || null }, p_animais: chosen })).error); await onSaved(lot ? 'Lote atualizado.' : `Lote ${nome.trim()} criado.`, id); onClose(); }); }}>
        <div className="two"><label>Nome do lote<input id="lot-name" maxLength={60} autoComplete="off" value={nome} placeholder="Vacas em lactação" onChange={(e) => setNome(e.target.value)} /></label><Species_ value={kind} onChange={setKind} /></div>
        <div className="two"><Where pens={pens} pen={pen} onPen={(p) => { setPen(p); setArea(''); }} areas={areas} area={area} onArea={setArea} /></div>
        {lot && pen !== lot.curral && <p>Os animais escolhidos vão junto para o outro curral.</p>}
        <span className="os-label">Quais animais são deste lote</span>
        {list.length ? <Members list={list} lots={herd.lots} id={id} value={chosen} onChange={setIds} /> : <p className="lot-none">Nenhum animal desta espécie ({name}) cadastrado neste curral. {onAnimal && <button type="button" onClick={onAnimal}>Cadastrar animal</button>}</p>}
        {list.length > 0 && <label className="check"><input type="checkbox" checked={loose} onChange={(e) => setLoose(e.target.checked)} />Este lote também tem animais sem número</label>}
        {byCount && <label>Quantos sem número<input id="lot-count" inputMode="numeric" maxLength={6} value={count} placeholder="0" onChange={(e) => setCount(e.target.value)} /><small>Para carneiros, aves e outros que você não cadastra um por um. Não some aqui os escolhidos acima.</small></label>}
        {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
        {error && <p className="warn" role="alert">{error}</p>}
        <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : 'Salvar'}</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>
      </form>
    </Modal>
  );
}
