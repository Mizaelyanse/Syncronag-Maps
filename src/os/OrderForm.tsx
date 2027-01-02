import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Pick } from '../painel/Pick';
import { Confirm, Modal, useAction } from '../Access';
import { hectares } from '../geo';
import { Icon } from '../Icon';
import { FieldSelect } from '../solo/Review';
import { br, num } from '../solo/store';
import { placeTitle } from '../placeTypes';
import type { Data } from '../types';
import { cloud } from '../cloud';
import { tellOperators } from '../servico/alerts';
import { KindArt } from '../servico/Kinds';
import { HAND_COLOR, kindOf, pct, remeasure, useHerdOnly, herdOnlyText, useOperators, type Service } from '../servico/store';
import { GAP_JOBS } from '../linhas/gaps';
import { plantingAt } from '../planting';
import { Flags, useFuel } from './Fuel';
import { LevelPick } from './Level';
import { PlacePick } from './PlacePick';
import { badYear, check, firsts, FUEL, MEDICINE, HAND, isDraft, kindOfService, LOCAL, tidy, hours, parseNum, SERVICES, span, SPRAY, today, typed, WITH_PRODUCT, COLUMNS as ORDER_COLUMNS, type Folder, type Level, type Machine, type Order, type Setup } from './store';

import { isChem, monthText, review, useBatchesOf } from './batch';
import { closedText, useClosed } from './shut';
import { formOf, mixForms, takeTheirs, type Form, type Mix } from './clash';

type Line = Form['lines'][number];
const ahead = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const label = (m: Machine) => `${m.nome}${m.identificacao ? ` (${m.identificacao})` : ''}`;

/** Abre uma ordem, só com o começo. Ao corrigir uma já fechada, mostra também o fim. O servidor dá o número, baixa o estoque e calcula o custo. */
/** O que já vem preenchido em uma ordem nova. */
export type Seed = { campo?: string; tipo: string; observacao: string; local: string; hand: boolean };
export type Kept = { id?: string; /** Foi para o celular, ou ficou no cronograma. */ sent: boolean; numero: string; to: string; dia: string; /** Pasta do lugar, fora dos talhões. */ folder?: { name: string; fresh: boolean } };
export function OrderForm({ seed, lista = false, data, setup, field, edit: opened, day, spots, folders, painting, linked, onRegister, onStock, onSaved, onCancel }: { seed?: Seed; /** Da Lista de serviços: por dia, sem data nem hora, e dá para deixar para quem puder. */ lista?: boolean; /** Dia tocado no cronograma. */ day?: string; /** Nomes de silos e tonéis, para sugerir o lugar. */ spots: string[]; /** Pastas de lugares que já existem. */ folders: Folder[]; data: Data; setup: Setup; field?: string; edit?: Order; /** O plugin Acompanhamento está ativo. */ painting: boolean; /** Pintura que esta ordem já tem. */ linked?: Service; onRegister: () => void; onStock: () => void; onSaved: (text: string, kept?: Kept) => Promise<void>; onCancel: () => void }) {
  /** A ordem como estava ao abrir. Se outra pessoa mudar, passa a ser a dela, e o que foi escrito aqui continua. */
  const [edit, setEdit] = useState(opened), [mix, setMix] = useState<{ theirs: Order; mix: Mix; pick: string[] } | null>(null), [note, setNote] = useState('');
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [paintId] = useState(() => crypto.randomUUID());
  const haOf = (c: string) => { const f = data.fields.find((x) => x.id === c); return f ? typed(+hectares(f.geometry).toFixed(1)) : ''; };
  const [v, setV] = useState(() => {
    const campo = edit?.campo ?? field ?? (seed ? seed.campo ?? LOCAL : '');
    return {
      campo, tipo: edit?.tipo ?? seed?.tipo ?? '', data: edit?.data ?? day ?? (lista ? today() : ''), inicio: edit?.inicio.slice(0, 5) ?? '', fim: edit?.fim.slice(0, 5) ?? '', area: edit ? typed(edit.area) : haOf(campo),
      funcionario: edit?.funcionario ?? '', maquina: edit?.maquina ?? '', implemento: edit?.implemento ?? '', h1: typed(edit?.hor_inicial), h2: edit?.aberta ? '' : typed(edit?.hor_final), final: edit?.data_final ?? '', horas: typed(edit?.horas),
      observacao: edit?.observacao ?? seed?.observacao ?? '', local: edit?.local ?? seed?.local ?? '',
    };
  });
  /** Braçal: sem máquina, com quantas pessoas precisar. */
  const [hand, setHand] = useState(edit ? !!edit.bracal : seed ? seed.hand : lista), [level, setLevel] = useState<Level | null>(edit ? edit.prioridade ?? null : 2), [team, setTeam] = useState<string[]>(() => (edit ? [edit.funcionario, ...(edit.equipe ?? []).map((x) => x.id)].filter((x): x is string => !!x) : []));
  const outside = hand && v.campo === LOCAL;
  /** Contar falhas e Replantio só existem em talhão com linhas de plantio. */
  const ruled = !!data.rows?.some((r) => r.id === v.campo && r.l.length);
  const [lines, setLines] = useState<Line[]>(() => edit?.ordens_produtos.map((p) => ({ item: p.item, total: typed(p.quantidade) })) ?? []);
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const set = (patch: Partial<typeof v>) => setV((o) => ({ ...o, ...patch }));
  /** Nova ou aberta, fechada, ou das antigas, com horário. */
  const stage = !edit || edit.aberta ? 'aberta' : edit.horas != null ? 'fechada' : 'antiga';
  const text = (k: keyof typeof v) => ({ value: v[k] as string, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) });

  const live = <T extends { id: string; ativo: boolean }>(list: T[], ...keep: (string | null | undefined)[]) => list.filter((x) => x.ativo || keep.includes(x.id));
  const workers = live(setup.workers, edit?.funcionario, ...(edit?.equipe ?? []).map((x) => x.id)), machines = live(setup.machines.filter((m) => m.classe === 'maquina'), edit?.maquina), tools = live(setup.machines.filter((m) => m.classe === 'implemento'), edit?.implemento);
  const keep = new Set(edit?.ordens_produtos.map((p) => p.item)), products = setup.items.filter((i) => i.categoria !== FUEL && i.categoria !== MEDICINE && (i.ativo || keep.has(i.id)));
  const machine = hand ? undefined : machines.find((m) => m.id === v.maquina), drone = machine?.tipo === 'Drone';
  const time = hours({ inicio: v.inicio, fim: v.fim }), h1 = parseNum(v.h1), h2 = parseNum(v.h2), run = h1 !== null && h2 !== null ? h2 - h1 : null, area = parseNum(v.area) ?? 0;
  const engine = !!machine && !drone, tank = useFuel(setup.items, setup.barrels, edit), fuel = tank(stage === 'aberta' ? undefined : machine, run);
  const spray = !hand && SPRAY.includes(v.tipo), showProducts = (!hand && WITH_PRODUCT.includes(v.tipo)) || lines.length > 0;
  // ao corrigir, o que esta ordem já tinha tirado volta antes de sair de novo
  const back = useMemo(() => new Map(edit?.ordens_produtos.map((p) => [p.item, p.quantidade])), [edit]);
  const stock = (i: string) => (setup.items.find((x) => x.id === i)?.saldo ?? 0) + (back.get(i) ?? 0);

  // pintura do talhão, no fim da ordem
  /** O operador já começou: troca-se a pessoa, a largura, o dia e o recado, e a pintura continua. Talhão e serviço não mudam. */
  const begun = !!linked && !hand && linked.status !== 'programado' && linked.status !== 'feito';
  const group = SERVICES.find((g) => g.list.includes(v.tipo)), kind = hand ? (v.tipo ? 'outro' : undefined) : kindOfService(v.tipo), /** Com o Acompanhamento ativo, toda ordem aberta vai para o operador. Depois que ele começa, a pintura não muda mais. */ program = painting && stage === 'aberta' && !!kind && (!linked || linked.status === 'programado' || begun);
  const list = useOperators(painting), operators = list ?? [], tool = tools.find((t) => t.id === v.implemento);
  const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  /** Com que usuário de operador este funcionário entra. Sem vínculo, vale o nome igual. */
  const operatorOf = (w?: { nome: string; usuario: string | null }) => w && (operators.find((o) => o.id === w.usuario) ?? operators.find((o) => plain(o.nome) === plain(w.nome)));
  // operador que ainda não está em Cadastros também aparece: o cadastro é feito junto com a ordem
  const taken = new Set(workers.map((w) => operatorOf(w)?.id)), others = painting && stage === 'aberta' ? operators.filter((o) => !taken.has(o.id)) : [];
  const newIds = useRef(new Map<string, string>()), newId = (k: string) => { const m = newIds.current; if (!m.has(k)) m.set(k, crypto.randomUUID()); return m.get(k)!; };
  /** Quem vai fazer. No mecanizado é um só. */
  const crew = (hand ? team : v.funcionario ? [v.funcionario] : []).map((key) => { const fresh = others.find((o) => `novo:${o.id}` === key), w = workers.find((x) => x.id === key); return { key, fresh, nome: fresh?.nome ?? w?.nome ?? '', operator: fresh ?? operatorOf(w) }; });
  const herdOnly = useHerdOnly(painting), far = crew.filter((c) => c.operator && herdOnly.includes(c.operator.id)).map((c) => c.nome);
  const goesTo = crew.length ? firsts(crew.map((c) => c.nome)) : lista ? 'quem puder' : undefined, blocked = crew.find((c) => !c.operator);
  const [paint, setPaint] = useState<{ largura: string | null; cultura: string | null; recado: string }>({ recado: linked?.recado ?? '', largura: linked ? typed(linked.largura) : null, cultura: linked?.cultura ?? null });
  const width = tool?.largura ?? machine?.largura ?? null, largura = hand ? '3' : paint.largura ?? typed(width ?? (kind ? kindOf(kind).width : null)), cultura = paint.cultura ?? (v.campo ? plantingAt(data, v.campo, data.seasonId).cropId : '') ?? '';

  /** Lotes que esta ordem já usou: ao corrigir, voltam antes de sair de novo. */
  const shares = useMemo(() => (edit?.ordens_produtos ?? []).flatMap((p) => p.lotes ?? []), [edit]), usedLots = useBatchesOf(edit?.ordens_produtos), shut = useClosed();
  const lots = useMemo(() => [...setup.batches.filter((b) => !usedLots.some((u) => u.id === b.id)), ...usedLots].map((b) => ({ ...b, saldo: b.saldo + shares.filter((s) => s.id === b.id).reduce((n, s) => n + Number(s.q), 0) })), [setup, usedLots, shares]);
  const crop = v.campo && !outside ? data.crops.find((c) => c.id === plantingAt(data, v.campo, data.seasonId).cropId) : undefined, closedAt = stage === 'aberta' && !outside ? shut.get(v.campo) : undefined;
  /** O que dizer antes de enviar. Nada impede: o que é grave pede um motivo. */
  const sure = review({ lines: lines.filter((l) => l.item).map((l) => ({ item: l.item, q: parseNum(l.total) ?? 0, first: l.lote ? [l.lote] : shares.map((s) => s.id) })), items: setup.items.map((i) => ({ ...i, saldo: stock(i.id) })), batches: lots, day: v.data || today(), coffee: plain(crop?.name ?? '').includes('cafe'), closed: closedAt && closedText(closedAt.ate) });
  const grave = sure.notes.filter((n) => n.level === 'para'), lacks = sure.notes.filter((n) => n.level === 'falta'), know = sure.notes.filter((n) => n.level === 'saiba'), [why, setWhy] = useState(edit?.ciente?.motivo ?? ''), [more, setMore] = useState(false);

  function problem(): string {
    if (!v.campo) return hand ? 'Escolha onde vai ser o serviço.' : 'Escolha o talhão.';
    if (outside && !v.local.trim()) return 'Escreva o lugar, como Silo 2 ou Curral.';
    if (!v.tipo) return 'Escolha o serviço.';
    if (hand && GAP_JOBS.includes(v.tipo) && !ruled) return `${v.tipo} precisa das linhas de plantio. Desenhe antes as linhas deste talhão, na ferramenta Linhas.`;
    if (!v.data) return 'Escolha a data de início.';
    if (badYear(v.data)) return badYear(v.data);
    if (stage === 'antiga' && (!v.inicio || !v.fim)) return 'Preencha a hora de início e a hora final.';
    if (stage === 'fechada' && !(v.final >= v.data && v.final <= today())) return 'Confira a data final: ela não pode ser antes do início nem no futuro.';
    if (v.data > (stage === 'aberta' ? ahead(60) : today())) return stage === 'aberta' ? 'Programe para no máximo 60 dias à frente.' : 'A data não pode ser no futuro.';
    if (program) {
      const w = parseNum(largura);
      if (!list) return 'Ainda estou carregando os operadores. Espere um instante e toque de novo.';
      if (blocked) return `${blocked.nome || 'Esta pessoa'} não está ligado a um operador. Em Cadastros, Funcionários, toque em Editar e escolha o operador dele. Se ele ainda não tem acesso, crie em Usuários da empresa.`;
      if (w === null || !(w >= 0.5 && w <= 60)) return 'Confira a largura de trabalho: de 0,5 a 60 metros.';
      if (kind === 'plantio' && !cultura) return 'Escolha a cultura que vai ser plantada.';
    }
    if (!hand && !(area > 0)) return 'Confira a área trabalhada.';
    if (!crew.length && !lista) return hand ? 'Escolha pelo menos uma pessoa.' : 'Escolha o funcionário que fez o serviço.';
    if (engine && stage === 'aberta' && h1 !== null && !(h1 >= 0)) return 'Confira o horímetro inicial.';
    if (engine && stage !== 'aberta') {
      if ((h1 === null) !== (h2 === null)) return 'Preencha o horímetro inicial e o final, ou deixe os dois vazios.';
      if (h1 !== null && !(h1 >= 0 && h2! >= h1)) return 'O horímetro final não pode ser menor que o inicial.';
      if (fuel.wrong) return fuel.wrong;
    }
    if (stage === 'fechada' && !lista && !(engine && h1 !== null) && !((parseNum(v.horas) ?? -1) >= 0)) return 'Informe quantas horas foram trabalhadas.';
    if (spray && !lista && !lines.length) return 'Informe pelo menos um produto aplicado.';
    if (lines.some((l) => !l.item || !((parseNum(l.total) ?? 0) > 0))) return 'Escolha cada produto e a quantidade usada.';
    if (new Set(lines.map((l) => l.item)).size < lines.length) return 'O mesmo produto está em duas linhas. Junte em uma só.';
    if (grave.length && why.trim().length < 3) return 'Escreva o motivo para enviar assim.';
    if (v.tipo === 'Outro serviço' && !v.observacao.trim()) return lista ? 'Escreva qual é o serviço.' : 'Na observação, diga qual foi o serviço.';
    return '';
  }
  /** A pasta que já existe com este nome, ou uma nova. */
  const known = outside ? folders.find((f) => plain(f.name) === plain(v.local)) : undefined, place = outside && v.local.trim() ? { name: known?.name ?? tidy(v.local), fresh: !known } : undefined;
  const wrong = problem();
  const flagged = stage === 'aberta' ? [] : fuel.flagged;
  const [asking, setAsking] = useState(false);
  /** Veio do cronograma ou já estava guardada: o botão principal guarda. */
  const planning = !lista && program && !linked && (!!day || (!!edit && isDraft(edit)));
  function send(sending: boolean) {
    setTried(true);
    if (wrong) return;
    if (flagged.length) setAsking(true); else save(sending);
  }
  function save(sending: boolean) {
    setNote('');
    act(async () => {
      for (const c of crew) if (c.fresh) check((await cloud!.from('ordens_funcionarios').upsert({ id: newId(c.key), nome: c.fresh.nome, cargo: 'Operador', usuario: c.fresh.id }, { ignoreDuplicates: true })).error);
      const wide = parseNum(largura), again = begun && linked && wide !== null && wide !== linked.largura && kind !== 'outro' ? await remeasure(linked, wide) : null;
      const ids = crew.map((c) => (c.fresh ? newId(c.key) : c.key));
      const put = (seen: string | null) => cloud!.rpc(program ? 'ordem_programar' : 'ordem_salvar', { p_id: id, p_editar: !!edit, ...(program && { p_servico: { id: paintId, tipo: kind, largura: parseNum(largura), operador: crew[0]?.operator!.id ?? null, equipe: hand ? crew.map((c) => c.operator!.id) : [], recado: paint.recado.trim() || null, cultura: kind === 'plantio' ? cultura : null, ...(again !== null && { feito: again }) }, p_enviar: sending }), p: {
        ...(edit && { visto: seen }), campo: v.campo, safra: data.seasonId, tipo: v.tipo, data: v.data, ...(stage === 'antiga' ? { inicio: v.inicio, fim: v.fim } : { etapa: stage }), ...(stage === 'fechada' && { data_final: v.final, horas: parseNum(v.horas) }), area: hand ? null : area, ...(lista && { por_dia: true }), funcionario: ids[0] ?? null, equipe: ids.slice(1), bracal: hand || null, prioridade: level, local: place?.name ?? null, maquina: (!hand && v.maquina) || null, implemento: (!hand && v.implemento) || null,
        hor_inicial: engine ? h1 : null, hor_final: engine && stage !== 'aberta' ? h2 : null, ...fuel.send,
        observacao: v.observacao.trim(), produtos: lines.map((l) => ({ item: l.item, quantidade: parseNum(l.total), ...(l.lote && { lote: l.lote }) })), ...(grave.length > 0 && { ciente: { avisos: [...grave, ...lacks].map((n) => `${n.title}. ${n.text}`.slice(0, 200)).slice(0, 20), motivo: why.trim() } }),
      } });
      let { data: numero, error } = await put(edit?.mudou_em ?? null);
      // a ordem mudou enquanto estava aberta: às vezes foi só o operador que começou, e nada do que está aqui
      for (let k = 0; edit && error?.message.includes('OS_MUDOU') && k < 3; k++) { const now = await meet(); if (!now) return; ({ data: numero, error } = await put(now.mudou_em ?? null)); }
      check(error);
      if (program && sending) tellOperators([begun ? linked!.id : paintId]);
      await onSaved(`OS ${numero} ${edit ? 'corrigida' : 'registrada'}${program && sending ? ` e enviada para ${goesTo}` : ''}.`, program ? { id, sent: sending, numero, to: goesTo!, dia: v.data, folder: place } : undefined);
    });
  }
  /** O que está na tela agora, e como pôr outra coisa no lugar. */
  const mine = (): Form => ({ v, hand, level, team, lines, fuel: tank.v });
  const fill = (f: Form) => { setV(f.v); setHand(f.hand); setLevel(f.level); setTeam(f.team); setLines(f.lines); tank.put(f.fuel); };
  const names = { place: (c: string) => { const f = data.fields.find((x) => x.id === c); return f ? `Talhão ${f.number}` : ''; }, people: setup.workers, machines: setup.machines, items: setup.items };
  /** Outra pessoa gravou esta ordem enquanto ela estava aberta aqui. Verdadeiro: nada do formulário mudou, e dá para gravar. */
  async function meet(): Promise<Order | null> {
    const { data: got, error } = await cloud!.from('ordens').select(ORDER_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw new Error('Não consegui gravar. Verifique a internet e tente de novo.');
    if (!got) throw new Error('Esta ordem foi excluída por outra pessoa.');
    const now = got as unknown as Order;
    if (now.aberta !== edit!.aberta) throw new Error(now.aberta ? 'Outra pessoa reabriu esta ordem. Volte e abra de novo para corrigir.' : 'Outra pessoa finalizou esta ordem enquanto ela estava aberta aqui. Volte e abra de novo para corrigir.');
    const m = mixForms(formOf(edit!), mine(), formOf(now), names);
    if (!m.joined.length && !m.clash.length) return now;
    setMix({ theirs: now, mix: m, pick: [] });
    return null;
  }
  const join = () => { const m = mix!; fill(takeTheirs(m.mix.form, formOf(m.theirs), m.pick)); setEdit(m.theirs); setMix(null); setNote('Juntei as mudanças. Confira e salve.'); };
  const line = (i: number, patch: Partial<Line>) => setLines((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  if (!workers.length && !painting) return (
    <div className="os-first"><Icon name="users" /><h2>Antes, faça os cadastros</h2><p className="solo-soft">Para lançar uma ordem, o sistema precisa saber quem fez o serviço. Cadastre os funcionários, as máquinas e os implementos da fazenda.</p><div className="row"><button className="primary" onClick={onRegister}>Abrir cadastros</button><button onClick={onCancel}>Voltar</button></div></div>
  );
  return (
    <form className="os-form sheetless" onSubmit={(e: FormEvent) => { e.preventDefault(); send(!planning); }} noValidate>
      {stage === 'aberta' && <div className="os-style" role="group" aria-label="Tipo de serviço">{([[false, 'Mecanizado', 'Com máquina'], [true, 'Braçal', 'Sem máquina, uma ou mais pessoas']] as const).map(([h, name, hint]) => <button type="button" key={name} aria-pressed={hand === h} disabled={!!linked && linked.status !== 'programado'} onClick={() => { if (hand === h) return; setHand(h); set({ tipo: '', ...(v.campo === LOCAL && { campo: '' }) }); setTeam(v.funcionario ? [v.funcionario] : team); }}><KindArt kind="trator" hand={h} color={h ? HAND_COLOR : kindOf('preparo').color} /><b>{name}</b><small>{hint}</small></button>)}</div>}
      <fieldset><legend>Serviço</legend>
        {outside ? <PlacePick value={v.local} folders={folders} ideas={[...spots, ...data.places.filter((p) => p.farmId === data.farmId).map(placeTitle)]} onChange={(local) => set({ local })} />
          : <label>Talhão<FieldSelect data={data} value={v.campo} label="Talhão" onChange={(campo) => { if (!begun) set({ campo, area: haOf(campo) }); }} /></label>}
        {hand && stage === 'aberta' && <button type="button" className="os-link" onClick={() => set({ campo: outside ? '' : LOCAL })}>{outside ? 'É em um talhão' : 'Outro lugar, fora dos talhões'}</button>}
        {hand ? <div className="os-wide"><span className="os-label">Serviço</span><div className="os-hand">{[...HAND, ...(ruled || GAP_JOBS.includes(v.tipo) ? GAP_JOBS : []), ...(v.tipo && !HAND.includes(v.tipo) && !GAP_JOBS.includes(v.tipo) ? [v.tipo] : [])].map((x) => <button type="button" key={x} aria-pressed={v.tipo === x} onClick={() => set({ tipo: x })}>{x}</button>)}</div></div> : <div className="os-wide"><span className="os-label">Serviço</span><div className="sv-kinds os-kinds">{SERVICES.map((g) => <button type="button" key={g.kind} aria-pressed={group === g} disabled={begun && group !== g} onClick={() => { if (group !== g) set({ tipo: g.list[0] }); }}><KindArt kind={g.kind} color={g.kind === 'outro' ? '#6b7280' : kindOf(g.kind).color} /><b>{g.name}</b></button>)}</div></div>}
        {!hand && group && group.list.length > 1 && <label>Qual, exatamente<select {...text('tipo')}>{group.list.map((x) => <option key={x}>{x}</option>)}</select></label>}
        {!(lista && stage === 'aberta') && <label>{stage === 'antiga' ? 'Data' : 'Data de início'}<input type="date" max={stage === 'aberta' ? ahead(60) : today()} {...text('data')} /></label>}
        {stage === 'fechada' && <label>Data final<input type="date" min={v.data} max={today()} {...text('final')} /></label>}
        {!hand && <label>Área trabalhada (ha)<input inputMode="decimal" maxLength={10} {...text('area')} /></label>}
        {stage === 'aberta' && <div className="os-wide"><span className="os-label">Prioridade</span><LevelPick value={level} onChange={setLevel} /></div>}
        {stage === 'antiga' && <>
        <label>Hora de início<input type="time" {...text('inicio')} /></label>
        <label>Hora final<input type="time" {...text('fim')} /></label>
        {time > 0 && <p className="os-wide">{span(time)} de trabalho{v.fim < v.inicio && ', virando a noite'}.</p>}
        </>}
      </fieldset>
      <fieldset><legend>{stage === 'aberta' ? 'Quem vai fazer e com o quê' : 'Quem fez e com o quê'}</legend>
        {hand ? <div className="os-wide"><span className="os-label">{lista ? 'Escolha uma ou mais pessoas, ou deixe para quem puder.' : 'Escolha uma ou mais pessoas. A ordem vai para todas.'}</span><div className="os-team">
          {lista && <label className="check"><input type="checkbox" checked={!team.length} onChange={() => setTeam([])} />Quem puder</label>}
          {[...workers.map((w) => ({ key: w.id, nome: w.nome, off: program && !!list && !operatorOf(w) })), ...others.map((o) => ({ key: `novo:${o.id}`, nome: o.nome, off: false }))].map((x) => <label key={x.key} className="check"><input type="checkbox" checked={team.includes(x.key)} disabled={x.off && !team.includes(x.key)} onChange={(e) => setTeam(e.target.checked ? [...team, x.key] : team.filter((k) => k !== x.key))} />{x.nome}{x.off && ' (sem acesso de operador)'}</label>)}
          {program && !list && <p className="solo-soft">Carregando.</p>}</div></div> : <label>{program ? 'Operador' : 'Funcionário'}<select {...text('funcionario')}><option value="" disabled={!lista}>{program && !list ? 'Carregando' : lista ? 'Quem puder' : program ? 'Escolha o operador' : 'Escolha o funcionário'}</option>
          {workers.map((w) => { const off = program && !!list && !operatorOf(w); return <option key={w.id} value={w.id} disabled={off}>{w.nome}{off && ' (sem acesso de operador)'}</option>; })}
          {others.map((o) => <option key={o.id} value={`novo:${o.id}`}>{o.nome}</option>)}</select></label>}
        {!hand && <>
        <label>Máquina<select value={v.maquina} onChange={(e) => { const m = machines.find((x) => x.id === e.target.value); set({ maquina: e.target.value, h1: typed(m?.horimetro), h2: '' }); }}><option value="">Nenhuma</option>{machines.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        <label>Implemento<select {...text('implemento')}><option value="">Nenhum</option>{tools.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        </>}
        {stage === 'aberta' && engine && !lista && <label>Horímetro inicial<input inputMode="decimal" maxLength={10} {...text('h1')} /></label>}
        {stage === 'fechada' && !lista && !(engine && h1 !== null) && <label>Horas trabalhadas<input inputMode="decimal" maxLength={8} {...text('horas')} /></label>}
        {stage === 'aberta' && !outside && far.length > 0 && <p className="warn os-wide" role="alert">{herdOnlyText(far)}</p>}
        <button type="button" className="os-link" onClick={onRegister}>Não achou? Cadastrar</button>
      </fieldset>
      {engine && stage !== 'aberta' && <fieldset><legend>Horímetro e diesel</legend>
        <label>Horímetro inicial<input inputMode="decimal" maxLength={10} {...text('h1')} /></label>
        <label>Horímetro final<input inputMode="decimal" maxLength={10} {...text('h2')} /></label>
        {(run ?? 0) > 0 && <p className="os-wide">{num(run!, 1)} h no horímetro{fuel.gasto ? `, ${num(fuel.gasto / run!, 1)} L por hora` : ''}.{fuel.guess !== null && ` O consumo da máquina dá ${typed(+fuel.guess.toFixed(1))} L, que já vem sugerido.`}</p>}
        {stage === 'antiga' && (run ?? 0) > time + 1 && time > 0 && <p className="os-wide">Confira o horímetro: ele andou {num(run!, 1)} h, e o serviço durou {span(time)}.</p>}
        {fuel.fields}
      </fieldset>}
      {showProducts ? <fieldset className="os-products"><legend>{stage === 'aberta' ? 'Produtos' : 'Produtos usados'}</legend>
        {lista && spray && !lines.length && stage === 'aberta' && <p className="solo-soft">Se não souber a quantidade agora, o operador informa ao terminar.</p>}
        {!products.length ? <div className="pair"><Icon name="lock" /><div><p>{spray ? 'Este serviço depende do Estoque.' : 'O Estoque ainda está vazio.'} Cadastre primeiro os produtos que a fazenda tem, para a ordem descontar a quantidade certa.</p><button type="button" onClick={onStock}>Abrir o Estoque</button></div></div> : <>
          {lines.map((l, i) => { const item = products.find((p) => p.id === l.item), total = parseNum(l.total), have = item ? stock(item.id) : 0; return (
            <div className="os-product" key={i}>
              <Pick key={lines.length} id={`os-item-${i}`} label="Produto" placeholder="Escreva o nome do produto" eager none="Nenhum produto com este nome no Estoque." list={products.map((p) => ({ id: p.id, name: p.nome, hint: `tem ${num(stock(p.id))} ${p.unidade}`, also: p.categoria }))} value={l.item} onChange={(item) => line(i, { item, lote: undefined })} />
              <label>{item?.unidade ?? 'Dose'} por ha<Dose total={total} area={area} onTotal={(t) => line(i, { total: t })} /></label>
              <label>Total{item && ` (${item.unidade})`}<input inputMode="decimal" maxLength={12} value={l.total} onChange={(e) => line(i, { total: e.target.value })} /></label>
              <button type="button" aria-label="Tirar este produto" onClick={() => setLines((x) => x.filter((_, k) => k !== i))}><Icon name="close" /></button>
              {item && isChem(item) && lots.filter((b) => b.item === item.id && b.saldo > 0).length > 1 && <label className="os-batch">Lote<select value={l.lote ?? ''} onChange={(e) => line(i, { lote: e.target.value || undefined })}><option value="">O que vence antes</option>{lots.filter((b) => b.item === item.id && b.saldo > 0).map((b) => <option key={b.id} value={b.id}>{[b.lote || 'Sem número', b.validade && `vale até ${monthText(b.validade)}`, `tem ${num(b.saldo, 3)} ${item.unidade}`].filter(Boolean).join(', ')}</option>)}</select></label>}
              {item && (total ?? 0) > have && <p className="warn">O estoque tem só {num(have)} {item.unidade}. Registre a entrada no Estoque ou corrija a quantidade.</p>}
            </div>); })}
          <div className="row"><button type="button" onClick={() => setLines([...lines, { item: '', total: '' }])}>{lines.length ? 'Outro produto' : 'Adicionar produto'}</button><button type="button" className="os-link" onClick={onStock}>Abrir o Estoque</button></div>
        </>}
      </fieldset> : v.tipo && <button type="button" className="os-link" onClick={() => setLines([{ item: '', total: '' }])}>Usou algum produto do estoque?</button>}
      <label>{v.tipo === 'Outro serviço' ? (lista ? 'O que precisa ser feito' : 'Qual é o serviço') : program ? 'Observação da ordem (opcional, o operador não vê)' : 'Observação (opcional)'}<textarea rows={2} maxLength={1000} {...text('observacao')} /></label>
      {linked && !program && stage === 'aberta' && <p className="os-note">{goesTo ?? 'O operador'} já começou este serviço. A correção vale para a ordem, e o que ele está fazendo não muda.</p>}
      {begun && <p className="os-note">Este serviço já começou, com {pct(linked!.feito)} feito. Dá para trocar o operador, a largura, o dia e o recado. A pintura continua. O talhão e o tipo de serviço não mudam.</p>}
      {program && <fieldset className="os-paint on"><legend>No celular do operador</legend>
        <label className="os-wide">Recado para {goesTo ?? 'o operador'} ler antes de iniciar (opcional)<textarea id="recado" rows={3} maxLength={300} value={paint.recado} placeholder="Passe a trincha no meio, como combinamos hoje cedo." onChange={(e) => setPaint({ ...paint, recado: e.target.value })} /></label>
        {!hand && kind !== 'outro' && <label>Largura de trabalho (m)<input inputMode="decimal" maxLength={5} value={largura} onChange={(e) => setPaint({ ...paint, largura: e.target.value })} /></label>}
        {kind === 'plantio' && <label>Cultura<select value={cultura} onChange={(e) => setPaint({ ...paint, cultura: e.target.value })}><option value="" disabled>Escolha a cultura</option>{data.crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {!lista && <p className="os-wide"><b>Enviar agora</b> manda na hora para {goesTo ?? 'quem você escolher'}. <b>Guardar no cronograma</b> deixa pronta para você enviar tudo de uma vez depois. {hand ? 'No celular, a pessoa vê no cronograma e, no fim, pede para finalizar. Quem fecha é você.' : kind === 'outro' ? 'Este tipo não tem porcentagem: o mapa mostra por onde ele passou.' : width === null ? 'Com a largura no cadastro do implemento ou da máquina, ela já vem preenchida.' : ''}</p>}
        {list && !list.length && <p className="warn os-wide">Nenhum operador cadastrado. Cadastre em Usuários da empresa.</p>}
      </fieldset>}
      {(grave.length > 0 || lacks.length > 0 || sure.used || know.length > 0) && <div className="os-review" role="group" aria-label="Antes de enviar">
        {[...grave, ...lacks].map((n) => <div key={n.title + n.text} className={n.level}><p><b>{n.title}</b><span>{n.text}</span></p></div>)}
        {!grave.length && !lacks.length && <div className="ok"><p><b>Tudo certo para enviar</b>{sure.used && <span>{sure.used}</span>}</p>{know.length > 0 && <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fechar' : 'Ver'}</button>}</div>}
        {(more || grave.length + lacks.length > 0) && know.map((n) => <div key={n.title + n.text}><p><b>{n.title}</b><span>{n.text}</span></p></div>)}
        {grave.length > 0 && <label>Motivo para enviar assim<input maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} /><small className="solo-soft">Fica gravado com o seu nome, e a Diretoria é avisada.</small></label>}
      </div>}
      <Flags list={flagged} />
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      {note && !error && <p className="done" role="status">{note}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : grave.length && !planning ? (stage === 'aberta' && program ? 'Enviar mesmo assim' : 'Salvar mesmo assim') : planning ? 'Guardar no cronograma' : begun || (lista && edit) ? 'Salvar correção' : lista ? 'Colocar na lista' : program || (painting && !edit) ? `Enviar agora para ${goesTo ?? 'o operador'}` : edit ? 'Salvar correção' : 'Registrar ordem'}</button>{!lista && (program || (painting && !edit)) && !linked && <button type="button" disabled={busy} onClick={() => send(planning)}>{planning ? 'Enviar agora' : 'Guardar no cronograma'}</button>}<button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>{edit && !lista && <span className="solo-soft">Lançada para {br(edit.data)}</span>}</div>
      {asking && <Confirm title="Gravar mesmo assim?" text={`Esta ordem ficará sinalizada na auditoria, com o seu nome e a hora. ${flagged.join(' ')} Se foi engano, volte e corrija.`} ok="Gravar e sinalizar" onYes={() => save(!planning)} onClose={() => setAsking(false)} />}
      {mix && <Modal title="Outra pessoa mudou esta OS" onClose={() => setMix(null)}>
        <p>Enquanto ela estava aberta aqui, outra pessoa gravou uma mudança. Nada foi perdido.</p>
        {mix.mix.joined.length > 0 && <><h3>Vai entrar junto com o seu</h3><dl className="os-facts">{mix.mix.joined.map((x) => <div key={x.name}><dt>{x.name}</dt><dd>{x.to}</dd></div>)}</dl></>}
        {mix.mix.clash.length > 0 && <><h3>Vocês dois mudaram. Qual fica?</h3>{mix.mix.clash.map((x) => { const other = mix.pick.includes(x.key), pick = (o: boolean) => setMix({ ...mix, pick: o ? [...mix.pick, x.key] : mix.pick.filter((k) => k !== x.key) }); return <div key={x.key} className="clash" role="group" aria-label={x.name}><b>{x.name}</b><button type="button" aria-pressed={!other} onClick={() => pick(false)}><small>O seu</small>{x.mine}</button><button type="button" aria-pressed={other} onClick={() => pick(true)}><small>Da outra pessoa</small>{x.theirs}</button></div>; })}</>}
        <div className="row"><button type="button" className="primary" onClick={join}>Juntar e conferir</button><button type="button" onClick={() => setMix(null)}>Voltar</button></div>
      </Modal>}
    </form>
  );
}

/** Dose por hectare: muda o total, e acompanha quando o total muda. */
function Dose({ total, area, onTotal }: { total: number | null; area: number; onTotal: (t: string) => void }) {
  const [own, setOwn] = useState<string | null>(null);
  return <input inputMode="decimal" maxLength={10} value={own ?? (total && area ? typed(total / area) : '')} onBlur={() => setOwn(null)} onChange={(e) => { setOwn(e.target.value); const d = parseNum(e.target.value); if (d !== null && d >= 0 && area) onTotal(typed(d * area)); }} />;
}
