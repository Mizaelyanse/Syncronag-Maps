import { br } from '../solo/store';
import type { Machine, Order, Level, Worker, Item } from './store';
import { LOCAL, LEVELS, typed } from './store';
import { fuelOf, type Fuel } from './fuelOf';

/** O que está escrito no formulário da ordem. */
export type Form = {
  v: { campo: string; tipo: string; data: string; inicio: string; fim: string; area: string; funcionario: string; maquina: string; implemento: string; h1: string; h2: string; final: string; horas: string; observacao: string; local: string };
  hand: boolean; level: Level | null; team: string[]; lines: { item: string; total: string; /** De que lote tirar primeiro. */ lote?: string }[]; fuel: Fuel;
};
export const formOf = (o: Order): Form => ({
  v: { campo: o.campo, tipo: o.tipo, data: o.data, inicio: o.inicio.slice(0, 5), fim: o.fim.slice(0, 5), area: typed(o.area), funcionario: o.funcionario ?? '', maquina: o.maquina ?? '', implemento: o.implemento ?? '', h1: typed(o.hor_inicial), h2: o.aberta ? '' : typed(o.hor_final), final: o.data_final ?? '', horas: typed(o.horas), observacao: o.observacao ?? '', local: o.local ?? '' },
  hand: !!o.bracal, level: o.prioridade ?? null, team: [o.funcionario, ...(o.equipe ?? []).map((x) => x.id)].filter((x): x is string => !!x), lines: o.ordens_produtos.map((p) => ({ item: p.item, total: typed(p.quantidade) })), fuel: fuelOf(o),
});

/** Cada parte da ordem que muda junto: quem troca a pessoa troca a equipe, e quem troca o produto troca a lista. */
type Part = { key: string; name: string; of: (f: Form) => unknown; put: (to: Form, from: Form) => Form; say: (f: Form, n: Names) => string };
export type Names = { place: (campo: string) => string; people: Worker[]; machines: Machine[]; items: Item[] };
const field = (key: keyof Form['v'], name: string, say: (v: string, n: Names) => string = (v) => v): Part => ({ key, name, of: (f) => f.v[key].trim(), put: (to, from) => ({ ...to, v: { ...to.v, [key]: from.v[key] } }), say: (f, n) => say(f.v[key].trim(), n) || 'em branco' });
const day = (v: string) => (v ? br(v) : ''), gear = (v: string, n: Names) => n.machines.find((m) => m.id === v)?.nome ?? '';
const crew = (f: Form) => (f.hand ? f.team : [f.v.funcionario].filter(Boolean));
const PARTS: Part[] = [
  { key: 'lugar', name: 'Lugar', of: (f) => [f.v.campo, f.v.local.trim()], put: (to, from) => ({ ...to, v: { ...to.v, campo: from.v.campo, local: from.v.local } }), say: (f, n) => (f.v.campo === LOCAL ? f.v.local.trim() : n.place(f.v.campo)) || 'em branco' },
  field('tipo', 'Serviço'), field('data', 'Data de início', day), field('final', 'Data final', day), field('inicio', 'Hora de início'), field('fim', 'Hora final'), field('area', 'Área', (v) => v && `${v} ha`), field('horas', 'Horas', (v) => v && `${v} h`),
  { key: 'quem', name: 'Quem faz', of: (f) => [f.hand, ...crew(f)], put: (to, from) => ({ ...to, hand: from.hand, team: from.team, v: { ...to.v, funcionario: from.v.funcionario } }), say: (f, n) => crew(f).map((id) => n.people.find((w) => w.id === id)?.nome ?? 'outra pessoa').join(', ') || 'quem puder' },
  field('maquina', 'Máquina', gear), field('implemento', 'Implemento', gear), field('h1', 'Horímetro inicial'), field('h2', 'Horímetro final'),
  { key: 'diesel', name: 'Diesel', of: (f) => f.fuel, put: (to, from) => ({ ...to, fuel: from.fuel }), say: (f) => (f.fuel.gasto ? `${f.fuel.gasto} L` : 'em branco') },
  { key: 'prioridade', name: 'Prioridade', of: (f) => f.level, put: (to, from) => ({ ...to, level: from.level }), say: (f) => LEVELS.find((l) => l.id === f.level)?.name ?? 'sem prioridade' },
  { key: 'produtos', name: 'Produtos', of: (f) => [...f.lines].map((l) => [l.item, l.total.trim()]).sort((a, b) => (a[0] < b[0] ? -1 : 1)), put: (to, from) => ({ ...to, lines: from.lines }), say: (f, n) => f.lines.map((l) => { const i = n.items.find((x) => x.id === l.item); return `${i?.nome ?? 'produto'} ${l.total} ${i?.unidade ?? ''}`.trim(); }).join(', ') || 'nenhum' },
  field('observacao', 'Observação'),
];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export type Clash = { key: string; name: string; mine: string; theirs: string };
export type Mix = { /** O meu, já com o que a outra pessoa mudou e eu não. */ form: Form; joined: { name: string; to: string }[]; /** Os dois mexeram, e ficou diferente. */ clash: Clash[] };
/** Três versões da mesma ordem: como estava ao abrir, como ficou aqui, e como a outra pessoa deixou. */
export function mixForms(base: Form, mine: Form, theirs: Form, n: Names): Mix {
  const out: Mix = { form: mine, joined: [], clash: [] };
  for (const p of PARTS) {
    if (same(p.of(base), p.of(theirs)) || same(p.of(mine), p.of(theirs))) continue;
    if (same(p.of(base), p.of(mine))) { out.form = p.put(out.form, theirs); out.joined.push({ name: p.name, to: p.say(theirs, n) }); }
    else out.clash.push({ key: p.key, name: p.name, mine: p.say(mine, n), theirs: p.say(theirs, n) });
  }
  return out;
}
export const takeTheirs = (form: Form, theirs: Form, keys: string[]): Form => PARTS.filter((p) => keys.includes(p.key)).reduce((f, p) => p.put(f, theirs), form);
