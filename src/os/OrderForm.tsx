import { useMemo, useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import { hectares } from '../geo';
import { Icon } from '../Icon';
import { FieldSelect } from '../solo/Review';
import { br, num } from '../solo/store';
import type { Data } from '../types';
import { cloud } from '../cloud';
import { tellOperator } from '../servico/alerts';
import { KindArt } from '../servico/Kinds';
import { kindOf, useOperators, type Service } from '../servico/store';
import { plantingAt } from '../planting';
import { Flags, useFuel } from './Fuel';
import { check, FUEL, kindOfService, hours, parseNum, SERVICES, span, SPRAY, today, typed, WITH_PRODUCT, type Machine, type Order, type Setup } from './store';

type Line = { item: string; total: string };
const ahead = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const label = (m: Machine) => `${m.nome}${m.identificacao ? ` (${m.identificacao})` : ''}`;

/** Abre uma ordem, só com o começo. Ao corrigir uma já fechada, mostra também o fim. O servidor dá o número, baixa o estoque e calcula o custo. */
export function OrderForm({ data, setup, field, edit, painting, linked, onRegister, onStock, onSaved, onCancel }: { data: Data; setup: Setup; field?: string; edit?: Order; /** O plugin Acompanhamento está ativo. */ painting: boolean; /** Pintura que esta ordem já tem. */ linked?: Service; onRegister: () => void; onStock: () => void; onSaved: (text: string, sent?: { numero: string; to: string }) => Promise<void>; onCancel: () => void }) {
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [paintId] = useState(() => crypto.randomUUID());
  const haOf = (c: string) => { const f = data.fields.find((x) => x.id === c); return f ? typed(+hectares(f.geometry).toFixed(1)) : ''; };
  const [v, setV] = useState(() => {
    const campo = edit?.campo ?? field ?? '';
    return {
      campo, tipo: edit?.tipo ?? '', data: edit?.data ?? '', inicio: edit?.inicio.slice(0, 5) ?? '', fim: edit?.fim.slice(0, 5) ?? '', area: edit ? typed(edit.area) : haOf(campo),
      funcionario: edit?.funcionario ?? '', maquina: edit?.maquina ?? '', implemento: edit?.implemento ?? '', h1: typed(edit?.hor_inicial), h2: edit?.aberta ? '' : typed(edit?.hor_final), final: edit?.data_final ?? '', horas: typed(edit?.horas),
      observacao: edit?.observacao ?? '',
    };
  });
  const [lines, setLines] = useState<Line[]>(() => edit?.ordens_produtos.map((p) => ({ item: p.item, total: typed(p.quantidade) })) ?? []);
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const set = (patch: Partial<typeof v>) => setV((o) => ({ ...o, ...patch }));
  /** Nova ou aberta, fechada, ou das antigas, com horário. */
  const stage = !edit || edit.aberta ? 'aberta' : edit.horas != null ? 'fechada' : 'antiga';
  const text = (k: keyof typeof v) => ({ value: v[k] as string, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) });

  const live = <T extends { id: string; ativo: boolean }>(list: T[], keep?: string | null) => list.filter((x) => x.ativo || x.id === keep);
  const workers = live(setup.workers, edit?.funcionario), machines = live(setup.machines.filter((m) => m.classe === 'maquina'), edit?.maquina), tools = live(setup.machines.filter((m) => m.classe === 'implemento'), edit?.implemento);
  const keep = new Set(edit?.ordens_produtos.map((p) => p.item)), products = setup.items.filter((i) => i.categoria !== FUEL && (i.ativo || keep.has(i.id)));
  const machine = machines.find((m) => m.id === v.maquina), drone = machine?.tipo === 'Drone';
  const time = hours({ inicio: v.inicio, fim: v.fim }), h1 = parseNum(v.h1), h2 = parseNum(v.h2), run = h1 !== null && h2 !== null ? h2 - h1 : null, area = parseNum(v.area) ?? 0;
  const engine = !!machine && !drone, fuel = useFuel(setup.items, edit)(stage === 'aberta' ? undefined : machine, run);
  const spray = SPRAY.includes(v.tipo), showProducts = WITH_PRODUCT.includes(v.tipo) || lines.length > 0;
  // ao corrigir, o que esta ordem já tinha tirado volta antes de sair de novo
  const back = useMemo(() => new Map(edit?.ordens_produtos.map((p) => [p.item, p.quantidade])), [edit]);
  const stock = (i: string) => (setup.items.find((x) => x.id === i)?.saldo ?? 0) + (back.get(i) ?? 0);

  // pintura do talhão, no fim da ordem
  const group = SERVICES.find((g) => g.list.includes(v.tipo)), kind = kindOfService(v.tipo), /** Com o Acompanhamento ativo, toda ordem aberta vai para o operador. Depois que ele começa, a pintura não muda mais. */ program = painting && stage === 'aberta' && !!kind && (!linked || linked.status === 'programado');
  const list = useOperators(painting), operators = list ?? [], worker = workers.find((w) => w.id === v.funcionario), tool = tools.find((t) => t.id === v.implemento);
  const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  /** Com que usuário de operador este funcionário entra. Sem vínculo, vale o nome igual. */
  const operatorOf = (w?: { nome: string; usuario: string | null }) => w && (operators.find((o) => o.id === w.usuario) ?? operators.find((o) => plain(o.nome) === plain(w.nome)));
  // operador que ainda não está em Cadastros também aparece: o cadastro é feito junto com a ordem
  const taken = new Set(workers.map((w) => operatorOf(w)?.id)), others = painting && stage === 'aberta' ? operators.filter((o) => !taken.has(o.id)) : [];
  const [newId] = useState(() => crypto.randomUUID());
  const fresh = others.find((o) => `novo:${o.id}` === v.funcionario), operator = fresh ?? operatorOf(worker), goesTo = operator?.nome.split(' ')[0];
  const [paint, setPaint] = useState<{ largura: string | null; cultura: string | null; recado: string }>({ recado: linked?.recado ?? '', largura: linked ? typed(linked.largura) : null, cultura: linked?.cultura ?? null });
  const width = tool?.largura ?? machine?.largura ?? null, largura = paint.largura ?? typed(width ?? (kind ? kindOf(kind).width : null)), cultura = paint.cultura ?? (v.campo ? plantingAt(data, v.campo, data.seasonId).cropId : '') ?? '';

  function problem(): string {
    if (!v.campo) return 'Escolha o talhão.';
    if (!v.tipo) return 'Escolha o serviço.';
    if (!v.data) return 'Escolha a data de início.';
    if (stage === 'antiga' && (!v.inicio || !v.fim)) return 'Preencha a hora de início e a hora final.';
    if (stage === 'fechada' && !(v.final >= v.data && v.final <= today())) return 'Confira a data final: ela não pode ser antes do início nem no futuro.';
    if (v.data > (stage === 'aberta' ? ahead(60) : today())) return stage === 'aberta' ? 'Programe para no máximo 60 dias à frente.' : 'A data não pode ser no futuro.';
    if (program) {
      const w = parseNum(largura);
      if (!list) return 'Ainda estou carregando os operadores. Espere um instante e toque de novo.';
      if (v.funcionario && !operator) return `${worker?.nome ?? 'Esta pessoa'} não tem acesso de operador. O administrador cadastra em Usuários da empresa.`;
      if (w === null || !(w >= 0.5 && w <= 60)) return 'Confira a largura de trabalho: de 0,5 a 60 metros.';
      if (kind === 'plantio' && !cultura) return 'Escolha a cultura que vai ser plantada.';
    }
    if (!(area > 0)) return 'Confira a área trabalhada.';
    if (!v.funcionario) return 'Escolha o funcionário que fez o serviço.';
    if (engine && stage === 'aberta' && h1 !== null && !(h1 >= 0)) return 'Confira o horímetro inicial.';
    if (engine && stage !== 'aberta') {
      if ((h1 === null) !== (h2 === null)) return 'Preencha o horímetro inicial e o final, ou deixe os dois vazios.';
      if (h1 !== null && !(h1 >= 0 && h2! >= h1)) return 'O horímetro final não pode ser menor que o inicial.';
      if (fuel.wrong) return fuel.wrong;
    }
    if (stage === 'fechada' && !(engine && h1 !== null) && !((parseNum(v.horas) ?? -1) >= 0)) return 'Informe quantas horas foram trabalhadas.';
    if (spray && !lines.length) return 'Informe pelo menos um produto aplicado.';
    if (lines.some((l) => !l.item || !((parseNum(l.total) ?? 0) > 0))) return 'Escolha cada produto e a quantidade usada.';
    if (new Set(lines.map((l) => l.item)).size < lines.length) return 'O mesmo produto está em duas linhas. Junte em uma só.';
    if (v.tipo === 'Outro serviço' && !v.observacao.trim()) return 'Na observação, diga qual foi o serviço.';
    return '';
  }
  const wrong = problem();
  const flagged = stage === 'aberta' ? [] : fuel.flagged;
  const [asking, setAsking] = useState(false);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    if (flagged.length) setAsking(true); else save();
  }
  function save() {
    act(async () => {
      if (fresh) { const { error } = await cloud!.from('ordens_funcionarios').upsert({ id: newId, nome: fresh.nome, cargo: 'Operador', usuario: fresh.id }, { ignoreDuplicates: true }); check(error); }
      const { data: numero, error } = await cloud!.rpc(program ? 'ordem_programar' : 'ordem_salvar', { p_id: id, p_editar: !!edit, ...(program && { p_servico: { id: paintId, tipo: kind, largura: parseNum(largura), operador: operator!.id, recado: paint.recado.trim() || null, cultura: kind === 'plantio' ? cultura : null } }), p: {
        campo: v.campo, safra: data.seasonId, tipo: v.tipo, data: v.data, ...(stage === 'antiga' ? { inicio: v.inicio, fim: v.fim } : { etapa: stage }), ...(stage === 'fechada' && { data_final: v.final, horas: parseNum(v.horas) }), area, funcionario: fresh ? newId : v.funcionario, maquina: v.maquina || null, implemento: v.implemento || null,
        hor_inicial: engine ? h1 : null, hor_final: engine && stage !== 'aberta' ? h2 : null, ...fuel.send,
        observacao: v.observacao.trim(), produtos: lines.map((l) => ({ item: l.item, quantidade: parseNum(l.total) })),
      } });
      check(error);
      if (program) tellOperator(paintId);
      await onSaved(`OS ${numero} ${edit ? 'corrigida' : 'registrada'}${program ? ` e enviada para ${goesTo}` : ''}.`, program ? { numero, to: goesTo! } : undefined);
    });
  }
  const line = (i: number, patch: Partial<Line>) => setLines((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  if (!workers.length && !painting) return (
    <div className="os-first"><Icon name="users" /><h2>Antes, faça os cadastros</h2><p className="solo-soft">Para lançar uma ordem, o sistema precisa saber quem fez o serviço. Cadastre os funcionários, as máquinas e os implementos da fazenda.</p><div className="row"><button className="primary" onClick={onRegister}>Abrir cadastros</button><button onClick={onCancel}>Voltar</button></div></div>
  );
  return (
    <form className="os-form sheetless" onSubmit={send} noValidate>
      <fieldset><legend>Serviço</legend>
        <label>Talhão<FieldSelect data={data} value={v.campo} label="Talhão" onChange={(campo) => set({ campo, area: haOf(campo) })} /></label>
        <div className="os-wide"><span className="os-label">Serviço</span><div className="sv-kinds os-kinds">{SERVICES.map((g) => <button type="button" key={g.kind} aria-pressed={group === g} onClick={() => { if (group !== g) set({ tipo: g.list[0] }); }}><KindArt kind={g.kind} color={g.kind === 'outro' ? '#6b7280' : kindOf(g.kind).color} /><b>{g.name}</b></button>)}</div></div>
        {group && group.list.length > 1 && <label>Qual, exatamente<select {...text('tipo')}>{group.list.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <label>{stage === 'antiga' ? 'Data' : 'Data de início'}<input type="date" max={stage === 'aberta' ? ahead(60) : today()} {...text('data')} /></label>
        {stage === 'fechada' && <label>Data final<input type="date" min={v.data} max={today()} {...text('final')} /></label>}
        <label>Área trabalhada (ha)<input inputMode="decimal" maxLength={10} {...text('area')} /></label>
        {stage === 'antiga' && <>
        <label>Hora de início<input type="time" {...text('inicio')} /></label>
        <label>Hora final<input type="time" {...text('fim')} /></label>
        {time > 0 && <p className="os-wide">{span(time)} de trabalho{v.fim < v.inicio && ', virando a noite'}.</p>}
        </>}
      </fieldset>
      <fieldset><legend>{stage === 'aberta' ? 'Quem vai fazer e com o quê' : 'Quem fez e com o quê'}</legend>
        <label>{program ? 'Operador' : 'Funcionário'}<select {...text('funcionario')}><option value="" disabled>{program && !list ? 'Carregando' : program ? 'Escolha o operador' : 'Escolha o funcionário'}</option>
          {workers.map((w) => { const off = program && !!list && !operatorOf(w); return <option key={w.id} value={w.id} disabled={off}>{w.nome}{off && ' (sem acesso de operador)'}</option>; })}
          {others.map((o) => <option key={o.id} value={`novo:${o.id}`}>{o.nome}</option>)}</select></label>
        <label>Máquina<select value={v.maquina} onChange={(e) => { const m = machines.find((x) => x.id === e.target.value); set({ maquina: e.target.value, h1: typed(m?.horimetro), h2: '' }); }}><option value="">Nenhuma</option>{machines.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        <label>Implemento<select {...text('implemento')}><option value="">Nenhum</option>{tools.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        {stage === 'aberta' && engine && <label>Horímetro inicial<input inputMode="decimal" maxLength={10} {...text('h1')} /></label>}
        {stage === 'fechada' && !(engine && h1 !== null) && <label>Horas trabalhadas<input inputMode="decimal" maxLength={8} {...text('horas')} /></label>}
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
        {!products.length ? <div className="pair"><Icon name="lock" /><div><p>{spray ? 'Este serviço depende do Estoque.' : 'O Estoque ainda está vazio.'} Cadastre primeiro os produtos que a fazenda tem, para a ordem descontar a quantidade certa.</p><button type="button" onClick={onStock}>Abrir o Estoque</button></div></div> : <>
          {lines.map((l, i) => { const item = products.find((p) => p.id === l.item), total = parseNum(l.total), have = item ? stock(item.id) : 0; return (
            <div className="os-product" key={i}>
              <label>Produto<select value={l.item} onChange={(e) => line(i, { item: e.target.value })}><option value="" disabled>Escolha o produto</option>{products.map((p) => <option key={p.id} value={p.id}>{p.nome}, tem {num(stock(p.id))} {p.unidade}</option>)}</select></label>
              <label>{item?.unidade ?? 'Dose'} por ha<Dose total={total} area={area} onTotal={(t) => line(i, { total: t })} /></label>
              <label>Total{item && ` (${item.unidade})`}<input inputMode="decimal" maxLength={12} value={l.total} onChange={(e) => line(i, { total: e.target.value })} /></label>
              <button type="button" aria-label="Tirar este produto" onClick={() => setLines((x) => x.filter((_, k) => k !== i))}><Icon name="close" /></button>
              {item && (total ?? 0) > have && <p className="warn">O estoque tem só {num(have)} {item.unidade}. Registre a entrada no Estoque ou corrija a quantidade.</p>}
            </div>); })}
          <div className="row"><button type="button" onClick={() => setLines([...lines, { item: '', total: '' }])}>{lines.length ? 'Outro produto' : 'Adicionar produto'}</button><button type="button" className="os-link" onClick={onStock}>Abrir o Estoque</button></div>
        </>}
      </fieldset> : v.tipo && <button type="button" className="os-link" onClick={() => setLines([{ item: '', total: '' }])}>Usou algum produto do estoque?</button>}
      <label>{v.tipo === 'Outro serviço' ? 'Qual é o serviço' : program ? 'Observação da ordem (opcional, o operador não vê)' : 'Observação (opcional)'}<textarea rows={2} maxLength={1000} {...text('observacao')} /></label>
      {linked && !program && stage === 'aberta' && <p className="os-note">{goesTo ?? 'O operador'} já começou este serviço. A correção vale para a ordem, e o que ele está fazendo não muda.</p>}
      {program && <fieldset className="os-paint on"><legend>No celular do operador</legend>
        <label className="os-wide">Recado para {goesTo ?? 'o operador'} ler antes de iniciar (opcional)<textarea id="recado" rows={3} maxLength={300} value={paint.recado} placeholder="Passe a trincha no meio, como combinamos hoje cedo." onChange={(e) => setPaint({ ...paint, recado: e.target.value })} /></label>
        {kind !== 'outro' && <label>Largura de trabalho (m)<input inputMode="decimal" maxLength={5} value={largura} onChange={(e) => setPaint({ ...paint, largura: e.target.value })} /></label>}
        {kind === 'plantio' && <label>Cultura<select value={cultura} onChange={(e) => setPaint({ ...paint, cultura: e.target.value })}><option value="" disabled>Escolha a cultura</option>{data.crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <p className="os-wide"><b>{goesTo ? `Ao tocar em Enviar agora, a ordem é registrada e o serviço vai na hora para ${goesTo}` : 'Ao tocar em Enviar agora, a ordem é registrada e o serviço vai na hora para o operador'}</b>, que pode começar antes da data. {kind === 'outro' ? 'Este tipo não tem porcentagem: o mapa mostra por onde ele passou.' : width === null ? 'Com a largura no cadastro do implemento ou da máquina, ela já vem preenchida.' : ''}</p>
        {list && !list.length && <p className="warn os-wide">Nenhum operador cadastrado. O administrador cadastra em Usuários da empresa.</p>}
      </fieldset>}
      <Flags list={flagged} />
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : program || (painting && !edit) ? `Enviar agora para ${goesTo ?? 'o operador'}` : edit ? 'Salvar correção' : 'Registrar ordem'}</button><button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>{edit && <span className="solo-soft">Lançada para {br(edit.data)}</span>}</div>
      {asking && <Confirm title="Gravar mesmo assim?" text={`Esta ordem ficará sinalizada na auditoria, com o seu nome e a hora. ${flagged.join(' ')} Se foi engano, volte e corrija.`} ok="Gravar e sinalizar" onYes={save} onClose={() => setAsking(false)} />}
    </form>
  );
}

/** Dose por hectare: muda o total, e acompanha quando o total muda. */
function Dose({ total, area, onTotal }: { total: number | null; area: number; onTotal: (t: string) => void }) {
  const [own, setOwn] = useState<string | null>(null);
  return <input inputMode="decimal" maxLength={10} value={own ?? (total && area ? typed(total / area) : '')} onBlur={() => setOwn(null)} onChange={(e) => { setOwn(e.target.value); const d = parseNum(e.target.value); if (d !== null && d >= 0 && area) onTotal(typed(d * area)); }} />;
}
