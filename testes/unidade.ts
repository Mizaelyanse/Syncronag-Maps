// Regras que não podem quebrar: sincronização, geometria, trajeto e documentos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoData } from '../src/demo';
import { docProblem, formatDoc, formatPhone } from '../src/doc';
import { cleanPolygon, hectares, splitPolygon, toKml } from '../src/geo';
import { applyItems, hash, leftover, merge, normalize, pending, toItems, type Row } from '../src/items';
import { mergeRoute } from '../src/mergeRoute';
import { addPath, guideTo, mergeTracks, nearest, pathLength, removeSegment, routeLength } from '../src/route';
import type { Data } from '../src/types';

const at = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();
const row = (key: string, data: any, deleted = false, n = 1): Row => { const i = key.indexOf(':'); return { kind: key.slice(0, i) as any, id: key.slice(i + 1), data, deleted, created_at: at(n), updated_at: at(n) }; };
const baseOf = (d: Data) => Object.fromEntries([...toItems(d)].map(([k, v]) => [k, hash(v)]));

test('a demonstração tem fazenda, safras, talhões e trajeto', () => {
  const d = demoData();
  assert.equal(d.fields.length, 17);
  assert.ok(d.seasons.length >= 2 && d.crops.length >= 8 && d.places.length >= 5);
  assert.equal(Math.round(d.fields.reduce((s, f) => s + hectares(f.geometry), 0) * 10) / 10, 2441.8);
});
test('desmontar e remontar os dados não muda nada', () => {
  const d = demoData();
  const again = applyItems({ ...d, farms: [], fields: [], crops: [], seasons: [], places: [], plantings: {} }, new Map(toItems(d)));
  assert.deepEqual(baseOf(again), baseOf(d));
});
test('a impressão digital não depende da ordem das chaves', () => { assert.equal(hash({ a: 1, b: [1, { c: 2, d: 3 }] }), hash({ b: [1, { d: 3, c: 2 }], a: 1 })); });
test('nada mudou, nada a enviar', () => { const d = demoData(); assert.equal(pending(d, baseOf(d), true).length, 0); });
test('só o que mudou é enviado, e exclusão também', () => {
  const d = demoData(), base = baseOf(d);
  const n = { ...d, fields: d.fields.slice(1).map((f, i) => (i ? f : { ...f, name: 'novo' })) };
  const out = pending(n, base, true);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((o) => o.deleted).sort(), [false, true]);
});
test('sem o plugin, os locais não são enviados', () => { assert.ok(pending(demoData(), {}, false).every((p) => !p.key.startsWith('places:'))); });
test('mudança do servidor entra quando não há alteração local', () => {
  const d = demoData(), f = d.fields[0];
  const m = merge(d, baseOf(d), [row(`fields:${f.id}`, { ...f, name: 'do servidor' })], false);
  assert.equal(applyItems(d, m.changes).fields.find((x) => x.id === f.id)!.name, 'do servidor');
});
test('alteração local ainda não enviada prevalece', () => {
  const d = demoData(), f = d.fields[0], base = baseOf(d);
  const mine = { ...d, fields: d.fields.map((x) => (x.id === f.id ? { ...x, name: 'minha' } : x)) };
  const m = merge(mine, base, [row(`fields:${f.id}`, { ...f, name: 'do servidor' })], false);
  assert.equal(applyItems(mine, m.changes).fields.find((x) => x.id === f.id)!.name, 'minha');
});
test('exclusão no servidor apaga aqui, e tipo desconhecido é ignorado', () => {
  const d = demoData(), f = d.fields[0];
  const m = merge(d, baseOf(d), [row(`fields:${f.id}`, {}, true), row('futuro:x', { a: 1 })], false);
  assert.equal(applyItems(d, m.changes).fields.length, 16);
});
test('sempre há fazenda e safra abertas', () => {
  const d = normalize({ ...demoData(), farms: [], seasons: [], farmId: 'x', seasonId: 'y' });
  assert.ok(d.farms.some((f) => f.id === d.farmId) && d.seasons.some((s) => s.id === d.seasonId));
});
test('dividir um talhão conserva a área', () => {
  const p = { type: 'Polygon' as const, coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]]] };
  const parts = splitPolygon(p, { type: 'LineString', coordinates: [[0.005, -0.001], [0.005, 0.011]] });
  assert.equal(parts.length, 2);
  assert.ok(Math.abs(parts.reduce((s, x) => s + hectares(x), 0) - hectares(p)) < 0.01);
});
test('contorno que cruza a si mesmo é recusado', () => { assert.equal(cleanPolygon({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]]] }), null); });
test('KML exportado leva todos os talhões', () => {
  const d = demoData();
  const kml = toKml(d, d.fields, () => '#7f9a1f', () => 'Soja', []);
  assert.equal((kml.match(/<Placemark/g) ?? []).length >= 17, true);
});
test('trajeto: ligar, medir, achar o ponto mais perto, guiar e apagar', () => {
  const route = addPath([], [[0, 0], [0.01, 0]]);
  const two = addPath(route, [[0.005, 0], [0.005, 0.01]]);
  assert.ok(routeLength(two) > routeLength(route) && Math.abs(pathLength([[0, 0], [0.01, 0]]) - 1112) < 5);
  assert.ok(nearest(two, [0.0051, 0.009])!.dist < 50);
  const g = guideTo(two, [0, 0], [[0.0045, 0.0095], [0.0055, 0.0095], [0.0055, 0.0105], [0.0045, 0.0105], [0.0045, 0.0095]]);
  assert.ok(g && g.path.length >= 3);
  assert.ok(routeLength(removeSegment(two, 0, 0)) < routeLength(two));
  assert.ok(mergeTracks(route, [[[0.005, 0], [0.005, 0.02]]]).added);
});
test('CNPJ, CPF e telefone', () => {
  assert.equal(formatDoc('11222333000181'), '11.222.333/0001-81');
  assert.ok(!docProblem('11.222.333/0001-81') && !!docProblem('11.222.333/0001-82') && !docProblem(''));
  assert.equal(formatPhone('19995551234'), '(19) 99555-1234');
});

// ---------- trajeto mudado em dois aparelhos ----------
const road = [[0, 0], [0.01, 0], [0.02, 0]], north = [[0, 0.01], [0.01, 0.01]], text = (r: any) => r.map((l: any) => l.map((p: any) => p.join()).join(' ')).sort();
test('trajeto: sem conflito, vale quem mudou', () => {
  assert.deepEqual(mergeRoute([road], [road], [road, north]), [road, north]);
  assert.deepEqual(mergeRoute([road], [road, north], [road]), [road, north]);
  assert.deepEqual(mergeRoute([road], [road], [road]), [road]);
});
test('trajeto: cada um criou um caminho, ficam os dois', () => {
  const south = [[0, -0.01], [0.01, -0.01]];
  assert.deepEqual(text(mergeRoute([road], [road, north], [road, south])), text([road, north, south]));
});
test('trajeto: os dois criaram o mesmo caminho, fica um', () => { assert.deepEqual(mergeRoute([road], [road, north], [road, north]), [road, north]); });
test('trajeto: um apagou, o outro criou', () => {
  assert.deepEqual(mergeRoute([road, north], [road], [road, north, [[1, 1], [2, 2]]]), [road, [[1, 1], [2, 2]]]);
  assert.deepEqual(mergeRoute([road], [], [road]), []);
});
test('trajeto: os dois ligaram caminhos na mesma estrada', () => {
  const mine = addPath([road], [[0.004, 0], [0.004, 0.01]]), theirs = addPath([road], [[0.014, 0], [0.014, 0.01]]);
  const out = mergeRoute([road], mine, theirs);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0].map((p) => p[0]), [0, 0.004, 0.01, 0.014, 0.02]);
  assert.ok(guideTo(out, [0.004, 0.0099], [[0.0135, 0.0095], [0.0145, 0.0095], [0.0145, 0.0105], [0.0135, 0.0105], [0.0135, 0.0095]])!.path.length > 3);
});
test('trajeto: um apagou a estrada em que o outro ligou um caminho, a estrada fica', () => {
  const theirs = addPath([road], [[0.004, 0], [0.004, 0.01]]);
  assert.equal(mergeRoute([road], [], theirs).length, 2);
});
test('trajeto: apagar um trecho não duplica nem perde o resto', () => {
  const long = [[0, 0], [0.01, 0], [0.02, 0], [0.03, 0]];
  const cut = removeSegment([long], 0, 1);
  assert.deepEqual(text(mergeRoute([long], cut, [long])), text(cut));
  const both = mergeRoute([long], cut, [long, north]);
  assert.deepEqual(text(both), text([...cut, north]));
});
test('trajeto: juntar não muda conforme a ordem de quem sincroniza', () => {
  const a = addPath([road, north], [[0.004, 0], [0.004, 0.005]]), b = addPath([road], [[0.016, 0], [0.016, 0.005]]);
  assert.deepEqual(text(mergeRoute([road, north], a, b)), text(mergeRoute([road, north], b, a)));
});
test('sincronizar: trajeto junta, nome segue a regra de sempre, e o resultado é enviado', () => {
  const d = demoData(), farm = { ...d.farms[0], route: [road] as any }, start = { ...d, farms: [farm, ...d.farms.slice(1)] }, base = baseOf(start);
  const mine = { ...start, farms: [{ ...farm, name: 'meu nome', route: [road, north] as any }, ...d.farms.slice(1)] };
  const theirs = { ...farm, route: [road, [[5, 5], [6, 6]]] };
  const m = merge(mine, base, [row(`farms:${farm.id}`, theirs)], false, { [farm.id]: farm.route });
  const now = applyItems(mine, m.changes).farms[0];
  assert.equal(now.name, 'meu nome');
  assert.equal(now.route!.length, 3);
  assert.equal(pending(applyItems(mine, m.changes), m.base, true).length, 1);
  const old = merge(mine, base, [row(`farms:${farm.id}`, theirs)], false);
  assert.equal(applyItems(mine, old.changes).farms[0].route!.length, 2, 'sem ponto de partida, vale o daqui, como antes');
});

test('quem deixa de editar: só avisa se sobrou desenho por enviar', () => {
  const d = demoData(), base = baseOf(d), empty = normalize({ ...d, farms: [], seasons: [], crops: [], fields: [], places: [], plantings: {} });
  assert.equal(leftover({ data: empty, base: {} }), false, 'empresa vazia');
  assert.equal(leftover({ data: d, base }), false, 'tudo enviado');
  assert.equal(leftover({ data: normalize({ ...d, farms: [], fields: [], places: [], plantings: {} }), base: { 'crops:soja': base['crops:soja'], ...Object.fromEntries(Object.entries(base).filter(([k]) => /^(crops|seasons):/.test(k))) } }), false, 'só a fazenda criada pelo app');
  assert.equal(leftover({ data: { ...d, fields: d.fields.map((f, i) => (i ? f : { ...f, name: 'x' })) }, base }), true, 'talhão mudado');
  assert.equal(leftover({ data: { ...d, farms: d.farms.map((f) => ({ ...f, name: 'x' })) }, base }), true, 'fazenda mudada');
});
