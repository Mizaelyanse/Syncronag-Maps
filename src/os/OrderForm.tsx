import { useMemo, useState, type FormEvent } from 'react';
import { Confirm, useAction } from '../Access';
import { hectares } from '../geo';
import { Icon } from '../Icon';
import { FieldSelect } from '../solo/Review';
import { br, num } from '../solo/store';
import type { Data } from '../types';
import { cloud } from '../cloud';
import { KindArt } from '../servico/Kinds';
import { pct, kindOf, useOperators, type Service } from '../servico/store';
import { plantingAt } from '../planting';
import { check, flags, FUEL, kindOfService, hours, parseNum, SERVICES, span, SPRAY, today, typed, WITH_PRODUCT, type Machine, type Order, type Setup } from './store';

type Line = { item: string; total: string };
const OUT = 'fora';
const ahead = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const label = (m: Machine) => `${m.nome}${m.identificacao ? ` (${m.identificacao})` : ''}`;

/** Lança no sistema a ordem que veio preenchida no papel. O servidor dá o número, baixa o estoque e calcula o custo. */
export function OrderForm({ data, setup, field, edit, painting, linked, onRegister, onStock, onSaved, onCancel }: { data: Data; setup: Setup; field?: string; edit?: Order; /** O plugin Acompanhamento está ativo. */ painting: boolean; /** Pintura que esta ordem já tem. */ linked?: Service; onRegister: () => void; onStock: () => void; onSaved: (text: string) => Promise<void>; onCancel: () => void }) {
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [paintId] = useState(() => crypto.randomUUID());
  const haOf = (c: string) => { const f = data.fields.find((x) => x.id === c); return f ? typed(+hectares(f.geometry).toFixed(1)) : ''; };
  const [v, setV] = useState(() => {
    const campo = edit?.campo ?? field ?? '';
    return {
      campo, tipo: edit?.tipo ?? '', data: edit?.data ?? '', inicio: edit?.inicio.slice(0, 5) ?? '', fim: edit?.fim.slice(0, 5) ?? '', area: edit ? typed(edit.area) : haOf(campo),
      funcionario: edit?.funcionario ?? '', maquina: edit?.maquina ?? '', implemento: edit?.implemento ?? '', h1: typed(edit?.hor_inicial), h2: typed(edit?.hor_final),
      /** Vazio de propósito é ''. Nulo é o que ninguém mexeu, e mostra o calculado. */ gasto: (edit ? typed(edit.diesel_gasto) : null) as string | null, refuel: !!edit?.abastecido, litros: (edit?.abastecido ? typed(edit.abastecido) : null) as string | null, tanque: edit ? edit.tanque ?? OUT : '', preco: typed(edit?.diesel_preco), observacao: edit?.observacao ?? '',
    };
  });
  const [lines, setLines] = useState<Line[]>(() => edit?.ordens_produtos.map((p) => ({ item: p.item, total: typed(p.quantidade) })) ?? []);
  const [tried, setTried] = useState(false);
  const { busy, error, act } = useAction(async () => {});
  const set = (patch: Partial<typeof v>) => setV((o) => ({ ...o, ...patch }));
  const text = (k: keyof typeof v) => ({ value: v[k] as string, onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) });

  const live = <T extends { id: string; ativo: boolean }>(list: T[], keep?: string | null) => list.filter((x) => x.ativo || x.id === keep);
  const workers = live(setup.workers, edit?.funcionario), machines = live(setup.machines.filter((m) => m.classe === 'maquina'), edit?.maquina), tools = live(setup.machines.filter((m) => m.classe === 'implemento'), edit?.implemento);
  const keep = new Set(edit?.ordens_produtos.map((p) => p.item)), products = setup.items.filter((i) => i.categoria !== FUEL && (i.ativo || keep.has(i.id))), tanks = setup.items.filter((i) => i.categoria === FUEL && i.unidade === 'L' && (i.ativo || i.id === edit?.tanque));
  const machine = machines.find((m) => m.id === v.maquina), drone = machine?.tipo === 'Drone';
  const time = hours(v), h1 = parseNum(v.h1), h2 = parseNum(v.h2), run = h1 !== null && h2 !== null ? h2 - h1 : null, area = parseNum(v.area) ?? 0;
  const guess = machine?.consumo && !drone && (run ?? 0) > 0 ? machine.consumo * run! : null, shown = guess === null ? '' : typed(+guess.toFixed(1)), gastoText = v.gasto ?? shown, litrosText = v.litros ?? shown, gasto = parseNum(gastoText), litros = v.refuel ? parseNum(litrosText) : null;
  const tank = v.tanque || tanks[0]?.id || OUT, spray = SPRAY.includes(v.tipo), showProducts = WITH_PRODUCT.includes(v.tipo) || lines.length > 0;
  // ao corrigir, o que esta ordem já tinha tirado volta antes de sair de novo
  const back = useMemo(() => new Map(edit?.ordens_produtos.map((p) => [p.item, p.quantidade])), [edit]);
  const stock = (i: string) => (setup.items.find((x) => x.id === i)?.saldo ?? 0) + (back.get(i) ?? 0);

  // pintura do talhão, no fim da ordem
  const group = SERVICES.find((g) => g.list.includes(v.tipo)), kind = kindOfService(v.tipo), canPaint = painting && !linked && !!kind && kind !== 'outro';
  const operators = useOperators(painting), worker = workers.find((w) => w.id === v.funcionario), tool = tools.find((t) => t.id === v.implemento);
  const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), first = (t: string) => plain(t).split(/\s+/)[0];
  const named = worker ? operators.filter((o) => plain(o.nome) === plain(worker.nome)).concat(operators.filter((o) => first(o.nome) === first(worker.nome))) : [];
  const [paint, setPaint] = useState<{ /** Nulo: ninguém mexeu. */ on: boolean | null; operador: string | null; largura: string | null; cultura: string | null }>({ on: null, operador: null, largura: null, cultura: null });
  const operador = paint.operador ?? operators.find((o) => o.id === worker?.usuario)?.id ?? named[0]?.id ?? '', width = tool?.largura ?? machine?.largura ?? null;
  const largura = paint.largura ?? typed(width ?? (canPaint ? kindOf(kind).width : null)), cultura = paint.cultura ?? (v.campo ? plantingAt(data, v.campo, data.seasonId).cropId : '') ?? '';
  // ordem nova já vai para o operador. Papel de dia que passou, ou correção, só se pedir
  const sending = paint.on ?? (!edit && operators.length > 0 && (!v.data || v.data >= today())), program = canPaint && sending, goesTo = operators.find((o) => o.id === operador)?.nome.split(' ')[0];

  function problem(): string {
    if (!v.campo) return 'Escolha o talhão.';
    if (!v.tipo) return 'Escolha o serviço.';
    if (!v.data || !v.inicio || !v.fim) return 'Preencha a data, a hora de início e a hora final.';
    if (v.data > (program ? ahead(60) : today())) return program ? 'Programe para no máximo 60 dias à frente.' : 'A data não pode ser no futuro. Para um dia que ainda vem, marque o envio para o operador, no fim da ordem.';
    if (program) {
      const w = parseNum(largura);
      if (!operador) return 'Escolha o operador que vai receber o serviço.';
      if (w === null || !(w >= 0.5 && w <= 60)) return 'Confira a largura de trabalho: de 0,5 a 60 metros.';
      if (kind === 'plantio' && !cultura) return 'Escolha a cultura que vai ser plantada.';
    }
    if (!(area > 0)) return 'Confira a área trabalhada.';
    if (!v.funcionario) return 'Escolha o funcionário que fez o serviço.';
    if (machine && !drone) {
      if ((h1 === null) !== (h2 === null) && !(program && v.h2.trim() === '')) return 'Preencha o horímetro inicial e o final, ou deixe os dois vazios.';
      if (h1 !== null && h2 !== null && !(h1 >= 0 && h2 >= h1)) return 'O horímetro final não pode ser menor que o inicial.';
      if (gasto !== null && !(gasto >= 0)) return 'Confira o diesel gasto.';
      if (v.refuel && !((litros ?? 0) > 0)) return 'Informe quantos litros foram abastecidos.';
      if (parseNum(v.preco) !== null && !(parseNum(v.preco)! >= 0)) return 'Confira o preço do diesel.';
    }
    if (spray && !lines.length) return 'Informe pelo menos um produto aplicado.';
    if (lines.some((l) => !l.item || !((parseNum(l.total) ?? 0) > 0))) return 'Escolha cada produto e a quantidade usada.';
    if (new Set(lines.map((l) => l.item)).size < lines.length) return 'O mesmo produto está em duas linhas. Junte em uma só.';
    if (v.tipo === 'Outro serviço' && !v.observacao.trim()) return 'Na observação, diga qual foi o serviço.';
    return '';
  }
  const wrong = problem();
  const engine = !!machine && !drone, flagged = engine || edit ? flags({ gasto: engine ? gasto : null, litros: engine ? litros : null }, engine ? guess : null, edit) : [];
  const [asking, setAsking] = useState(false);
  function send(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (wrong) return;
    if (flagged.length) setAsking(true); else save();
  }
  function save() {
    const diesel = engine && ((gasto ?? 0) > 0 || v.refuel);
    act(async () => {
      const { data: numero, error } = await cloud!.rpc(program ? 'ordem_programar' : 'ordem_salvar', { p_id: id, p_editar: !!edit, ...(program && { p_servico: { id: paintId, tipo: kind, largura: parseNum(largura), operador, cultura: kind === 'plantio' ? cultura : null } }), p: {
        campo: v.campo, safra: data.seasonId, tipo: v.tipo, data: v.data, inicio: v.inicio, fim: v.fim, area, funcionario: v.funcionario, maquina: v.maquina || null, implemento: v.implemento || null,
        hor_inicial: engine && h2 !== null ? h1 : null, hor_final: engine ? h2 : null, diesel_gasto: engine ? gasto : null, abastecido: engine ? litros : null, tanque: diesel && tank !== OUT ? tank : null, diesel_preco: diesel && tank === OUT ? parseNum(v.preco) : null,
        observacao: v.observacao.trim(), produtos: lines.map((l) => ({ item: l.item, quantidade: parseNum(l.total) })),
      } });
      check(error);
      await onSaved(`OS ${numero} ${edit ? 'corrigida' : 'registrada'}${program ? `. O serviço já chegou para ${goesTo}` : ''}.`);
    });
  }
  const line = (i: number, patch: Partial<Line>) => setLines((l) => l.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  if (!workers.length) return (
    <div className="os-first"><Icon name="users" /><h2>Antes, faça os cadastros</h2><p className="solo-soft">Para lançar uma ordem, o sistema precisa saber quem fez o serviço. Cadastre os funcionários, as máquinas e os implementos da fazenda.</p><div className="row"><button className="primary" onClick={onRegister}>Abrir cadastros</button><button onClick={onCancel}>Voltar</button></div></div>
  );
  return (
    <form className="os-form sheetless" onSubmit={send} noValidate>
      <fieldset><legend>Serviço</legend>
        <label>Talhão<FieldSelect data={data} value={v.campo} label="Talhão" onChange={(campo) => set({ campo, area: haOf(campo) })} /></label>
        <div className="os-wide"><span className="os-label">Serviço</span><div className="sv-kinds os-kinds">{SERVICES.map((g) => <button type="button" key={g.kind} aria-pressed={group === g} onClick={() => { if (group !== g) set({ tipo: g.list[0] }); }}><KindArt kind={g.kind} color={g.kind === 'outro' ? '#6b7280' : kindOf(g.kind).color} /><b>{g.name}</b></button>)}</div></div>
        {group && group.list.length > 1 && <label>Qual, exatamente<select {...text('tipo')}>{group.list.map((x) => <option key={x}>{x}</option>)}</select></label>}
        <label>Data<input type="date" max={painting ? ahead(60) : today()} {...text('data')} /></label>
        <label>Área trabalhada (ha)<input inputMode="decimal" maxLength={10} {...text('area')} /></label>
        <label>Hora de início<input type="time" {...text('inicio')} /></label>
        <label>Hora final<input type="time" {...text('fim')} /></label>
        {time > 0 && <p className="os-wide">{span(time)} de trabalho{v.fim < v.inicio && ', virando a noite'}.</p>}
      </fieldset>
      <fieldset><legend>Quem fez e com o quê</legend>
        <label>Funcionário<select {...text('funcionario')}><option value="" disabled>Escolha o funcionário</option>{workers.map((w) => <option key={w.id} value={w.id}>{w.nome}</option>)}</select></label>
        <label>Máquina<select value={v.maquina} onChange={(e) => { const m = machines.find((x) => x.id === e.target.value); set({ maquina: e.target.value, h1: typed(m?.horimetro), h2: '' }); }}><option value="">Nenhuma</option>{machines.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        <label>Implemento<select {...text('implemento')}><option value="">Nenhum</option>{tools.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
        <button type="button" className="os-link" onClick={onRegister}>Não achou? Cadastrar</button>
      </fieldset>
      {machine && (drone ? <p className="solo-soft">Drone não tem horímetro: conta o horário de trabalho.</p> : <fieldset><legend>Horímetro e diesel</legend>
        <label>Horímetro inicial<input inputMode="decimal" maxLength={10} {...text('h1')} /></label>
        <label>Horímetro final<input inputMode="decimal" maxLength={10} {...text('h2')} /></label>
        <label>Diesel gasto (L)<input inputMode="decimal" maxLength={10} value={gastoText} onChange={(e) => set({ gasto: e.target.value })} /></label>
        <label>De onde é o diesel<select value={tank} onChange={(e) => set({ tanque: e.target.value })}>{tanks.map((t) => <option key={t.id} value={t.id}>{t.nome}, tem {num(t.saldo)} L</option>)}<option value={OUT}>Posto ou outro lugar</option></select></label>
        {(run ?? 0) > 0 && <p className="os-wide">{num(run!, 1)} h no horímetro{gasto ? `, ${num(gasto / run!, 1)} L por hora` : ''}.{guess !== null && ` O consumo da máquina dá ${typed(+guess.toFixed(1))} L, que já vem sugerido.`}</p>}
        {(run ?? 0) > time + 1 && time > 0 && <p className="os-wide">Confira o horímetro: ele andou {num(run!, 1)} h, e o serviço durou {span(time)}.</p>}
        <label className="check os-wide"><input type="checkbox" checked={v.refuel} onChange={(e) => set({ refuel: e.target.checked })} />A máquina foi reabastecida</label>
        {v.refuel && <label>Litros abastecidos<input inputMode="decimal" maxLength={10} value={litrosText} onChange={(e) => set({ litros: e.target.value })} /></label>}
        {tank === OUT && <label>Preço do litro (R$)<input inputMode="decimal" maxLength={10} {...text('preco')} /></label>}
      </fieldset>)}
      {showProducts ? <fieldset className="os-products"><legend>Produtos usados</legend>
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
      <label>Observação{v.tipo === 'Outro serviço' ? '' : ' (opcional)'}<textarea rows={2} maxLength={1000} {...text('observacao')} /></label>
      {linked && <p className="solo-soft">Esta ordem já tem a pintura do talhão{linked.status === 'programado' ? ', esperando o operador' : `, com ${pct(linked.feito)} feito`}.</p>}
      {canPaint && <fieldset className={sending ? 'os-paint on' : 'os-paint'}><legend>Enviar para o operador</legend>
        <label className="check os-wide"><input type="checkbox" checked={sending} onChange={(e) => setPaint({ ...paint, on: e.target.checked })} />Mandar este serviço para o celular do operador</label>
        {sending ? <>
          <label>Operador que executa<select value={operador} onChange={(e) => setPaint({ ...paint, operador: e.target.value })}><option value="" disabled>{operators.length ? 'Escolha o operador' : 'Nenhum usuário operador'}</option>{operators.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
          <label>Largura de trabalho (m)<input inputMode="decimal" maxLength={5} value={largura} onChange={(e) => setPaint({ ...paint, largura: e.target.value })} /></label>
          {kind === 'plantio' && <label>Cultura<select value={cultura} onChange={(e) => setPaint({ ...paint, cultura: e.target.value })}><option value="" disabled>Escolha a cultura</option>{data.crops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          <p className="os-wide">{width !== null && paint.largura === null ? `Largura do cadastro de ${(tool?.largura != null ? tool : machine)!.nome}. ` : width === null ? 'Ponha a largura no cadastro do implemento ou da máquina, e ela já vem preenchida. ' : ''}O talhão abre no celular dele, pronto para iniciar, e vai pintando enquanto ele trabalha. Só ele recebe. Se ele não executar, a ordem continua valendo. Se a data ainda não chegou, ponha os horários previstos e deixe o horímetro final e o diesel vazios. Depois, complete em Corrigir.</p>
        </> : <p className="os-wide">Sem marcar, fica só a ordem. Dá para mandar depois, em Corrigir.</p>}
      </fieldset>}
      {flagged.length > 0 && <div className="warn os-flag" role="status"><b>Isto será sinalizado na auditoria, com o seu nome:</b><ul>{flagged.map((f) => <li key={f}>{f}</li>)}</ul></div>}
      {tried && wrong && <p className="warn" role="alert">{wrong}</p>}
      {error && <p className="warn" role="alert">{error}</p>}
      <div className="row"><button className="primary" disabled={busy}>{busy ? 'Salvando' : edit ? (program ? 'Salvar e enviar' : 'Salvar correção') : program ? (goesTo ? `Registrar e enviar para ${goesTo}` : 'Registrar e enviar') : 'Registrar ordem'}</button><button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>{edit && <span className="solo-soft">Lançada para {br(edit.data)}</span>}</div>
      {asking && <Confirm title="Gravar mesmo assim?" text={`Esta ordem ficará sinalizada na auditoria, com o seu nome e a hora. ${flagged.join(' ')} Se foi engano, volte e corrija.`} ok="Gravar e sinalizar" onYes={save} onClose={() => setAsking(false)} />}
    </form>
  );
}

/** Dose por hectare: muda o total, e acompanha quando o total muda. */
function Dose({ total, area, onTotal }: { total: number | null; area: number; onTotal: (t: string) => void }) {
  const [own, setOwn] = useState<string | null>(null);
  return <input inputMode="decimal" maxLength={10} value={own ?? (total && area ? typed(total / area) : '')} onBlur={() => setOwn(null)} onChange={(e) => { setOwn(e.target.value); const d = parseNum(e.target.value); if (d !== null && d >= 0 && area) onTotal(typed(d * area)); }} />;
}
