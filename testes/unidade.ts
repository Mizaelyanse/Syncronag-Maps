// Regras que não podem quebrar: sincronização, geometria, trajeto e documentos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoData } from '../src/demo';
import { docProblem, formatDoc, formatPhone } from '../src/doc';
import { cleanPolygon, hectares, splitPolygon, toKml } from '../src/geo';
import { applyItems, hash, merge, normalize, pending, toItems, type Row } from '../src/items';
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
