import { PAPER_BRAND } from '../src/paperBrand';
import { placesFor } from '../src/lista/Where';
import './navegador';
import { batchRows, categoryOf, monthEnd, plan, review, type Batch } from '../src/os/batch';
import { limitsOf as coffeeLimits } from '../src/os/restrict';
import { closedNow, leftText } from '../src/os/shut';
import { whereabouts } from '../src/servico/run';
import { bytes, custom, level, limitsOf, percent as pctText, share as partOf, suggest } from '../src/limits';
import { splitSeasons } from '../src/seasons';
import { sheetsOf } from '../src/backup';
import { photosEnd } from '../src/anota/store';
import { crc32, unzip, zip } from '../src/zip';
import { dms, plantaSheet } from '../src/planta/sheet';
import { plantaInput } from '../src/planta/input';
import { fitLabel } from '../src/label';
import { fold as foldLine, isPower, powerLine, wireOf } from '../src/power';
import { angleOf, clip, crossings, cutRoads, finished, generate, grab, handles, keep as keepRows, lengthOf, openRows, pack as packRows, plants, pull, straightAt, totals, unpack as unpackRows, type P } from '../src/linhas/rows';
import { makeStreets, onStreets, streetsDone } from '../src/linhas/streets';
import { applied, gapReport, gapJob } from '../src/linhas/gaps';
import { endsOf, rowBook, setBook, setFixes } from '../src/linhas/book';
import { inRows } from '../src/planting';
import { notStarted, outside, pastEnd, reminders, type Hours } from '../src/horario/rules';
import { weekOf } from '../src/horario/HoursPage';
import { sectorsOf } from '../src/setor';
import { keptIn, withKept } from '../src/pecuaria/outbox';
import { applyItems as putItems, pending as toSend } from '../src/items';
import { split } from '../src/suporte/Contract';
import { emReais } from '../src/suporte/reais';
import { fitSize, hoursOf, missing, nextStep, plusMonths, priceOf, type Card } from '../src/suporte/store';
import { PLACE_TYPES } from '../src/placeTypes';
import { PLACE_LINES } from '../src/placeLines';
import { packId, perPage, SIZES, tagLink, tagModules, unpackId } from '../src/pecuaria/tag';
import { spotIn, walkers } from '../src/pecuaria/walk';
import { ageOf, countHeads, freeOn, groupsAt, held, looseAt } from '../src/pecuaria/heads';
import { withHeads } from '../src/pecuaria/counts';
// Regras que não podem quebrar: sincronização, geometria, trajeto e documentos.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoData } from '../src/demo';
import { docProblem, formatDoc, formatPhone } from '../src/doc';
import { cleanPolygon, hectares, splitPolygon, toKml } from '../src/geo';
import { inView, workOf } from '../src/servico/store';
import { applyItems, hash, leftover, merge, normalize, pending, toItems, type Row } from '../src/items';
import { isPerennial, patched, plantingAt } from '../src/planting';
import { flags, hours, parseNum, sumCosts, firsts, monday, inPeriod, stateOf, placeFolders, folderOf, tidy, type Order } from '../src/os/store';
import { leading } from '../src/num';
import { every } from '../src/cloud';
import { daysLeft, satelliteSources } from '../src/satellite';
import { blank, closed, join, makeGrid, pack, percent, reachOf, shape, stamp, unpack } from '../src/servico/paint';
import { newRun, settle, step, tick } from '../src/servico/run';
import { pct } from '../src/servico/paint';
import { matches } from '../src/painel/Pick';
import { targetArgs, targetProblem } from '../src/painel/Exit';
import { amountOf, fillOf, isLow, kiloOf } from '../src/painel/tanks';
import { coordinates, findPlaces } from '../src/find';
import { forestCutter, labelOf } from '../src/forest';
import { placeFeatures } from '../src/placeTypes';
import { brush, cover, extend, readPaint, share, slackOf, straighten, toLocal, write, type Paint } from '../src/servico/stroke';
import { pickNews } from '../src/tv/api';
import { ler } from '../supabase/functions/noticias/ler';
import { isHere, seasonOf, setPresent, splitHere, startHere, withoutSeason } from '../src/presence';
import { mergeRoute } from '../src/mergeRoute';
import { addPath, guideTo, mergeTracks, nearest, pathLength, removeSegment, routeLength } from '../src/route';
import { advice, lime, readings, status } from '../src/solo/interpret';
import { complete, describe, parseReport, problems, type Piece } from '../src/solo/parse';
import { backTo, flip, isStep, joinSteps, stepOf, undoStep } from '../src/steps';
import { readWidth, sameWidth, thinOf, widthOf, withRoute, withWidth } from '../src/width';
import { alive, continueWith, mainFarm, oldOne, plantedIn, sameNumber, setArchived } from '../src/archive';
import { SITUATION, situationOf, unanswered } from '../src/servico/situation';
import { delays } from '../src/os/reportPdf';
import { noteDown, noteReply, truth } from '../src/blame';
import { trimmed, under } from '../src/overlap';
import { freeColor } from '../src/cropColor';
import { weekList } from '../src/tv/Week';
import { everyDay, falls } from '../src/lista/store';
import { meetingOf } from '../src/lista/Meeting';
import { clock, lost, lostBy, since, stoppedFor, toCheck } from '../src/ocorrencia/store';
import { average, mark, markStop, newPace, speed, walk, type Span } from '../src/servico/pace';
import { build, cut, without } from '../src/servico/workReport';
import { write as writeLines } from '../src/servico/stroke';
import { lossColumns } from '../src/painel/losses';
import { draftsOf, parseDate, parseMoney, readSheet, twice } from '../src/contas/store';
import { csvCell } from '../src/csv';
import { farmAt, farmClock, farmDate, farmNow, setZone, zoneByState, zoneOf } from '../src/zone';
import { formOf, mixForms, takeTheirs } from '../src/os/clash';
import { chunks, merge as mix, newest, oneByOne, since as asked } from '../src/fresh';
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

// laudos inventados, com o desenho de dois laboratórios de verdade
const line = (y: number, ...cells: [number, string][]): Piece[] => cells.map(([x, t]) => ({ s: t, x: x - t.length * 2, y, w: t.length * 4 }));
const heads = 'pH MO P K Ca Mg H+Al Al S Na SB CTC V% m%'.split(' ').map((h, i): [number, string] => [80 + 24 * i, h]);
const cells = (vals: string) => vals.split(' ').map((v, i): [number, string] => [80 + 24 * i, v]).filter(([, v]) => v !== '_');
test('solo: laudo com o nome da amostra em cima dos números', () => {
  const r = parseReport([...line(700, [60, 'Aprovação : 01/02/2026'], [200, 'Saída :'], [240, '09/02/2026']), ...line(600, [40, 'AMOSTRA'], ...heads), ...line(588, [70, '000101 | Q 3 | MILHO | 0-20']), ...line(576, ...cells('4,5 21 5 1,2 12 3 40 4,0 _ _ 16,2 56,2 29 20')), ...line(564, [70, '000102 | Q 3 | MILHO | 20-40']), ...line(552, ...cells('4,2 15 2 0,6 3 2 44 <7,0 _ _ 5,6 49,6 11 56'))]);
  assert.equal(r.data, '2026-02-09');
  assert.equal(r.amostras.length, 2);
  const [a, b] = r.amostras;
  assert.deepEqual([a.codigo, a.ponto, a.cultura, a.de, a.ate, b.de, b.ate], ['000101', 'Q 3', 'MILHO', 0, 20, 20, 40]);
  assert.deepEqual([a.valores.ph, a.valores.p, a.valores.k, a.valores.hal, a.valores.sb, a.valores.s], [4.5, 5, 1.2, 40, 16.2, undefined]);
  assert.deepEqual(b.abaixo, ['al']);
  assert.deepEqual([...problems(a.valores), ...problems(b.valores)], []);
});
test('solo: laudo em três tabelas junta a mesma amostra, sem trocar as colunas de relação', () => {
  const name: [number, string][] = [[31, '501'], [90, '00-25 cm - P.02']];
  const r = parseReport([
    ...line(634, [223, 'pH'], [297, 'P (res.)'], [363, 'S'], [396, 'K (res)'], [441, 'Ca'], [461, 'Mg'], [480, 'Al'], [503, 'H + Al'], [532, 'M. O.']), ...line(618, [180, 'H2O'], [210, 'SMP'], [250, 'CaCl'], [320, 'mg / dm'], [328, '-3']),
    ...line(600, ...name, [180, 'n.s.'], [210, '6.40'], [250, '5.30'], [297, '18.0'], [363, '9.5'], [396, '2.10'], [441, '30.0'], [461, '9.0'], [480, '0.5'], [503, '25.0'], [532, '22.0']),
    ...line(466, [180, 'SB'], [207, 't'], [237, 'CTC'], [266, 'V'], [290, 'm'], [324, 'Ca/T'], [476, 'Ca/Mg']), ...line(438, ...name, [180, '41.10'], [207, '41.60'], [237, '66.10'], [266, '62.18'], [290, '1.20'], [324, '45.39'], [476, '3.3']),
    ...line(309, [440, 'Areia Total'], [480, 'Argila'], [515, 'Silte']), ...line(302, [184, 'B'], [220, 'Cu'], [257, 'Fe'], [295, 'Mn'], [332, 'Zn']), ...line(275, ...name, [184, '0.15'], [220, '1.0'], [257, '20'], [295, '3.0'], [332, 'n.s.'], [440, '300'], [480, '500'], [515, '200']),
  ]);
  assert.equal(r.amostras.length, 1);
  assert.deepEqual(r.amostras[0].valores, { ph: 5.3, p: 18, s: 9.5, k: 2.1, ca: 30, mg: 9, al: 0.5, hal: 25, mo: 22, sb: 41.1, ctc: 66.1, v: 62.18, m: 1.2, b: 0.15, cu: 1, fe: 20, mn: 3, areia: 300, argila: 500, silte: 200 });
});
test('solo: unidades de fora de São Paulo são convertidas', () => {
  const r = parseReport([...line(620, [80, 'cmolc/dm3 Mehlich']), ...line(600, [40, 'Amostra'], ...heads), ...line(580, [40, 'Gleba 1'], ...cells('5,0 25 8 78,2 2,0 0,8 3,0 0,2 _ _ 3,0 6,0 50 6'))]);
  const v = r.amostras[0].valores;
  assert.deepEqual([v.k, v.ca, v.hal, v.ctc, v.p, v.pMeh], [2, 20, 30, 60, undefined, 8]);
  assert.deepEqual(problems(v), []);
});
test('solo: PDF sem texto não inventa amostra, e número trocado é avisado', () => {
  assert.deepEqual(parseReport([]).amostras, []);
  assert.equal(problems({ k: 2, ca: 20, mg: 8, sb: 45 }).length, 1);
  assert.deepEqual(describe('Talhão 7 soja 0 a 20 cm'), { ponto: 'Talhão 7', cultura: 'soja', de: 0, ate: 20 });
});
test('solo: interpretação segue as faixas do IAC', () => {
  const l = (cultura: string, valores: any, de = 0) => ({ de, ate: de + 20, cultura, valores }), level = (x: any, k: string) => readings(x).find((r) => r.key === k)?.level;
  assert.deepEqual([4.3, 4.4, 5.0, 5.1, 5.6, 6.1].map((ph) => level(l('Soja', { ph }), 'ph')), ['Muito ácida', 'Ácida', 'Ácida', 'Acidez média', 'Pouco ácida', 'Quase sem acidez']);
  assert.deepEqual([0.7, 0.8, 1.6, 3.1, 6.1].map((k) => level(l('Soja', { k }), 'k')), ['Muito baixo', 'Baixo', 'Médio', 'Alto', 'Muito alto']);
  assert.deepEqual([level(l('Café', { p: 35 }), 'p'), level(l('Milho', { p: 35 }), 'p'), level(l('Eucalipto', { p: 35 }), 'p')], ['Alto', 'Médio', 'Muito alto']);
  assert.equal(level(l('Soja', { p: 3 }, 20), 'p'), undefined);
  assert.equal(lime({ ctc: 100, v: 40 }, 60, 100), 2);
  assert.equal(lime({ ctc: 100, v: 70 }, 60, 100), 0);
  assert.equal(complete({ k: 2, ca: 20, mg: 8, hal: 30 }).v, 50);
  assert.equal(status(l('Soja', { ph: 4.1, v: 20 })).tone, 'bad');
  assert.equal(status(l('Soja', { ph: 5.8, v: 72, k: 4 })).tone, 'good');
  assert.ok(advice([l('Soja', { ph: 5.8, v: 72 }), l('Soja', { ca: 2, al: 9, k: 1, mg: 1, argila: 400 }, 20)]).some((a) => a.title === 'Avaliar gesso' && a.text.includes('2400 kg')));
});

const three = (): Data => ({ ...demoData(), seasons: ['a', 'b', 'c'].map((id) => ({ id, name: `Safra ${id}` })), seasonId: 'b', crops: [{ id: 'cafe', name: 'Café', color: '#000', unit: 'sc/ha' }, { id: 'soja', name: 'Soja', color: '#000', unit: 'sc/ha' }], plantings: { 'x|a': { cropId: 'cafe', variety: 'Catuaí', yield: '40', status: 'Colhido' }, 'y|a': { cropId: 'soja' } } });
test('perene segue para as próximas safras, rotativa não', () => {
  const d = three();
  assert.deepEqual(plantingAt(d, 'x', 'c'), { variety: 'Catuaí', planted: undefined, cropId: 'cafe', herdada: 'Safra a' });
  assert.equal(plantingAt(d, 'y', 'b').cropId, undefined);
  assert.equal(plantingAt({ ...d, plantings: { 'x|b': { cropId: 'cafe' } } }, 'x', 'a').cropId, undefined);
});
test('anotar algo na safra nova não perde a perene, e tirar ou trocar vale dali para a frente', () => {
  const d = three(), noted = patched(d, 'x', { yield: '50' });
  assert.deepEqual([noted.plantings['x|b'], plantingAt(noted, 'x', 'b').cropId, plantingAt(noted, 'x', 'c').yield], [{ yield: '50' }, 'cafe', undefined]);
  const off = patched(d, 'x', { cropId: undefined });
  assert.deepEqual(['a', 'b', 'c'].map((s) => plantingAt(off, 'x', s).cropId), ['cafe', '', undefined]);
  const swap = patched(d, 'x', { cropId: 'soja' });
  assert.deepEqual(['a', 'b', 'c'].map((s) => plantingAt(swap, 'x', s).cropId), ['cafe', 'soja', undefined]);
  assert.deepEqual(patched(d, 'y', { cropId: undefined }).plantings['y|b'], {});
});
test('o nome diz se é perene, e a marca do cadastro manda', () => {
  const crop = (name: string, perene?: boolean) => isPerennial({ id: '', name, color: '', unit: '', perene });
  assert.deepEqual(['Café', 'Laranja', 'Abacate', 'Citros', 'Cana-de-açúcar'].map((n) => crop(n)), [true, true, true, true, true]);
  assert.deepEqual(['Soja', 'Milho', 'Sorgo', 'Batata', 'Feijão', 'Canola', 'Trigo'].map((n) => crop(n)), [false, false, false, false, false, false, false]);
  assert.deepEqual([crop('Café', false), crop('Soja', true)], [false, true]);
});

test('talhão desativado numa safra continua nas outras, e a safra criada depois segue a última', () => {
  const d = three(), see = (x: Data, id = 'x') => x.seasons.map((s) => (isHere(x, id, s.id) ? 1 : 0)).join('');
  assert.equal(see(d), '111');
  assert.equal(see(setPresent(d, 'x', 'b', false)), '101');
  assert.equal(setPresent(d, 'x', 'a', false).plantings['x|a'].cropId, 'cafe', 'a cultura não se perde');
  const last = setPresent(d, 'x', 'c', false), more = { ...last, seasons: [...last.seasons, { id: 'd', name: 'Safra d' }] };
  assert.equal(see(more), '1100');
  assert.equal(see(setPresent(more, 'x', 'd', true)), '1101');
  assert.equal(see(setPresent(setPresent(d, 'x', 'b', false), 'x', 'b', true)), '111');
});
test('talhão novo não aparece no passado, e excluir uma safra não mexe nas outras', () => {
  const d = { ...three(), fields: [{ ...demoData().fields[0], id: 'n' }] }, see = (x: Data, id = 'n') => x.seasons.map((s) => (isHere(x, id, s.id) ? 1 : 0)).join('');
  const born = startHere(d, ['n'], 'b');
  assert.equal(see(born), '011');
  assert.equal(see(withoutSeason(born, 'b')), '01');
  assert.equal(see(withoutSeason(born, 'a')), '11');
  assert.deepEqual(startHere(d, ['n'], 'a'), d);
});
test('dividir numa safra deixa o talhão inteiro nas anteriores e leva a cultura perene', () => {
  const base = { ...demoData().fields[0], id: 'x' }, made = ['p', 'q'].map((id) => ({ ...base, id }));
  const d = { ...three(), fields: [base] }, see = (x: Data, id: string) => x.seasons.map((s) => (isHere(x, id, s.id) ? 1 : 0)).join('');
  const cut = splitHere(d, base, made);
  assert.deepEqual(['x', 'p', 'q'].map((id) => see(cut, id)), ['100', '011', '011']);
  assert.equal(cut.plantings['x|a'].cropId, 'cafe');
  assert.deepEqual(['b', 'c'].map((s) => plantingAt(cut, 'p', s).cropId), ['cafe', 'cafe']);
  const first = splitHere({ ...d, seasonId: 'a' }, base, made);
  assert.deepEqual([first.fields.map((f) => f.id), see(first, 'p'), first.plantings['x|a'], first.plantings['p|a'].yield], [['p', 'q'], '111', undefined, '40']);
});

test('análise ou ordem sem safra é da primeira, e nunca some', () => {
  const d = three();
  assert.deepEqual([{ safra: 'b' }, {}, { safra: null }, { safra: 'apagada' }].map((x) => seasonOf(d, x)), ['b', 'a', 'a', 'a']);
});

test('ordem: horas, custo que falta e números digitados', () => {
  assert.equal(hours({ inicio: '22:00', fim: '01:30' }), 3.5);
  assert.deepEqual(['1.234,5', '2.000', '1.250.000', '12.5', '0.500', '1250', '', 'x'].map(parseNum), [1234.5, 2000, 1250000, 12.5, 0.5, 1250, null, NaN]);
  const o = (mao_obra: number | null, diesel: number | null, produtos: number) => ({ ordens_custos: { mao_obra, diesel, produtos } }) as Order;
  const s = sumCosts([o(10, 20, 30), o(null, 5, 0), o(1, null, 0), { ordens_custos: null } as Order]);
  assert.deepEqual([s.mao, s.diesel, s.produtos, s.total, s.noWage.length, s.noFuel.length], [11, 25, 30, 66, 1, 1]);
});

test('ordem: litros a menos do calculado ou do que constava avisam antes', () => {
  assert.deepEqual(flags({ gasto: 48, litros: 48 }, 48), []);
  assert.deepEqual(flags({ gasto: 48, litros: null }, 48), [], 'sem abastecer não há o que sinalizar');
  assert.equal(flags({ gasto: 48, litros: 20 }, 48).length, 1);
  assert.equal(flags({ gasto: 10, litros: 20 }, 48).length, 2);
  assert.equal(flags({ gasto: 48, litros: null }, 48, { diesel_gasto: 48, abastecido: 60 }).length, 1, 'apagar os litros');
  assert.deepEqual(flags({ gasto: 5, litros: 5 }, null), [], 'sem consumo cadastrado não há com o que comparar');
});

test('notícias: lê título, link e data, e ignora o que não bate', () => {
  const item = (h: string, t: string, d: string) => `<h2 class="x"> <a class="y" href="${h}">${t}</a></h2><p>resumo</p><span>${d}</span>`, url = 'https://www.gov.br/conab/pt-br/assuntos/noticias/';
  const html = item(`${url}a`, 'Preço do milho sobe &amp; soja <b>recua</b> em dezembro', '23/12/2026') + item(`${url}b`, 'Notícia sem data nenhuma na página', '') + item('https://outro.com/noticias/c', 'Site de fora não entra na faixa', '23/12/2026') + item('javascript:alert(1)//noticias/', 'Endereço estranho não entra na faixa', '23/12/2026');
  assert.deepEqual(ler(html, 'Conab'), [{ link: `${url}a`, titulo: 'Preço do milho sobe & soja recua em dezembro', fonte: 'Conab', data: '2026-12-23' }]);
});
test('notícias: primeiro o que a fazenda planta, sem aviso de pauta e sem coisa velha', () => {
  const n = (titulo: string, data = '2026-12-20') => ({ titulo, data, fonte: 'Conab' });
  const got = pickNews([n('Exportação de carne bate recorde', '2026-12-23'), n('Preço do café despenca em Minas'), n('AVISO DE PAUTA – Safra de café'), n('Safra de cana cresce', '2026-10-01'), n('Ministro recebe comitiva'), n('Ministério entrega R$ 9 milhões em obras'), n('Produção de cana-de-açúcar aumenta')], ['Café', 'Cana-de-açúcar', 'Milho'], new Date(2026, 11, 24));
  assert.deepEqual(got.map((x) => x.split(': ')[1]), ['Preço do café despenca em Minas', 'Produção de cana-de-açúcar aumenta', 'Exportação de carne bate recorde']);
  assert.ok(got[0].startsWith('Conab, 20/12: '));
});

test('produtividade com ponto de milhar não vira um número mil vezes menor', () => {
  assert.deepEqual(['4.500', '62,5', '62.5', '1.250,5', '62 sacas', '', 'boa', undefined].map((v) => leading(v)), [4500, 62.5, 62.5, 1250.5, 62, 0, 0, 0]);
});
test('listas com mais de mil linhas chegam inteiras, e pela metade não valem', async () => {
  const rows = Array.from({ length: 2300 }, (_, i) => i);
  assert.deepEqual(await every((a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null })), rows);
  assert.equal(await every((a, b) => Promise.resolve(a ? { data: null, error: 'x' } : { data: rows.slice(a, b + 1), error: null })), null);
});
test('com chave, o satélite vem do endereço oficial; sem chave, não há satélite', () => {
  const key = satelliteSources('a.b-c_d'), old = satelliteSources(null);
assert.match(key.sat!.tiles![0], /^https:\/\/ibasemaps-api\.arcgis\.com\/.+\/World_Imagery\/.+token=a\.b-c_d$/);
  assert.deepEqual(old, {});
  assert.match(key.sat!.attribution!, /Powered by Esri/);
});
test('aviso da chave: a partir de 30 dias', () => {
  const now = new Date(2027, 10, 25);
  assert.deepEqual(['2027-12-25', '2027-11-25', '2027-11-20'].map((d) => daysLeft(d, now)), [30, 0, -5]);
});

// pintura do serviço: talhão de 200 por 100 m perto do equador do teste
const lot = (w: number, h: number) => { const x = -47, y = -22, mx = 111320 * Math.cos((y * Math.PI) / 180), a = w / mx, b = h / 110574; return { type: 'Polygon' as const, coordinates: [[[x, y], [x + a, y], [x + a, y - b], [x, y - b], [x, y]]] }; };
const spot = (g: ReturnType<typeof lot>, east: number, south: number) => { const [x, y] = g.coordinates[0][0]; return [x + east / (111320 * Math.cos((y * Math.PI) / 180)), y - south / 110574]; };
test('pintura: só dentro do talhão, com a largura do implemento', () => {
  const g = lot(200, 100), grid = makeGrid(g), m = blank(grid);
  assert.equal(grid.cell, 2.5);
  assert.ok(Math.abs(grid.inside.length * 6.25 - 20000) < 400);
  assert.equal(stamp(grid, m, spot(g, -50, -200), spot(g, 250, -200), 10), false);
  stamp(grid, m, spot(g, -50, 50), spot(g, 250, 50), 10);
  assert.ok(percent(m) >= 19 && percent(m) <= 21, String(percent(m)));
  assert.deepEqual([18, 12, 2].map((w) => +reachOf(w).toFixed(2)), [10.5, 7.5, 1.9]); // 3 m a mais ao todo
});
test('pintura: fecha a falha pequena e deixa a grande', () => {
  const g = lot(200, 100), grid = makeGrid(g), all = blank(grid).fill(1), hole = (east: number, size: number) => { for (let i = 0; i < grid.inside.length; i++) { const c = (grid.inside[i] % grid.cols) * grid.cell, r = Math.floor(grid.inside[i] / grid.cols) * grid.cell; if (Math.abs(c - east) < size / 2 && Math.abs(r - 50) < size / 2) all[i] = 0; } };
  hole(40, 12); hole(140, 40);
  const done = closed(grid, all), empty = done.length - done.reduce((s, v) => s + v, 0);
  assert.ok(empty * 6.25 > 1300 && empty * 6.25 < 1800, String(empty * 6.25));
  assert.equal(percent(closed(grid, blank(grid))), 0);
  assert.deepEqual([0, 0.04, 0.6, 9.99, 10, 47.8, 100].map(pct), ['0%', '0,0%', '0,6%', '9,9%', '10%', '47%', '100%']);
});
test('pintura: vai e volta do servidor igual, e duas pessoas somam', () => {
  const g = lot(700, 500), grid = makeGrid(g), a = blank(grid), b = blank(grid);
  for (let i = 0; i < 9; i++) stamp(grid, a, spot(g, 10, i * 50), spot(g, 680, i * 50 + 13), 7);
  stamp(grid, b, spot(g, 300, 0), spot(g, 310, 500), 9);
  assert.deepEqual(unpack(grid, pack(a)), a);
  assert.ok(pack(a).length < 4000, String(pack(a).length));
  assert.deepEqual(unpack(grid, ''), blank(grid));
  assert.deepEqual(unpack(grid, '***'), blank(grid));
  assert.ok(percent(join(a, b)) > percent(a));
  const m2 = shape(grid, a).reduce((s, [r]) => s + Math.abs((r[2][0] - r[0][0]) * grid.mx * (r[1][1] - r[0][1]) * grid.my), 0);
  assert.ok(Math.abs(m2 - a.reduce((s, v) => s + v, 0) * grid.cell ** 2) < 60);
});
const drive = (g: ReturnType<typeof lot>, width: number) => {
  const grid = makeGrid(g), reach = reachOf(width), paint: Paint = { strokes: [], old: '' };
  let r = newRun(0), t = 0;
  return { grid, reach, paint, get run() { return r; }, set run(v) { r = v; }, get time() { return t; },
    go(e: number, s: number, dt = 5, accuracy = 6) { t += dt * 1000; const x = step(r, { p: spot(g, e, s), accuracy, time: t }, g); r = x.run; for (const [a, b] of x.held ?? []) extend(paint, toLocal(grid, a), toLocal(grid, b)); if (x.from) extend(paint, toLocal(grid, x.from), toLocal(grid, r.last!.p)); return !!x.from || !!x.held?.length; },
    pct() { const m = cover(grid, g, [paint], reach); return share(grid, closed(grid, m), [paint], reach); } };
};
const mid = (d: ReturnType<typeof drive>) => d.paint.strokes.length;
test('serviço: salto do GPS que volta não pinta nada fora do caminho', () => {
  // o que aconteceu em 28/12: pulou 100 m em passos de quase 30 m por segundo, ficou um pouco e voltou
  const d = drive(lot(300, 200), 2), c = drive(lot(300, 200), 2);
  const road = (x: typeof d, jump: boolean) => {
    for (let k = 0; k <= 40; k++) x.go(20 + k * 1.5, 50, 1);
    [30, 58, 87, 100, 100, 101, 100, 71, 42, 13].forEach((n, k) => x.go(81.5 + k * 1.5, jump ? 50 + n : 50, 1));
    for (let k = 0; k <= 40; k++) x.go(96.5 + k * 1.5, 50, 1);
  };
  road(d, true); road(c, false);
  assert.equal(d.run.hop, undefined);
  const lim = toLocal(d.grid, spot(lot(300, 200), 80, 70))[1], base = toLocal(d.grid, spot(lot(300, 200), 80, 50))[1];
  for (const q of d.paint.strokes.flat()) assert.ok(Math.abs(q[1] - base) < Math.abs(lim - base), 'pintou no salto');
  assert.ok(Math.abs(d.pct() - c.pct()) < 0.15, `${d.pct()} ${c.pct()}`); // e o trecho de verdade não se perde
});
test('serviço: salto que se confirma vale, sem perder o que esperou', () => {
  const d = drive(lot(300, 200), 2);
  for (let k = 0; k <= 20; k++) d.go(20 + k * 1.5, 50, 1);
  const before = d.pct(), n = mid(d);
  for (let k = 0; k < 9; k++) assert.equal(d.go(60 + k * 1.5, 150, 1), false);
  assert.equal(d.pct(), before); assert.equal(mid(d), n);
  for (let k = 9; k <= 40; k++) d.go(60 + k * 1.5, 150, 1);
  assert.equal(d.run.hop, undefined);
  const e = drive(lot(300, 200), 2); for (let k = 0; k <= 40; k++) e.go(60 + k * 1.5, 150, 1);
  assert.ok(Math.abs(d.pct() - before - e.pct()) < 0.15, `${d.pct()} ${before} ${e.pct()}`);
  assert.equal(mid(d), n + 1); // e nada liga um lugar ao outro
});
test('serviço: salto confirmado depois de o sinal sumir não perde o ponto que esperava', () => {
  const d = drive(lot(300, 200), 2);
  for (let k = 0; k <= 20; k++) d.go(20 + k * 1.5, 50, 1);
  const n = mid(d);
  d.go(100, 150, 1); d.go(110, 150, 300);
  assert.equal(d.run.hop, undefined); assert.ok(mid(d) > n + 1, String(mid(d) - n));
});
test('serviço: parar no meio da espera pinta o que esperava', () => {
  const d = drive(lot(300, 200), 2);
  for (let k = 0; k <= 20; k++) d.go(20 + k * 1.5, 50, 1);
  for (let k = 0; k < 5; k++) d.go(60 + k * 1.5, 150, 1);
  const r = settle(d.run, lot(300, 200));
  assert.equal(r.held?.length, 3); /* passo menor que 2 m junta com o seguinte */ assert.equal(r.run.hop, undefined); assert.equal(settle(r.run, lot(300, 200)).held, undefined);
});
test('serviço: a pintura mostra o trajeto e some ao encerrar, sem mudar a cor da cultura', () => {
  const g = lot(200, 100), d = drive(g, 8), crops = [{ id: 'cafe', name: 'Café', color: '#6b3a2a' }, { id: 'milho', name: 'Milho', color: '#e8921c' }] as any;
  for (let k = 0; k < 10; k++) d.go(20 + k * 8, 50);
  const of = (tipo: string, status: string, cultura = 'cafe') => workOf({ list: [{ id: 's', campo: 'c', safra: 'a', tipo, status, cultura, contorno: g, largura: 8 }] as any, paint: { s: { eu: write(d.paint) } } }, null, 'a', crops);
  for (const tipo of ['preparo', 'plantio', 'adubacao', 'pulverizacao', 'colheita', 'outro']) { assert.equal(of(tipo, 'parado').length, 1, tipo); assert.equal(of(tipo, 'feito').length, 0, tipo); assert.equal(of(tipo, 'programado').length, 0, tipo); }
  for (const c of crops) { const x = of('plantio', 'andando', c.id)[0].properties!.color; assert.match(x, /^#[0-9a-f]{6}$/); assert.notEqual(x, c.color); }
});
test('serviço: no mapa parado a pintura não aparece; ao vivo, só a máquina escolhida', () => {
  assert.deepEqual(inView(undefined, []), []); assert.deepEqual(inView('a', []), ['a']); assert.deepEqual(inView(undefined, ['b']), ['b']);
  const g = lot(100, 100), list = ['a', 'b'].map((id) => ({ id, campo: 'c', safra: 's', tipo: 'preparo', status: 'andando', contorno: g, largura: 4 })) as any;
  assert.equal(workOf({ list, paint: {} }, null, 's', [], ['b']).length, 1); assert.equal(workOf({ list, paint: {} }, null, 's', [], []).length, 0);
});
test('serviço: um dia inteiro de pintura estreita não pesa no mapa', () => {
  const g = lot(130, 240), grid = makeGrid(g), reach = reachOf(2), p: Paint = { strokes: [[]], old: '' };
  for (let k = 0; k < 30; k++) for (let i = 0; i <= 120; i++) { const y = k % 2 ? 240 - i * 2 : i * 2; p.strokes[0].push([3 + k * 3.6 + Math.sin(i * 1.7) * 0.5, y]); }
  const mask = cover(grid, g, [p], reach), out = brush(grid, g, reach)([p], mask, closed(grid, mask)), [w, n] = g.coordinates[0][0], [e, s] = g.coordinates[0][2], e6 = 1e-6;
  assert.ok(out.flat(2).length < 75000, `${out.flat(2).length} pontos`);
  for (const [x, y] of out.flat(2)) assert.ok(x >= Math.min(w, e) - e6 && x <= Math.max(w, e) + e6 && y >= Math.min(n, s) - e6 && y <= Math.max(n, s) + e6, 'saiu do talhão');
});
test('serviço: outro salto durante a espera não joga fora o que esperava', () => {
  const d = drive(lot(300, 200), 2), a = drive(lot(300, 200), 2);
  const rows = (x: typeof d) => { for (const s of [100, 150]) for (let k = 0; k < 7; k++) x.go(60 + k * 1.5, s, 1); };
  for (let k = 0; k <= 20; k++) d.go(20 + k * 1.5, 30, 1);
  const before = d.pct(); rows(d);
  for (const s of [100, 150]) for (let k = 0; k < 7; k++) a.go(60 + k * 1.5, s, k ? 1 : 200);
  assert.equal(d.run.hop, undefined);
  assert.ok(Math.abs(d.pct() - before - a.pct()) < 0.15, `${d.pct()} ${before} ${a.pct()}`);
});
test('serviço: entra, pinta, sai e para em um minuto, volta e continua, some e desliga', () => {
  const d = drive(lot(200, 100), 8);
  d.go(-300, 50); assert.equal(d.run.phase, 'indo'); assert.equal(d.pct(), 0);
  d.go(5, 50, 60); assert.equal(d.run.phase, 'on');
  for (let e = 20; e <= 195; e += 15) d.go(e, 50);
  assert.equal(d.go(100, 90, 5, 80), false); // sinal ruim não pinta
  d.go(212, 50); assert.equal(d.run.left, null); // manobra na borda não conta como saída
  const pct = d.pct(); assert.ok(pct >= 9, String(pct));
  d.go(260, 50); d.go(300, 50, 40); assert.equal(d.run.phase, 'on');
  d.go(300, 60, 40); assert.equal(d.run.phase, 'fora');
  assert.equal(d.pct(), pct);
  d.go(190, 80, 600); assert.equal(d.run.phase, 'on');
  d.go(260, 80); d.run = tick(d.run, d.time + 61e3)!; assert.equal(d.run.phase, 'fora'); // GPS calado do lado de fora
  assert.equal(tick(d.run, d.time + 3 * 36e5), null);
  // esqueceu ligado dentro do talhão: com o GPS tremendo parado, para depois de 2 horas. Antes disso, ou andando, continua
  let f = newRun(0), at = 0; const box: Polygon = { type: 'Polygon', coordinates: [[[0, 0], [0.01, 0], [0.01, 0.01], [0, 0.01], [0, 0]]] }, fix = (x: number, y: number) => { at += 60e3; f = step(f, { p: [x, y], accuracy: 5, time: at }, box).run; };
  for (let i = 0; i < 5; i++) fix(0.004 + i * 0.0005, 0.005);
  const stop = at;
  for (let i = 0; i < 110; i++) { fix(0.006 + (i % 2) * 0.00004, 0.005); assert.ok(tick(f, at), 'almoço longo não para'); }
  for (let i = 0; i < 15; i++) fix(0.006 + (i % 2) * 0.00004, 0.005);
  assert.equal(tick(f, stop + 2 * 36e5 + 1), null);
  fix(0.007, 0.005); assert.ok(tick(f, at), 'voltou a andar');
});
test('serviço: de carro, a 50 km/h, entrando de fora, pinta a faixa inteira desde a borda', () => {
  const a = drive(lot(400, 1400), 20), b = drive(lot(400, 1400), 20);
  for (let s = -300; s <= 1700; s += 14) a.go(200, s, 1, 12);
  for (let s = -300; s <= 1700; s += 110) b.go(200, s, 8, 40); // GPS falhando, uma posição a cada 8 s
  assert.ok(a.pct() >= 5.2 && a.pct() <= 6.3, // 23 m de 400
    String(a.pct()));
  assert.ok(Math.abs(b.pct() - a.pct()) < 0.5, String(b.pct())); // só a saída do talhão pode faltar um pedaço
});
test('pincelada: manobra fora da divisa não deixa pingo', () => {
  const g = lot(400, 400), grid = makeGrid(g), reach = reachOf(18), draw = (x: number) => { const p: Paint = { strokes: [[[x, 200], [x, 201]]], old: '' }, m = cover(grid, g, [p], reach); return brush(grid, g, reach)([p], m, closed(grid, m)); };
  assert.equal(draw(-14.5).length, 0);
  assert.equal(draw(200).length, 1);
});
test('pincelada: endireita o tremor, guarda pouco e volta igual', () => {
  const d = drive(lot(300, 1000), 20), wobble = (i: number) => Math.sin(i * 2.3) * 1.2;
  for (let i = 0; i <= 98; i++) d.go(60 + wobble(i), 5 + i * 10);
  for (let i = 98; i >= 0; i--) d.go(82 + wobble(i), 5 + i * 10);
  const one = straighten(d.paint.strokes[0], slackOf(d.reach));
  assert.equal(d.paint.strokes.length, 1);
  assert.ok(one.length <= 8, String(one.length)); // ida, curva e volta
  const back = readPaint(write({ strokes: [one], old: '' }));
  assert.ok(back.strokes[0].every((p, i) => Math.hypot(p[0] - one[i][0], p[1] - one[i][1]) < 0.1));
  assert.ok(write({ strokes: [one], old: '' }).length < 60);
  assert.deepEqual(readPaint('AQID'), { strokes: [], old: 'AQID' });
});
test('pincelada: nada passa da divisa, e a área bate com a porcentagem', () => {
  const g = lot(200, 300), d = drive(g, 20);
  for (let s = -40; s <= 340; s += 10) d.go(8, s); // rente à divisa
  const mask = cover(d.grid, g, [d.paint], d.reach), out = brush(d.grid, g, d.reach)([d.paint], mask, closed(d.grid, mask)), [w, n] = g.coordinates[0][0], [e, s] = g.coordinates[0][2];
  for (const p of out) for (const [x, y] of p[0]) assert.ok(x > w - 1e-6 && x < e + 1e-6 && y < n + 1e-6 && y > s - 1e-6);
  assert.ok(d.pct() >= 10 && d.pct() <= 12, String(d.pct())); // 23 m de 200
});
test('talhão comprido e torto não fica com quadradinho gigante, e o que era do jeito antigo ainda abre', () => {
  const g = { type: 'Polygon' as const, coordinates: [[[-47, -22], [-46.999, -22], [-46.86, -22.1], [-46.861, -22.1], [-47, -22]]] };
  assert.ok(makeGrid(g).cell < 12, String(makeGrid(g).cell));
  assert.ok(makeGrid(g, true).cell > 40);
  const f = lot(200, 100), o = makeGrid(f, true), m = blank(o).fill(1), k = makeGrid(f);
  assert.ok(percent(cover(k, f, [readPaint(pack(m))], 5)) >= 99);
});

test('mata: fica por cima e tira do desenho o que está embaixo', () => {
  const box = (w: number, s: number, e: number, n: number): any => ({ type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
  const place = (id: string, type: string, geometry: any): any => ({ id, type, geometry, farmId: 'x', name: '' });
  const mata = place('m', 'mata', box(4, 0, 6, 10)), agua = place('a', 'represa', box(5, 2, 9, 4)), lago = place('l', 'represa', box(4.5, 6, 5.5, 7)), field: any = { id: 'f', geometry: box(0, 0, 10, 10) };
  for (const order of [[mata, agua, lago], [lago, agua, mata]]) {
    const wood = forestCutter(order), cut = wood.cut(field.geometry)!;
    assert.equal(cut.type, 'MultiPolygon'); // a mata atravessa e divide o desenho em dois
    assert.ok(![...cut.coordinates.flat(2)].some((p: any) => p[0] > 4.01 && p[0] < 5.99));
    const at = labelOf(cut); assert.ok(at[0] < 4 || at[0] > 6);
    const { areas } = placeFeatures(order, null, [field]), of = (id: string) => areas.find((x) => x.properties!.id === id)!;
    assert.deepEqual(areas.map((x) => x.properties!.id), ['a', 'm', 'l']); // água, mata, e o lago de dentro da mata por cima
    assert.ok(areas.every((x) => x.properties!.over));
    assert.ok(Math.min(...(of('a').geometry as any).coordinates[0].map((p: any) => p[0])) >= 5.99);
    assert.deepEqual(of('l').geometry, lago.geometry);
    assert.equal(wood.paint({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [box(3, 1, 7, 2).coordinates, box(4.2, 1, 5, 2).coordinates] } }).geometry.type === 'MultiPolygon' && (wood.paint({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [box(3, 1, 7, 2).coordinates, box(4.2, 1, 5, 2).coordinates] } }).geometry as any).coordinates.length, 2);
  }
  assert.equal(forestCutter([agua]).cut(field.geometry), field.geometry); // sem mata, nada muda
});

test('busca: talhão pelo número, código ou nome, na safra, e fazenda', () => {
  const g: any = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, f = (id: string, farmId: string, number: string, name = ''): any => ({ id, farmId, number, name, soil: '', geometry: g });
  const d: any = normalize({ farms: [{ id: 'a', name: 'São Caetano' }, { id: 'b', name: 'Santa Rita' }], seasons: [{ id: 's', name: '26/27' }], crops: [], places: [], plantings: {}, farmId: 'a', seasonId: 's', fields: [f('1', 'a', '1', 'Baixada'), f('2', 'a', '10'), f('3', 'a', '05', 'Pivô Central'), f('4', 'b', '1'), f('5', 'b', 'SR-81', 'Várzea')] } as any);
  const ids = (q: string, only = false) => findPlaces(d, q, only).map((h) => (h.kind === 'farm' ? h.farm.name : h.field.id)).join();
  assert.equal(ids('1'), '1,2,4'); // o igual antes, e a fazenda aberta primeiro
  assert.equal(ids('talhão 5'), '3');
  assert.equal(ids('pivo'), '3');
  assert.equal(ids('central'), '3');
  assert.equal(ids('sr-81'), '5');
  assert.equal(ids('81'), '5');
  assert.equal(ids('varzea', true), ''); // desenhando, não sai da fazenda
  assert.equal(ids('sao caetano'), 'São Caetano');
  assert.equal(ids('  '), '');
  assert.deepEqual(coordinates('-12.68, -55.72'), [-55.72, -12.68]);
  assert.equal(coordinates('12'), null);
});

test('tonéis: entrada menos saída, diesel em litros', () => {
  assert.deepEqual([kiloOf('sc'), kiloOf('t'), kiloOf('@'), kiloOf('L', true), kiloOf('un')], [60, 1000, 15, 0.84, null]);
  const tank = (x: any): any => ({ id: 'a', nome: 'A', tipo: 'leite', capacidade: 2000, origem: 'manual', ref: null, entrou: 1500, saiu: 500, criado_em: '', ...x }), stock: any = [{ id: 'd', nome: 'Diesel', categoria: 'Combustível', unidade: 'L', saldo: 1000 }];
  const of = (x: any) => { const f = fillOf(tank(x), stock); return [Math.round(f.amount), f.level, f.lost]; };
  assert.deepEqual(of({}), [1000, 0.5, false]);
  assert.deepEqual(of({ origem: 'estoque', ref: 'd', tipo: 'combustivel', capacidade: 1000 }), [1000, 1, false]);
  assert.deepEqual([amountOf(1200, 'combustivel'), amountOf(1200, 'leite')], ['1.200 litros', '1.200 kg']);
  assert.deepEqual(of({ origem: 'estoque', ref: 'x' }), [0, 0, true]);
  assert.deepEqual(of({ capacidade: 500 }), [1000, 1, false]);
});

test('histórico: a ordem de vários dias aparece se tocar o período', () => {
  const l = [{ id: 1, data: '2026-10-01', data_final: '2026-10-05' }, { id: 2, data: '2026-10-10', data_final: null }, { id: 3, data: '2026-11-01' }], ids = (a: string, b: string) => inPeriod(l, a, b).map((o) => o.id);
  assert.deepEqual([ids('', ''), ids('2026-10-05', '2026-10-09'), ids('2026-10-06', ''), ids('', '2026-10-01'), ids('2026-10-10', '2026-10-10')], [[1, 2, 3], [1], [2, 3], [1], [2]]);
});

test('cronograma: a semana começa na segunda, e a equipe aparece junta', () => {
  assert.deepEqual(['2026-12-28', '2026-12-26', '2027-01-03', '2026-03-01'].map(monday), ['2026-12-28', '2026-12-21', '2026-12-28', '2026-02-23']);
  assert.deepEqual([firsts([]), firsts(['Ana Reis']), firsts(['Ana Reis', 'Oto Lima', 'Leo'])], ['', 'Ana', 'Ana, Oto e Leo']);
  const o: any = { aberta: true, missao: {}, enviada_em: null, data: '2999-01-01' }, s = (x: any): any => ({ tipo: 'outro', bracal: true, feito: 0, status: 'programado', ...x });
  assert.deepEqual([stateOf(o, undefined).note, stateOf({ ...o, enviada_em: 'x' }, undefined).note].map((t) => t.split(',')[0]), ['guardada', 'sem missão no celular']);
  assert.deepEqual([stateOf(o, undefined).tone, stateOf({ ...o, enviada_em: 'x' }, undefined).tone, stateOf(o, s({})).tone, stateOf(o, s({ status: 'andando', bracal: null, tipo: 'preparo' })).tone, stateOf(o, s({ status: 'parado', feito: 100, pediu: 'Oto Lima' })).tone], ['esperando', 'esperando', 'esperando', 'andando', 'conferir']);
});
test('diesel baixo: só no diesel, e só com limite', () => {
  const low = (x: any) => isLow(fillOf({ id: 'a', nome: 'A', tipo: 'combustivel', capacidade: 5000, origem: 'manual', ref: null, entrou: 1000, saiu: 100, minimo: 900, liberados: null, criado_em: '', ...x } as any, []));
  assert.deepEqual([low({}), low({ minimo: 899 }), low({ minimo: null }), low({ tipo: 'leite' })], [true, false, false, false]);
});

test('pastas de lugar: o mesmo nome é a mesma pasta, com ou sem maiúscula', () => {
  const o = (local: string | null, aberta = false): any => ({ campo: local ? 'local' : 'f1', local, aberta });
  const f = placeFolders([o('Silo 10'), o('curral ', true), o('Curral'), o(null), o('Silo 2')]);
  assert.deepEqual(f.map((x) => [x.name, x.n, x.open]), [['Curral', 1, 1], ['Silo 2', 1, 0], ['Silo 10', 1, 0]]);
  assert.equal(folderOf(o('CURRAL')), f[0].id);
  assert.equal(folderOf(o(null)), 'f1');
  assert.equal(tidy('  casa   de  máquinas '), 'Casa de máquinas');
});

test('destino da saída: acha escrevendo, e cada tonel pede o seu', () => {
  const l = [{ id: '1', name: 'John Deere (37)', hint: 'Trator', also: '37' }, { id: '2', name: 'Massey 4275', hint: 'Trator', also: '12' }, { id: '3', name: 'Caminhão Mercedes', hint: 'Caminhão', also: 'ABC-1D37' }], f = (t: string) => matches(l, t).map((x) => x.id).join('');
  assert.deepEqual([f(''), f('jo'), f('37'), f('trator'), f('caminhao'), f('deere john'), f('zzz')], ['', '1', '13', '12', '3', '1', '']);
  assert.deepEqual([targetProblem('combustivel', '', ''), targetProblem('leite', '', ''), targetProblem('beneficiamento', ' ', '')].map(Boolean), [true, true, true]);
  assert.deepEqual([targetProblem('colheita', 'x', ''), targetProblem('leite', 'perda', 'Azedou')], ['', '']);
  assert.ok(targetProblem('leite', 'perda', ' '));
  assert.deepEqual(targetArgs('beneficiamento', 'Curral'), { p_maquina: null, p_armazem: null, p_destino: 'Curral' });
  assert.deepEqual(targetArgs('leite', 'a1'), { p_maquina: null, p_armazem: 'a1', p_destino: '' });
});

test('pecuária: idade, carência e quantas cabeças em cada lugar', () => {
  const day = new Date(2026, 11, 26);
  assert.deepEqual([ageOf('2026-12-14', day), ageOf('2026-07-26', day), ageOf('2023-12-27', day), ageOf('2023-12-26', day)], ['12 dias', '5 meses', '2 anos', '3 anos']);
  assert.deepEqual([held({ carencia_ate: '2026-12-26' }, '2026-12-26'), held({ carencia_ate: '2026-12-25' }, '2026-12-26'), held({ carencia_ate: null })], [true, false, false]);
  assert.equal(freeOn('2026-12-31'), '01/01/2027');
  const a = (id: string, x = {}) => ({ id, curral: 'c', area: null, lote: null, situacao: 'ativo', ...x }) as any, l = (id: string, cabecas: number, area: string | null, ativo = true) => ({ id, curral: 'c', cabecas, area, ativo }) as any;
  const animals = [a('1', { lote: 'L' }), a('2', { lote: 'L' }), a('3', { area: 'P' }), a('4', { situacao: 'vendido', area: 'P' }), a('5', { curral: 'x' })], lots = [l('L', 0, 'P'), l('M', 20, 'Q'), l('N', 9, 'Q', false)], n = countHeads('c', animals, lots);
  assert.deepEqual([n.total, n.lot.get('L'), n.lot.get('M'), n.area.get('P'), n.area.get('Q')], [23, 2, 20, 3, 20]);
  const p = (id: string, type: string, cabe?: number) => ({ id, type, name: id, cabe, geometry: { type: 'Polygon', coordinates: [] } }) as any;
  assert.deepEqual(withHeads({ on: true, animals, lots } as any, 'c', [p('P', 'piquete', 2), p('Q', 'curral'), p('R', 'represa')]).map((x) => x.name), ['P\n3 de 2 (cheio)', 'Q\n20 animais', 'R']);
});

test('QR do animal: vai e volta, e código errado não passa', () => {
  for (const id of ['00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff', '3f2a9c10-7be4-4d1a-9f03-c2d5e8a1b647']) assert.equal(unpackId(packId(id)), id);
  assert.deepEqual([unpackId(null), unpackId(''), unpackId('abc'), unpackId("'; drop table--aaaaaaa"), unpackId('a'.repeat(23))], [null, null, null, null, null]);
  assert.ok(tagModules(tagLink('https://mizaelyanse.github.io/Syncronag-Maps/', 'ffffffff-ffff-ffff-ffff-ffffffffffff')).length <= 45);
  assert.deepEqual(SIZES.map((s) => perPage(s).n), [9, 4, 1]);
});

test('giro: metade em cada área, e os pontinhos saem de uma e chegam na outra', () => {
  const l = (x = {}) => ({ id: 'L', curral: 'c', nome: 'Vacas', area: 'A', cabecas: 30, fora: {}, ativo: true, ...x }) as any, a = (id: string, area: string | null) => ({ id, curral: 'c', lote: 'L', area, situacao: 'ativo' }) as any;
  const lots = [l({ fora: { B: 15 } })], animals = [a('1', null), a('2', 'B')], n = countHeads('c', animals, lots);
  assert.deepEqual([n.total, n.area.get('A'), n.area.get('B'), n.lot.get('L')], [32, 16, 16, 32]);
  assert.deepEqual([looseAt(l()), looseAt(l({ fora: { B: 30 } }))], [[['A', 30]], [['B', 30]]]);
  assert.deepEqual(groupsAt('c', 'B', animals, lots).map((g) => [g.lot?.id, g.loose, g.animals.map((x) => x.id)]), [['L', 15, ['2']]]);
  assert.deepEqual(groupsAt('c', null, [{ ...a('3', null), lote: null }], lots).map((g) => g.animals.length), [1]);
  const box = (x: number): any => ({ type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] }), w = walkers(box(0), box(10), 15), start = w.at(0), end = w.at(w.time - 1000);
  assert.equal(start.length, 15);
  assert.ok(start.every(([x, y]) => x >= 0 && x <= 1 && y >= 0 && y <= 1) && end.every(([x, y]) => x >= 10 && x <= 11 && y >= 0 && y <= 1));
  assert.equal(walkers(box(0), box(10), 5000).at(0).length, 60);
  const thin: any = { type: 'Polygon', coordinates: [[[0, 0], [1, 1], [1, 1.000001], [0, 0]]] };
  assert.ok(spotIn(thin).every(Number.isFinite));
});

test('locais: todo tipo tem o desenho em linha', () => {
  assert.deepEqual(PLACE_TYPES.filter((t) => !PLACE_LINES[t.id]).map((t) => t.id), []);
});

const quad = (x: number, y = 0): any => ({ type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] });
const small = (): Data => ({ version: 1, farmId: 'principal', seasonId: 's2', farms: [{ id: 'principal', name: 'Fazenda A' }, { id: 'g', name: 'Fazenda B' }], seasons: [{ id: 's1', name: 'Safra 1' }, { id: 's2', name: 'Safra 2' }], crops: [{ id: 'cafe', name: 'Café', color: '#111111', unit: 'sc/ha' }, { id: 'milho', name: 'Milho', color: '#222222', unit: 'sc/ha' }], places: [], fields: [{ id: 'a', farmId: 'principal', number: 'CA20', name: '', soil: '', geometry: quad(0) }, { id: 'b', farmId: 'principal', number: '8', name: '', soil: '', geometry: quad(2) }], plantings: { 'a|s1': { cropId: 'cafe', harvest: '2026-05-01' }, 'b|s2': { cropId: 'cafe' } } });

test('desfazer: diz o que voltou, e o refazer devolve', () => {
  const a = small(), b = patched(a, 'b', { cropId: 'milho' }), s = stepOf(a, b)!, back = undoStep(b, s)!;
  assert.equal(s.name, 'Cultura do talhão 8');
  assert.equal(back.plantings['b|s2'].cropId, 'cafe');
  assert.equal(backTo(back, s), 'Voltou para Café.');
  assert.equal(undoStep(back, flip(s))!.plantings['b|s2'].cropId, 'milho');
  assert.equal(stepOf(a, { ...a, farmId: 'g' }), null);
  assert.ok(isStep(JSON.parse(JSON.stringify(s))) && !isStep({ name: 'x' }));
});
test('desfazer: o que outra pessoa mudou depois não é apagado', () => {
  const a = small(), b = patched(a, 'b', { cropId: 'milho' }), s = JSON.parse(JSON.stringify(stepOf(a, b)!)), other = patched(b, 'b', { variety: 'Outra' });
  assert.equal(undoStep(other, s), null);
  const elsewhere = patched(b, 'a', { notes: 'de outro aparelho' }), back = undoStep(elsewhere, s)!;
  assert.equal(back.plantings['b|s2'].cropId, 'cafe');
  assert.ok(Object.values(back.plantings).some((p) => p.notes === 'de outro aparelho'));
});
test('desfazer: digitação seguida é uma ação só, e a ordem das safras volta', () => {
  const a = small(), name = (d: Data, n: string): Data => ({ ...d, fields: d.fields.map((f) => (f.id === 'b' ? { ...f, name: n } : f)) }), b = name(a, 'B'), c = name(b, 'Baixada'), s = joinSteps(stepOf(a, b)!, stepOf(b, c)!);
  assert.equal(undoStep(c, s)!.fields.find((f) => f.id === 'b')!.name, '');
  const less = withoutSeason(a, 's1'), gone = stepOf(a, less)!;
  assert.deepEqual(undoStep(less, gone)!.seasons.map((x) => x.id), ['s1', 's2']);
});
test('trajeto: a largura é da linha inteira, e continua com ela ao ligar ou cortar', () => {
  const X = -47, line = (...p: number[][]) => p.map(([x, y]) => [X + x / 1e4, -20 + y / 1e4]), l1 = line([0, 0], [10, 0], [20, 0]), l2 = line([0, 5], [20, 5]);
  let f: any = { id: 'f', name: 'F', route: [l1, l2] };
  assert.deepEqual([widthOf(f, l1), widthOf(f, l2)], [4, 4]);
  f = withWidth(f, l1, 6);
  assert.deepEqual([widthOf(f, l1), widthOf(f, l2)], [6, 4]);
  f = withRoute(f, addPath(f.route, line([10, 0], [10, 3])));
  assert.deepEqual(f.route.map((l: any) => widthOf(f, l)), [6, 4, 4]);
  f = withRoute(f, removeSegment(f.route, 0, 0));
  assert.equal(widthOf(f, f.route[0]), 6);
  f = sameWidth(f, 5);
  assert.deepEqual(f.route.map((l: any) => widthOf(f, l)), [5, 5, 5]);
  assert.deepEqual(['3,5', '4', '0', '', 'x', '99'].map(readWidth), [3.5, 4, null, null, null, null]);
});
test('talhão arquivado guarda tudo, e volta com o desenho novo quando é o mesmo', () => {
  let d = setArchived(small(), 'a', true);
  assert.ok(!alive(d.fields[0]) && d.plantings['a|s1'].harvest === '2026-05-01' && plantedIn(d, 'a') === 1 && plantedIn(d, 'b') === 0);
  assert.equal(stepOf(small(), d)!.name, 'Talhão CA20, arquivar');
  d = startHere({ ...d, fields: [...d.fields, { id: 'n', farmId: 'principal', number: 'ca 20', name: 'Alto', soil: '', geometry: quad(5) }] }, ['n'], 's2');
  d = patched(d, 'n', { cropId: 'milho' });
  assert.equal(oldOne(d, d.fields.find((f) => f.id === 'n')!)!.id, 'a');
  d = continueWith(d, 'a', 'n');
  const f = d.fields.find((x) => x.id === 'a')!;
  assert.ok(alive(f) && f.geometry.coordinates[0][0][0] === 5 && f.number === 'CA20' && f.name === 'Alto' && !d.fields.some((x) => x.id === 'n'));
  assert.ok(d.plantings['a|s1'].harvest === '2026-05-01' && d.plantings['a|s2'].cropId === 'milho' && isHere(d, 'a', 's2') && isHere(d, 'a', 's1') && !Object.keys(d.plantings).some((k) => k.startsWith('n|')));
  assert.deepEqual([sameNumber('Talhão 05', '5'), sameNumber('CA20', 'CA2'), sameNumber('', '')], [true, false, false]);
  assert.equal(mainFarm(d), 'principal');
});

test('situação: cinco palavras, e parado não é terminado', () => {
  const s = (x: any = {}): any => ({ status: 'programado', feito: 0, bracal: null, ...x }), of = (x?: any, o?: any) => situationOf(x && s(x), o);
  assert.deepEqual([of(), of({}), of({ status: 'andando' }), of({ status: 'parado', feito: 100 }), of({ status: 'parado', terminou_em: 'x' }), of({ status: 'feito' }), of({ status: 'parado' }, { aberta: false })], ['esperando', 'esperando', 'andando', 'parado', 'conferir', 'feito', 'feito']);
  // braçal: parou no meio volta como programado, mas já tinha começado
  assert.deepEqual([of({ bracal: true, comecou_em: 'x' }), of({ bracal: true, status: 'parado', feito: 100 })], ['parado', 'conferir']);
  assert.deepEqual(Object.values(SITUATION).map((x) => x.name), ['Esperando iniciar', 'Em andamento', 'Parado', 'Aguardando conferência', 'Finalizado']);
});
test('terminou? só pergunta no outro dia, e só de quem não respondeu', () => {
  const s = (x: any = {}): any => ({ status: 'parado', feito: 40, bracal: null, inicio_em: '2026-12-28T11:00:00Z', mudou_em: '2026-12-28T20:00:00Z', ...x }), ask = (x: any, day = '2026-12-29') => unanswered(s(x), 'eu', day);
  assert.deepEqual([ask({}), ask({}, '2026-12-28'), ask({ terminou_em: 'x' }), ask({ paradas: [{ em: '2026-12-28T20:00:30Z', motivo: null, por: '' }] }), ask({ paradas: [{ em: '2026-12-27T20:00:30Z', motivo: null, por: '' }] }), ask({ status: 'programado', inicio_em: null })], [true, false, false, false, true, false]);
  assert.deepEqual([ask({ bracal: true, status: 'andando', fazendo: [{ id: 'eu', nome: 'Eu', em: '2026-12-28T12:00:00Z' }] }), ask({ bracal: true, status: 'andando', fazendo: [{ id: 'outro', nome: 'Oto', em: '2026-12-28T12:00:00Z' }] })], [true, false]);
});
test('relatório: o que mais atrasa, e por quê', () => {
  const o = (tipo: string, ...m: (string | null)[]): any => ({ tipo, mudancas: m.map((motivo) => ({ motivo })) });
  assert.deepEqual(delays([o('Roçada', 'Chuva'), o('Gradagem', 'Chuva', 'Quebrou', 'Chuva'), o('Plantio'), o('Roçada', null)]), [{ name: 'Gradagem', n: 3, why: 'Chuva 2, Quebrou 1' }, { name: 'Roçada', n: 2, why: 'Chuva 1, sem motivo 1' }]);
});
test('TV: mostra a situação que veio do servidor, e atrasado fica ao lado', () => {
  const t = (x: any): any => ({ id: 'i', campo: 'local', local: 'sede', dia: '2026-12-28', nome: 'Roçada', prioridade: null, feita: false, bracal: true, area: null, andando: null, conferir: null, ...x }), l = weekList({ ordens: [t({ situacao: 'parado' }), t({ feita: true }), t({ situacao: 'conferir' }), t({ dia: '2026-12-30' })] } as any, { fields: [], farmId: 'f' } as any, '2026-12-29');
  assert.deepEqual(l.map((r) => [r.state, r.late]), [['parado', true], ['feito', false], ['conferir', false], ['esperando', false]]);
});

test('lista: rotina volta sozinha nos dias dela, e o que faltou não acumula', () => {
  const r = (x: any = {}): any => ({ id: 'r', nome: 'Ovos', dias: [1, 2, 3, 4, 5], desde: '2026-12-01', ate: null, ativa: true, ...x });
  assert.deepEqual([falls(r(), '2026-12-28'), falls(r(), '2026-12-27'), falls(r(), '2026-11-30'), falls(r({ ativa: false, ate: '2026-12-29' }), '2026-12-28'), falls(r({ ativa: false, ate: '2026-12-29' }), '2026-12-29')], [true, false, false, true, false]);
  assert.deepEqual([[0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6], [5, 1, 2, 3, 4], [3, 1]].map((dias) => everyDay({ dias })), ['todo dia', 'de segunda a sábado', 'de segunda a sexta', 'seg, qua']);
});
test('reunião de sexta: pedido, feito, o que ficou e o que apareceu', () => {
  const o = (id: string, x: any = {}): any => ({ id, aberta: true, por_dia: true, tipo: 'Roçada', data: '2026-12-28', data_final: null, terminou_em: null, funcionario_nome: 'Ana', equipe: null, ...x });
  const l = [o('feita', { aberta: false, data_final: '2026-12-30' }), o('terminou'), o('falta', { data: '2026-12-10' }), o('dele', { aberta_por_operador: true, data: '2026-12-29' }), o('velha', { aberta: false, data: '2026-12-10', data_final: '2026-12-12' }), o('futura', { data: '2027-01-10' })];
  const m = meetingOf(l, (x) => (x.id === 'terminou' ? ({ terminou_em: '2026-12-29T15:00:00Z' } as any) : undefined), { list: [{ id: 'r', nome: 'Ovos', dias: [0, 1, 2, 3, 4, 5, 6], desde: '2026-12-01', ate: null, ativa: true } as any], marks: [{ rotina: 'r', dia: '2026-12-28', feita: true } as any] }, '2026-12-28', '2026-12-30');
  assert.deepEqual([m.asked, m.done, m.left, m.own].map((x) => x.map((y) => y.id)), [['feita', 'terminou', 'falta'], ['feita', 'terminou'], ['falta'], ['dele']]);
  assert.deepEqual(m.routines, [{ nome: 'Ovos', n: 1, of: 3, missed: ['2026-12-29'] }]);
});

test('ocorrência: a noite não entra na conta, e quem não parou não perde hora', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString(), o = (a: string, b: string | null, x: any = {}): any => ({ inicio_em: a, fim_em: b, parado: true, motivo: 'pneu', maquina_nome: 'Trator azul', gravidade: 'simples', conferida_em: null, ...x });
  assert.deepEqual([lost(o(at(28, 8), at(28, 10, 20))), lost(o(at(28, 19), at(28, 20))), lost(o(at(28, 16), at(29, 8))), lost(o(at(28, 16), at(30, 8))), lost(o(at(28, 8), at(28, 9), { parado: false })), lost(o(at(28, 8), null), new Date(2026, 11, 28, 9, 30).getTime())], [140, 60, 240, 960, 0, 90]);
  assert.deepEqual([clock(20), clock(140), clock(60)], ['20 min', '2h20', '1h00']);
  assert.deepEqual(lostBy([o(at(28, 8), at(28, 9)), o(at(28, 8), at(28, 11), { motivo: 'chuva', maquina_nome: '' }), o(at(28, 10), at(28, 11))], 'motivo'), [{ name: 'Chuva', min: 180, n: 1 }, { name: 'Pneu furado', min: 120, n: 2 }]);
  assert.deepEqual([toCheck(o(at(28, 8), at(28, 9), { gravidade: 'seria' })), toCheck(o(at(28, 8), at(28, 9))), toCheck(o(at(28, 8), null, { gravidade: 'seria' }))], [true, false, false]);
});

test('velocidade: igual à do trator, e a parada não derruba a média', () => {
  let w = newPace(), t = 1e12, x = -47;
  const at = (n: number, kmh: number) => { for (let i = 0; i < n; i++) { t += 1000; x += kmh / 3.6 / (111320 * Math.cos((21 * Math.PI) / 180)); w = walk(w, t, [x, -21]); } };
  at(60, 5.2);
  assert.ok(Math.abs(speed(w, t) - 5.2) < 0.2, String(speed(w, t)));
  const before = average(w);
  at(600, 0);
  assert.deepEqual([speed(w, t), average(w), Math.abs(before - 5.2) < 0.1], [0, before, true]);
  at(60, 7);
  assert.ok(Math.abs(average(w) - 6.1) < 0.2 && speed(w, t + 60000) === 0);
});
test('relatório: a soma dos trechos é a distância da folha 1, e parar não é falha', () => {
  let s: Span[] = [];
  const day = Date.UTC(2026, 11, 28, 12) / 1000, run = (from: number, n: number, k: number) => { for (let i = 0; i < n; i++) s = mark(s, (day + from + i) * 1000, 4, k); };
  run(0, 600, 0); run(1500, 300, 0); run(1801, 299, 1); s = markStop(s); run(4000, 100, 2);
  assert.deepEqual(s.map((x) => [x[0] - day, x[1] - day, x[4], x[5] ?? 0]), [[0, 599, 0, 0], [1500, 1799, 0, 0], [1801, 2099, 1, 1], [4000, 4099, 2, 0]]);
  const area: any = { type: 'Polygon', coordinates: [[[-47, -21], [-46.996, -21], [-46.996, -21.004], [-47, -21.004], [-47, -21]]] };
  const strokes: any = [[[10, 10], [10, 300], [30, 300], [30, 10]], [[50, 10], [50, 300]], [[70, 10], [70, 200]], [[90, 10], [90, 60]]], pintura = writeLines({ strokes, old: '' });
  const d: any = { sheets: [{ por: 'a', pintura }], times: [{ folha: 'a', trechos: s.map((x) => [x[0], x[1], x[2], 4, x[4], ...(x[5] ? [1] : [])]), minutos: 20 }], fixed: [], troubles: [] }, r = build(d, area, 50, () => '');
  assert.equal(r.trips.length, 3);
  assert.ok(Math.abs(r.trips.reduce((n, t) => n + t.m, 0) + r.plainM - r.m) < 1e-6 && Math.abs(r.m - (290 + 20 + 290 + 290 + 190 + 50)) < 0.5 && r.plainM === 50, String(r.m));
  assert.deepEqual(r.holes.map((h) => [h.a - day, h.b - day, h.kind]), [[599, 1500, 'falha'], [2099, 4000, 'parada']]);
  assert.equal(Math.round(r.acc), 4);
  // apagar o segundo risco: as horas dos outros continuam no lugar
  const fix = without({ id: 'x', largura: 10, contorno: area }, d, ['a|1']);
  assert.deepEqual([fix.p_folhas.length, fix.p_folhas[0].fora], [1, [1]]);
  const after = build({ ...d, sheets: [{ por: 'a', pintura: fix.p_folhas[0].pintura }], fixed: [{ por: 'a', fora: [1], em: '', quem: '' }] }, area, 40, () => '');
  assert.ok(Math.abs(after.m - (r.m - 290)) < 0.5 && after.plainM === 50);
  const twice = without({ id: 'x', largura: 10, contorno: area }, { sheets: [{ por: 'a', pintura: fix.p_folhas[0].pintura }], fixed: [{ por: 'a', fora: [1], em: '', quem: '' }] }, ['a|1']);
  assert.deepEqual(twice.p_folhas[0].fora, [1, 2]);
  assert.ok(Math.abs(cut([[0, 0], [0, 100]], [1, 3])[0].at(-1)![1] - 25) < 1e-9);
});

test('perdas: a soma do ano é a dos lançamentos, sem preço aparece, e o antigo fica fora', () => {
  const x = (o: any): any => ({ id: '1', fonte: 'leite', lugar: 'Tanque', data: '2026-12-01', motivo: 'Azedou', observacao: '', por_nome: '', qtd: 500, unidade: 'L', valor: null, antiga: false, ...o }), l = [x({}), x({ motivo: 'Laticínio recusou', qtd: 800, valor: 1840 }), x({ fonte: 'beneficiamento', lugar: 'Silo', qtd: 1100, unidade: 'kg', valor: 2310 }), x({ antiga: true, qtd: 9999, valor: 5 })];
  const v = lossColumns.find((c) => c.key === 'valor')!, m = lossColumns.find((c) => c.key === 'motivo')!;
  assert.equal(l.reduce((n, y) => n + Number(v.v(y) ?? 0), 0), 4150); assert.equal(v.text!(l[0]), 'sem preço'); assert.equal(v.text!(l[3]), ''); assert.match(String(m.v(l[3])), /fora da soma/); assert.match(v.sum!(4150), /4\.150,00/);
});

test('Excel: data e valor em qualquer jeito de escrever', () => {
  assert.deepEqual(['09/10/2026', '9/10/26', '9/10', '2026-10-09', '46304', '09/10/2026 08:00', '31/02/2026', 'abc', '1980'].map((v) => parseDate(v, 2026)), ['2026-10-09', '2026-10-09', '2026-10-09', '2026-10-09', '2026-10-09', '2026-10-09', '', '', '']);
  assert.deepEqual(['R$ 1.234,56', '312,40', '312.4', '1.500', '-50,00', '(80,00)', '1,234.50', 'x', ''].map(parseMoney).map(String), ['1234.56', '312.4', '312.4', '1500', '50', '80', '1234.5', 'NaN', 'NaN']);
});
test('Excel: colar 30 linhas, com e sem título, em qualquer ordem', () => {
  const line = (i: number) => [`${String(i % 28 + 1).padStart(2, '0')}/10/2026`, `Energia da bomba ${i}`, 'CPFL', `${5500 + i}`, `R$ ${(100 + i).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`];
  const l = Array.from({ length: 30 }, (_, i) => line(i)), a = readSheet(l.map((r) => r.join('\t')).join('\r\n'));
  assert.deepEqual(a.cols, ['data', 'descricao', 'quem', 'nota', 'valor']);
  const d = draftsOf(a.rows, a.cols, []);
  assert.deepEqual([d.length, d.filter((x) => x.bad).length, d.reduce((n, x) => n + x.valor, 0), d[3].data], [30, 0, 3435, '2026-10-04']);
  const b = readSheet(['Fornecedor;Valor;Histórico;Data', 'Oficina Central;680,00;Conserto do pulverizador;14/11/2026', 'Transp;250;Frete do adubo;15/02/2027', ';930,00;Total;'].join('\n'));
  assert.deepEqual(b.cols, ['quem', 'valor', 'descricao', 'data']);
  const e = draftsOf(b.rows, b.cols, [{ id: '1', campo: 't', fazenda: null, data: '2026-11-14', descricao: 'conserto do Pulverizador', quem: '', nota: '', valor: 680 }]);
  assert.deepEqual(e.map((x) => [x.descricao, x.valor, x.again, x.warn]), [['Conserto do pulverizador', 680, true, false], ['Frete do adubo', 250, false, false]]);
  assert.deepEqual(['Óleo diesel S10', 'Compra de adubo', 'Frete do diesel', 'Energia', 'Arrendamento'].map(twice), [true, true, false, false, false]);
});

{
  const sizes = [['p', 'lavoura', 500, 2, 100], ['m', 'lavoura', 1000, 3, 200], ['g', 'pecuaria', 150, 2, 60]].map(([codigo, setor, ate, horas_mes, mes], ordem) => ({ codigo, setor, nome: codigo, ordem, ate, maquinas: 5, pessoas: 15, horas_mes, mes })) as any[];
  const card = (x: Partial<Card> = {}) => ({ contrato: true, limite: '2027-06-01', porte: 'p', area: 100, cabecas: 0, maquinas: 0, setor: 'lavoura', segura_ate: null, ...x }) as Card, firm = { cnpj: 'x', proprietario: 'x', telefone: 'x', email: 'x', cidade: 'x', teste_ate: null };
  test('contrato: preço pelo porte, completo soma a metade do outro', () => { assert.equal(priceOf(sizes, 'p', 'anual'), 1000); assert.equal(priceOf(sizes, 'p', 'semestral'), 600); assert.equal(priceOf(sizes, 'p+g', 'anual'), 1300); assert.equal(hoursOf(sizes, 'p+g', 'anual'), 36); });
  test('contrato: parcelas somam o valor até o centavo', () => { for (const [v, n] of [[100, 3], [1001, 2], [0.05, 4], [1234.01, 12]]) assert.equal(Math.round(split(v, n).reduce((a, b) => a + b, 0) * 100), Math.round(v * 100)); });
  test('contrato: fim do mês não pula', () => { assert.equal(plusMonths('2027-08-31', 6), '2028-02-29'); assert.equal(plusMonths('2027-01-10', 12), '2028-01-10'); });
  test('valor digitado de vários jeitos', () => { assert.deepEqual(['1.000,00', '1000', '1.000', 'R$ 2.500,50', '149,90', '149.90'].map(emReais), [1000, 1000, 1000, 2500.5, 149.9, 149.9]); assert.ok(Number.isNaN(emReais('abc'))); });
  test('porte: folga de 10%', () => { assert.equal(fitSize(sizes, 'lavoura', 530)?.codigo, 'p'); assert.equal(fitSize(sizes, 'lavoura', 560)?.codigo, 'm'); });
  test('central: próximo passo', () => { const n = (c: Partial<Card>, f = {}, idle = 0) => nextStep(card(c), { ...firm, ...f }, undefined, idle, '2027-05-20').text; assert.equal(n({ limite: '2027-05-10' }), 'Ligar hoje'); assert.equal(n({}), 'Mandar renovação'); assert.equal(n({ limite: '2028-01-01' }, {}, 16), 'Perguntar se parou'); assert.equal(n({ contrato: false, limite: null }), 'Fazer o contrato'); assert.equal(n({ limite: '2028-01-01' }), ''); assert.deepEqual(missing({ ...firm, cnpj: '', teste_ate: '2027-01-01' }), []); });
  const u = (x: object) => ({ id: 'a', papel: 'TECNICO', funcao: 'OPERADOR', plugins: ['pecuaria'], ...x }) as any;
  test('setor: o que cada um vê', () => { assert.deepEqual(sectorsOf(u({ setor: 'completo', meuSetor: 'completo' })), ['lavoura', 'pecuaria']); assert.deepEqual(sectorsOf(u({ meuSetor: 'lavoura' })), ['lavoura']); assert.deepEqual(sectorsOf(u({ meuSetor: 'pecuaria' })), ['pecuaria']); assert.deepEqual(sectorsOf(u({ setor: 'pecuaria' })), ['pecuaria']); assert.deepEqual(sectorsOf(u({ plugins: [], meuSetor: 'pecuaria' })), ['lavoura']); assert.deepEqual(sectorsOf(u({}), true), ['lavoura']); });
  const cow = (id: string, x = {}) => ({ id, lote: 'l1', carencia_ate: null, carne_ate: null, saude: 'saudavel', area: null, ...x }) as any, at = '2027-03-10T15:00:00Z', k = (name: string, args: object) => ({ id: 'x', name, args, em: at, text: '' }) as any;
  test('sem sinal: o remédio de agora já segura o leite', () => { const r = withKept([cow('1'), cow('2')], [{ id: 'l1', carencia_ate: null, carne_ate: null } as any], [k('pecuaria_evento', { p: { tipo: 'medicacao', animal: '1', carencia: 3 } })]); assert.equal(r.animals[0].carencia_ate, '2027-03-13'); assert.equal(r.animals[1].carencia_ate, null); const l = withKept([cow('1')], [{ id: 'l1', carencia_ate: null, carne_ate: null } as any], [k('pecuaria_evento', { p: { tipo: 'medicacao', lote: 'l1', carencia: 2 } })]); assert.equal(l.lots[0].carencia_ate, '2027-03-12'); assert.equal(l.animals[0].carencia_ate, '2027-03-12'); });
  test('sem sinal: o tanque soma o que falta enviar', () => { const q = [k('pecuaria_ordenha', { p_tonel: 't', p_litros: 100 }), k('tonel_mover', { p_tonel: 't', p_tipo: 'saida', p_quilos: 50 }), k('tonel_descartar', { p_tonel: 't', p_quilos: 3 }), k('tonel_mover', { p_tonel: 'z', p_tipo: 'entrada', p_quilos: 9 })]; assert.equal(Math.round(keptIn('t', q)), 50); });
  test('lugar só com o nome vai e volta, e não aparece no mapa', () => { const d = { version: 1, farms: [{ id: 'f', name: 'F' }], seasons: [{ id: 's', name: 'S' }], crops: [], fields: [], places: [], plantings: {}, farmId: 'f', seasonId: 's' } as any, n = putItems(d, new Map([['spots:q', { id: 'q', farmId: 'f', type: 'piquete', name: 'P' }]])); assert.equal(n.spots?.length, 1); assert.equal(n.places.length, 0); assert.ok(toSend(n, {}, true).some((x) => x.key === 'spots:q')); assert.ok(!toSend(n, {}, false).some((x) => x.key === 'spots:q')); });
}

{
  const h: Hours = { fazenda: 'f', dias: [1, 2, 3, 4, 5], inicio: '07:00:00', almoco: '11:00:00', volta: '12:30:00', saida: '17:00:00', tolerancia: 20, mudancas: true }, d = (t: string, day = '2027-03-10') => new Date(`${day}T${t}:00-03:00`);
  const s = (x = {}) => ({ id: 'a', campo: 'c', dia: '2027-03-10', status: 'programado', feito: 0, mudou_em: '2027-03-09T12:00:00Z', inicio_em: null, ...x }) as any;
  test('horário: 6h20 é fora, avisa e não impede; almoço e sábado também', () => { assert.ok(outside(h, d('06:20'))); assert.ok(!outside(h, d('07:00'))); assert.ok(outside(h, d('11:30'))); assert.ok(outside(h, d('17:00'))); assert.ok(outside(h, d('09:00', '2027-03-13'))); assert.ok(!outside(undefined, d('03:00'))); });
  test('horário: pergunta só depois da tolerância, em dia de trabalho, e se ninguém iniciou', () => { assert.ok(!notStarted(h, [s()], d('07:19'))); assert.ok(notStarted(h, [s()], d('07:20'))); assert.ok(!notStarted(h, [s({ status: 'andando' })], d('07:40'))); assert.ok(!notStarted(h, [s({ dia: '2027-03-11' })], d('07:40'))); assert.ok(!notStarted(undefined, [s()], d('07:40'))); assert.ok(!notStarted(h, [s()], d('18:00'))); });
  test('horário: na saída pergunta, não fecha', () => { assert.ok(pastEnd(h, d('17:01'))); assert.ok(!pastEnd(h, d('16:59'))); assert.ok(!pastEnd(undefined, d('23:00'))); });
  test('lembretes: próximos dias de trabalho, nunca no passado nem na folga', () => { const l = reminders(() => h, [s(), s({ id: 'b', dia: '2027-03-12' }), s({ id: 'c', dia: '2027-03-13' })], s({ dia: '2027-03-09', status: 'parado' }), d('06:00')); assert.deepEqual(l.map((x) => x.id), ['ontem:2027-03-10', 'inicio:2027-03-10', 'inicio:2027-03-12']); assert.equal(new Date(l[1].em).toISOString(), d('07:20').toISOString()); assert.equal(reminders(() => undefined, [s()], undefined, d('06:00')).length, 0); assert.equal(reminders(() => h, [s()], undefined, d('06:00'), ['2027-03-10']).length, 0); });
  test('planejado e feito: o que a chefia mudou não é atraso', () => { const o = (id: string, x = {}) => ({ id, data: '2027-03-10', aberta: true, ...x }) as any, w = weekOf([o('1', { aberta: false }), o('2'), o('3'), o('4'), o('5', { data: '2027-03-20' })], () => undefined, [{ ordem: '2', situacao: 'assumida' } as any], [{ motivo: 'quebrou', ordem: '3', inicio_em: '' }], '2027-03-08'); assert.deepEqual(w, { planned: 4, done: 1, moved: 1, broke: 1, left: 1 }); });
}

{
  // talhões inventados
  const box: P[][] = [[[0, 0], [144, 0], [144, 200], [0, 200], [0, 0]]], bent: P[][] = [[[0, 0], [120, 0], [120, 150], [250, 160], [240, 320], [90, 300], [0, 140], [0, 0]]], rows = generate(box, straightAt(box, 0), 3.6, false);
  test('linhas: gera dentro da divisa, numeradas de oeste para leste', () => { assert.equal(rows.length, 40); assert.deepEqual(rows.map((r) => r.n), rows.map((_, i) => i + 1)); assert.ok(rows[0].parts[0][0][0] < rows[39].parts[0][0][0]); assert.ok(rows.every((r) => Math.abs(lengthOf(r.parts[0]) - 200) < 0.1)); });
  test('linhas: talhão com reentrância parte a linha, e nenhuma sai da divisa', () => { const l = generate(bent, straightAt(bent, 4), 3.6, false); assert.ok(l.some((r) => r.parts.length > 1)); for (const r of l) for (const p of r.parts) assert.ok(Math.abs(lengthOf(clip(p, bent).flat()) - lengthOf(p)) < 0.2); });
  test('linhas: em curva mantêm a distância e não se cruzam', () => { const l = generate(bent, [[20, 10], [25, 60], [45, 120], [80, 170], [110, 250]], 3.6, true); assert.equal(crossings(l.map((r) => ({ ...r, edited: true }))).size, 0); assert.ok(l.length > 40); });
  test('linhas: param no carreador, com a largura dele e a folga', () => { const p = cutRoads([[[10, 0], [10, 200]]], [{ line: [[-50, 100], [200, 100]], reach: 4 / 2 + 0.8 }]); assert.equal(p.length, 2); assert.ok(Math.abs(p[0][1][1] - 97.2) < 0.01 && Math.abs(p[1][0][1] - 102.8) < 0.01); assert.equal(plants([[[0, 0], [0, 7]]], 0.7), 11); });
  test('linhas: puxar várias juntas, curvar só o final, e avisar quando cruza', () => { const g = grab(rows, new Set([10, 11, 12]), [rows[9].parts[0][0][0], 0], 'final')!, out = pull(g, [6, 0], 'final'); assert.ok([10, 11, 12].every((n) => Math.abs(out[n - 1].parts[0][0][0] - rows[n - 1].parts[0][0][0] - 6) < 0.01 && Math.abs(out[n - 1].parts[0].at(-1)![0] - rows[n - 1].parts[0].at(-1)![0]) < 0.01)); assert.equal(crossings(out).get(12), 13); assert.equal(crossings(out).has(9), false); const l: P[] = [[0, 0], [0, 50], [0, 100]]; assert.ok(l.every((p) => handles(l).some((q) => q[0] === p[0] && q[1] === p[1]))); });
  test('linhas: guardar e abrir não muda, e cabe pouco', () => { const s = keepRows({ id: 't', o: [-47, -22], dist: 3.6, pes: 0.7, angulo: 0 }, [[0, 0], [0, 9]], rows, rows), b = openRows(s); assert.ok(b.every((r, i) => r.parts.every((p, k) => p.every((q, j) => Math.hypot(q[0] - rows[i].parts[k][j][0], q[1] - rows[i].parts[k][j][1]) < 0.011)))); assert.ok(JSON.stringify(s).length < 3000); assert.deepEqual(unpackRows(packRows([[[-1.25, 3], [1000, -7.5]]])), [[[-1.25, 3], [1000, -7.5]]]); assert.equal(angleOf([[0, 0], [10, 10]]), 45); });
  const kit = makeStreets(rows, 3.6), mid = (k: number, x = 0, y0 = 3, y1 = 197): P[] => { const c = rows[k - 1].parts[0][0][0] + 1.8 + x; return Array.from({ length: 60 }, (_, i): P => [c, y0 + ((y1 - y0) * i) / 59]); }, go = (s: P[][], fix = {}) => onStreets(kit, 3.6, [{ id: 'a', strokes: s }], 3, fix);
  test('rua certa: GPS a 1,2 m do meio, e a pulada fica de fora', () => { const l = go([1, 2, 3, 4, 6, 7, 8].map((k) => mid(k, 1.2))); assert.deepEqual(l.streets.filter((s) => s.done > 0.9).map((s) => s.k), [1, 2, 3, 4, 6, 7, 8]); assert.equal(l.streets[4].done, 0); });
  test('rua certa: todas as ruas dão 100%', () => { const l = go(kit.streets.map((s) => mid(s.k, s.k % 2 ? 0.4 : -0.4))); assert.equal(l.percent, 100); assert.equal(streetsDone(l), 39); });
  test('rua certa: atravessar e manobrar não trava', () => { const l = go([[[5, 50], [140, 52]], [[4, 2], [9, 3]]]); assert.equal(streetsDone(l), 0); assert.ok(l.percent > 0 && l.percent < 3); assert.ok(l.streets[20].done > 0.005 && l.streets[20].done < 0.05); });
  test('rua certa: GPS puxando até 9 m para o lado, a rua sai inteira e sem falha', () => { const x = (k: number) => rows[k - 1].parts[0][0][0] + 1.8, drift: P[] = Array.from({ length: 50 }, (_, i): P => [x(12) + Math.max(0, (30 - i) * 0.3), 3 + i * 4]), l = go([drift]); const got = l.streets.filter((s) => s.done > 0.9); assert.equal(got.length, 1); assert.equal(got[0].done, 1); assert.equal(l.streets.filter((s) => s.done > 0.05).length, 1); });
  test('rua certa: a pintura nunca encosta na linha de café', () => { const l = go([mid(4, 1), mid(7, -1.2), [[5, 60], [140, 90]]]), xs = rows.map((r) => r.parts[0][0][0]); assert.ok(l.sure.length + l.unsure.length > 20); for (const ring of [...l.sure, ...l.unsure]) for (const p of ring) assert.ok(xs.every((x) => Math.abs(x - p[0]) > 0.4), String(p)); });
  test('rua certa: o operador disse a rua no meio do serviço, e as de antes não mudam', () => { const s = [mid(3), mid(9, 1.7).reverse()], a = go(s), w = a.went[1]; assert.ok(w.doubt); const l = go(s, { desvios: { [`a@${w.m}`]: 10 - w.k } }); assert.deepEqual(l.streets.filter((q) => q.done > 0.9).map((q) => q.k), [3, 10]); assert.ok(!l.went[1].doubt); });
  test('rua certa: o Escritório corrige, e uma rua inteira de erro volta para o lugar', () => { const l = go([mid(3)], { marcas: { 3: false, 9: true } }); assert.equal(l.streets[2].done, 0); assert.equal(l.streets[8].done, 1); assert.ok(l.streets[8].by); assert.equal(go([mid(3)], { desvios: { a: 1 } }).streets[3].done > 0.9, true); });
  test('talhão sem linhas, ou com menos de 3 m, pinta como sempre', () => {
    const poly = { type: 'Polygon' as const, coordinates: [[[-47, -22], [-46.998, -22], [-46.998, -22.002], [-47, -22.002], [-47, -22]]] }, farm = { id: 'f', name: 'F' }, field = { id: 't', farmId: 'f', number: '1', name: '', soil: '', geometry: poly }, make = (dist: number) => { const w = 206, h = 221, ring: P[][] = [[[0, 0], [w, 0], [w, -h], [0, -h], [0, 0]]], l = generate(ring, straightAt(ring, 0), dist, false); return keepRows({ id: 't', o: [-47, -22], dist, pes: 0.7, angulo: 0 }, [[0, 0], [0, 1]], l, l); };
    const job = { id: 'x', campo: 't', safra: 's', tipo: 'pulverizacao', cultura: null, largura: 3, contorno: poly, status: 'andando', feito: 0 } as any, list = { list: [job], paint: { x: { a: writeLines({ strokes: [[[9, 3], [9, 218]]], old: '' }) } } }, shape = () => JSON.stringify(workOf(list, null, 's', []).map((f) => f.geometry)), clear = shape();
    setBook(rowBook({ fields: [field], farms: [farm], rows: [make(2.5)] })); assert.equal(shape(), clear); setBook(rowBook({ fields: [field], farms: [farm], rows: [make(3.6)] })); assert.notEqual(shape(), clear); setFixes({ x: { marcas: { 3: false } } }); setBook([]); assert.equal(shape(), clear); });
  test('só perene plantada em linha: café sim, cana e pasto não', () => { const c = (name: string, perene?: boolean) => inRows({ id: '', name, color: '', unit: '', perene }); assert.ok(c('Café') && c('Laranja') && c('Lavanda', true)); assert.ok(!c('Cana-de-açúcar') && !c('Pasto') && !c('Soja') && !c('Café', false)); });
  test('falhas: o que está só no celular aparece, e mandar de novo não duplica', () => { const me = { id: 'u', nome: 'João' }, op = (id: string, l: number) => ({ s: 's', campo: 't', op: { t: 'falha' as const, id, l, lng: 0, lat: 0, em: '2027-01-01T10:00:00Z' } }), k = { gaps: [], taken: [], queue: [op('1', 2), op('2', 2), op('3', 5), { s: 's', campo: 't', op: { t: 'tira' as const, id: '3' } }, { s: 's', campo: 't', op: { t: 'linha' as const, ls: [1, 2], feita: true, em: '' } }] }, a = applied(k, me), b = applied({ ...k, ...a }, me); assert.equal(a.gaps.length, 2); assert.deepEqual(b.gaps, a.gaps); assert.ok(a.taken.every((t) => t.feita)); const r = gapReport([...a.gaps, ...Array.from({ length: 36 }, (_, i) => ({ ...a.gaps[0], id: `g${i}`, linha: 10 + (i % 11) }))], 't'); assert.equal(r.open.length, 38); assert.equal(r.buy, 42); assert.equal(r.lines.length, 12); assert.equal(gapJob({ nome: 'Contar falhas', local: null }), 'contar'); assert.equal(gapJob({ nome: 'Plantio', local: null }), null); });
  void finished; void totals;
}

{
  const k = 1 / 111320, at = (x: number, y: number) => [x * k, y * k], ring = (l: number[][]) => ({ type: 'Polygon' as const, coordinates: [[...l, l[0]]] }), long = (l: number[][]) => l.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0) / k;
  test('energia: a linha guardada volta igual', () => { const l = [at(0, 0), at(50, 80), at(200, 90)].map((p) => p.map((v) => +v.toFixed(7))); assert.deepEqual(powerLine(foldLine(l)), l); assert.deepEqual(powerLine(foldLine(l.slice(0, 2))), l.slice(0, 2)); });
  test('energia: a faixa antiga vira a linha do meio, com o mesmo comprimento', () => { const up = [at(0, 0), at(300, 40), at(600, 0), at(950, 120)], down = up.map((p) => [p[0], p[1] + 5 * k]).reverse(), l = powerLine(ring([...up, ...down]))!; assert.ok(l); assert.ok(Math.abs(long(l) - long(up)) < 12, String(long(l))); assert.ok(l.every((p) => p[1] > -1 * k && p[1] < 126 * k)); });
  test('energia: marcada como área, nem a estreita vira linha', () => { const g = ring([at(0, 0), at(200, 0), at(200, 3), at(0, 3)]); assert.ok(wireOf({ type: 'energia', geometry: g })); assert.equal(wireOf({ type: 'energia', geometry: g, forma: 'area' }), null); assert.equal(wireOf({ type: 'mata', geometry: g }), null); });
  test('energia: área de verdade, como subestação, continua área', () => { assert.equal(powerLine(ring([at(0, 0), at(69, 0), at(69, 34), at(0, 34)])), null); assert.ok(isPower({ type: 'energia', geometry: ring([at(0, 0), at(9, 0), at(9, 9)]) })); assert.ok(!isPower({ type: 'mata', geometry: ring([at(0, 0), at(9, 0), at(9, 9)]) })); });
}

{
  const k = 1 / 111320, poly = (l: number[][]) => ({ type: 'Polygon' as const, coordinates: [[...l, l[0]].map(([x, y]) => [x * k, y * (1 / 110574)])] }), px = (f: number, z: number) => f * 2 ** z, mpp = (z: number) => 40075016.686 / (512 * 2 ** z);
  test('número do talhão: cabe dentro, e diminui em nome comprido', () => { const g = poly([[0, 0], [200, 0], [200, 100], [0, 100]]), a = fitLabel(g, '2'), b = fitLabel(g, 'CA20-1'); assert.ok(px(a.fit, 16) * mpp(16) <= 125 && px(b.fit, 16) < px(a.fit, 16)); assert.ok(px(b.fit, 16) * 3.6 * mpp(16) <= 200, String(px(b.fit, 16) * mpp(16))); assert.deepEqual(a.at.map((v) => Math.round(v / k)), [100, 50]); });
  test('número do talhão: em L, vai para onde há espaço', () => { const g = poly([[0, 0], [300, 0], [300, 20], [40, 20], [40, 0.5], [39, 0.5], [39, 20], [120, 21], [120, 200], [0, 200]]), l = fitLabel(g, 'CA20'); assert.ok(l.at[0] / k < 120 && l.at[1] * 110574 > 20, JSON.stringify(l.at.map((v) => v / k))); });
  test('número do talhão: faixa fina ganha letra pequena', () => { const g = poly([[0, 0], [400, 0], [400, 6], [0, 6]]); assert.ok(px(fitLabel(g, '29').fit, 16) * mpp(16) < 7.5); });
}

{
  const d = demoData(), f = d.fields[0], input = plantaInput(d, f, { here: d.fields }), s = plantaSheet(input), big = (g: any) => plantaSheet({ ...input, field: { ...f, geometry: g } });
  test('planta: folha completa, com norte, escala e os dados', () => { for (const w of ['>N<', '>S<', '>L<', '>O<', 'Escala 1:', 'Localização na propriedade', 'Limite do talhão', 'Propriedade', 'Perímetro']) assert.ok(s.svg.includes(w), w); assert.ok(s.scale >= 250); assert.ok(!s.svg.includes('#1d5fa8') && !/M[\d.]+ 0V184|M0 [\d.]+H200/.test(s.svg), 'sem quadriculado'); assert.ok(!/NaN|undefined|Infinity/.test(s.svg)); assert.ok(!/R\$/.test(s.svg)); });
  test('planta: a escala é de verdade', () => { const k = 1 / 111320, c = Math.cos((-20 * Math.PI) / 180), g = { type: 'Polygon', coordinates: [[[-47, -20], [-47 + (300 * k) / c, -20], [-47 + (300 * k) / c, -20 - 200 / 110574], [-47, -20 - 200 / 110574], [-47, -20]]] }, x = big(g), m = x.svg.match(/fill="none" fill-rule|<path d="M([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L[^"]*Z" fill="#efe6d8"/)!; assert.ok(Math.abs(Math.hypot(+m[3] - +m[1], +m[4] - +m[2]) * x.scale / 1000 - 300) < 0.5, m.slice(1).join()); assert.ok(x.svg.includes('300,0 m') && x.svg.includes('200,0 m')); assert.ok(Math.abs(x.perimeter - 1000) < 1); });
  test('planta: sem a marca do sistema enquanto ela não está registrada', () => assert.ok(PAPER_BRAND || !/syncronag/i.test(s.svg)));
  test('planta: nome com sinal não vira código', () => { const x = plantaSheet({ ...input, farm: 'A <b>&"', field: { ...f, number: '<script>', name: '"><img>' }, facts: [['Variedade', '<svg onload=1>']] }).svg; assert.ok(!/<script|<img|<svg onload|<b>/.test(x)); assert.ok(x.includes('&lt;script&gt;')); });
  test('planta: coordenada em graus, minutos e segundos', () => { assert.equal(dms(-50.5043, 'L', 'O'), "50°30'15,5\"O"); assert.equal(dms(-21.99999999, 'N', 'S'), "22°00'00,0\"S"); assert.equal(dms(0.5, 'N', 'S'), "0°30'00,0\"N"); });
}

{
  const a: any = [[-47, -20], [-47.001, -20]], b: any = [[-47, -20.01], [-47.001, -20.01]], f: any = { id: 'f', name: 'F', route: [a, b] };
  test('estrada: só a linha vermelha guarda a largura', () => { const x = withWidth(f, a, 5, true); assert.equal(widthOf(x, a), 5); assert.equal(thinOf(x, a), true); assert.equal(thinOf(x, b), false); const y = withWidth(x, a, 5, false); assert.equal(thinOf(y, a), false); assert.equal(widthOf(y, a), 5); });
  test('estrada: mudar só a largura não muda a aparência', () => { const x = withWidth(withWidth(f, a, 5, true), a, 6); assert.equal(thinOf(x, a), true); assert.equal(widthOf(x, a), 6); });
  test('estrada: todas de uma vez, e uma fora da regra', () => { const x = sameWidth(f, 5, true); assert.ok(thinOf(x, a) && thinOf(x, b)); const y = withWidth(x, b, 5, false); assert.ok(thinOf(y, a) && !thinOf(y, b)); assert.ok(!thinOf(sameWidth(y, 4, false), a)); });
  test('estrada: a escolha segue quando o trajeto muda', () => { const x = withRoute(withWidth(f, a, 5, true), [a]); assert.equal(thinOf(x, a), true); assert.equal(widthOf(x, a), 5); });
}

test('linhas: número só no talhão aberto', () => { const e = (id: string, t: string): any => ({ type: 'Feature', properties: { id, t, five: true }, geometry: { type: 'Point', coordinates: [0, 0] } }), all = [e('a', '5'), e('b', '5'), e('b', '10')]; assert.equal(endsOf(all, []).length, 0); assert.equal(endsOf(all, [null, undefined]).length, 0); assert.deepEqual(endsOf(all, ['b', null]).map((x) => x.properties!.t), ['5', '10']); });

test('ocorrência: de um dia para o outro diz desde quando', () => {
  const t = (d: number, h: number, m = 0, mo = 11) => new Date(2026, mo, d, h, m), o = (a: Date, b: Date | null = null): any => ({ inicio_em: a.toISOString(), fim_em: b?.toISOString() ?? null, parado: true });
  assert.equal(since(o(t(30, 23)), t(31, 0, 30).getTime()), 'desde ontem, 23h'); assert.equal(since(o(t(30, 22, 50)), t(31, 9).getTime()), 'desde ontem, 22h50'); assert.equal(since(o(t(28, 16, 5)), t(31, 9).getTime()), 'desde 28/12, 16h05');
  assert.equal(since(o(t(31, 8)), t(31, 9, 20).getTime()), 'há 1h20'); assert.equal(since(o(t(31, 0, 10)), t(31, 0, 10).getTime()), 'há 1 min'); assert.equal(since(o(t(31, 23)), new Date(2027, 0, 1, 0, 5).getTime()), 'desde ontem, 23h');
  assert.equal(stoppedFor(o(t(30, 22, 50), t(31, 0, 30))), 'parou só à noite'); assert.equal(stoppedFor(o(t(30, 16), t(31, 8))), 'parou por 4h00'); assert.equal(stoppedFor(o(t(30, 22), t(30, 22, 40))), 'parou por 40 min');
});

test('falha: diz a verdade sobre a internet e o servidor', () => {
  const t = 'Não consegui carregar. Verifique a internet.', now = Date.now();
  assert.equal(truth(t, now, true), t);
  noteReply('https://x.supabase.co/rest/v1/estoque_itens?select=id', { status: 500, ok: false });
  assert.match(truth(t, now, true), /defeito é no servidor/); assert.doesNotMatch(truth(t, now, true), /Verifique/);
  assert.equal(truth(t, now, false), t); assert.equal(truth(t, now + 60000, true), t);
  assert.equal(truth('Informe a quantidade.', now, true), 'Informe a quantidade.');
  noteDown(); assert.equal(truth(t, now, true), t);
});
test('talhão em cima de outro: acha a parte repetida e tira', () => {
  const box = (x: number, y: number, w: number, h: number): any => ({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y - h], [x, y - h], [x, y]]] }), f = (g: any): any => ({ id: 'a', number: '1', geometry: g }), a = f(box(-50, -10, 0.003, 0.003));
  assert.equal(under(box(-49.99, -10, 0.003, 0.003), [a]).length, 0);
  assert.equal(under(box(-49.99701, -10, 0.003, 0.003), [a]).length, 0); // encostado na cerca
  const over = box(-49.9985, -10, 0.003, 0.003), u = under(over, [a]); assert.equal(u.length, 1); assert.ok(u[0].m2 > 40000);
  const cut = trimmed(over, [a])!; assert.ok(cut); assert.equal(under(cut, [a]).length, 0);
  assert.equal(trimmed(box(-49.999, -10.001, 0.001, 0.001), [a]), null); // inteiro dentro do outro
  assert.equal(trimmed(box(-50.002, -10.001, 0.007, 0.001), [a]), null); // cortaria em dois
});
test('cultura nova ganha cor que ainda não está no mapa', () => {
  const crops: any[] = []; for (let i = 0; i < 6; i++) { const color = freeColor(crops); assert.ok(!crops.some((c) => c.color === color)); crops.push({ color }); }
});

test('cópia completa: o ZIP abre, volta igual e recusa arquivo estragado', async () => {
  const text = new TextEncoder().encode('talhão '.repeat(3000)), raw = new Uint8Array([0, 255, 7, 80, 75, 5, 6]), z = await zip([{ name: 'Anotações/é.txt', bytes: text }, { name: 'a.pdf', bytes: raw }, { name: 'vazio.json', bytes: new Uint8Array() }]);
  assert.ok(z.length < text.length / 5);
  const box = unzip(z);
  assert.deepEqual([...box.keys()], ['Anotações/é.txt', 'a.pdf', 'vazio.json']);
  assert.deepEqual(await box.get('Anotações/é.txt')!(), text); assert.deepEqual(await box.get('a.pdf')!(), raw); assert.equal((await box.get('vazio.json')!()).length, 0);
  const bad = z.slice(); bad[z.findIndex((_, i) => z[i] === 255 && z[i + 1] === 7 && z[i + 2] === 80)] = 1;
  await assert.rejects(unzip(bad).get('a.pdf')!()); assert.throws(() => unzip(z.slice(0, 40)));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});
test('cópia completa: planilhas com nomes no lugar dos códigos', () => {
  const s = sheetsOf({ maps_items: [{ kind: 'farms', id: 'f', data: { name: 'Sítio' } }, { kind: 'seasons', id: 's', data: { name: '26/27' } }, { kind: 'crops', id: 'c', data: { name: 'Café' } }, { kind: 'fields', id: 't', data: { farmId: 'f', number: 'CA20', name: 'Baixada' } }, { kind: 'plantings', id: 't|s', data: { cropId: 'c', planted: '2026-10-01' } }], ordens: [{ id: 'o', numero: 12, tipo: 'Calagem', campo: 't', safra: 's', data: '2026-10-05', area: '8.5', aberta: false }], ordens_custos: [{ ordem: 'o', horas: 2, mao_obra: '30.50' }] });
  assert.deepEqual(s.map((x) => x.name), ['Talhões', 'Safras por talhão', 'Ordens de serviço']);
  assert.deepEqual(s[1].rows[0].slice(0, 5), ['26/27', 'CA20, Baixada', 'Café', undefined, '2026-10-01']);
  const o = s[2].rows[0]; assert.equal(o[2], 'CA20, Baixada'); assert.equal(o[9], 8.5); assert.equal(o[12], 30.5); assert.equal(o[11], 'Fechada');
});
test('foto guardada fica 6 meses, também no fim do mês', () => {
  const f = (s: string) => { const d = photosEnd(s); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };
  assert.equal(f('2027-01-10T12:00:00Z'), '2027-7-10'); assert.equal(f('2026-08-31T12:00:00Z'), '2027-2-28');
});

test('safras antigas: 8 no dia a dia, as mais velhas à parte, e nenhuma some', () => {
  const S = (...l: string[]) => l.map((name, i) => ({ id: `s${i}`, name })), names = (l: { name: string }[]) => l.map((x) => x.name).join();
  assert.equal(splitSeasons(S('2025/26', '2026/27')).old.length, 0);
  const ten = S('Safra 2026/27', 'Safra 2027/28', '2028/29', '2029/30', '2030/31', '2031/32', '2032/33', '2033/34', '2034/35', '2019/20'), r = splitSeasons(ten);
  assert.equal(names(r.old), 'Safra 2026/27,2019/20'); assert.equal(r.recent.length + r.old.length, 10);
  assert.equal(names(splitSeasons(S('26/27', '27/28', '28/29', '29/30', '30/31', '31/32', '32/33', '33/34', '34/35')).old), '26/27');
  assert.equal(names(splitSeasons(S('Primeira', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i')).old), 'Primeira');
});

test('localização: só vai depois de entrar no talhão, e para quando sai', () => {
  const r = { ...newRun(0), last: { p: [-55, -12] as [number, number], accuracy: 5, time: 1 } };
  assert.deepEqual(whereabouts(r), { p_lng: null, p_lat: null }); assert.deepEqual(whereabouts({ ...r, phase: 'on' }), { p_lng: -55, p_lat: -12 }); assert.deepEqual(whereabouts({ ...r, phase: 'fora' }), { p_lng: null, p_lat: null });
});
test('limites: reloginho, sugestão pelo porte e o que foge dele', () => {
  const S = (codigo: string, setor: 'lavoura' | 'pecuaria', ate: number | null, pessoas: number | null, maquinas: number | null, gb: number) => ({ codigo, setor, nome: codigo, ordem: 1, ate, maquinas, pessoas, horas_mes: 1, gb }), p = S('pequeno', 'lavoura', 500, 15, 5, 2), g = S('g150', 'pecuaria', 150, null, null, 1);
  assert.deepEqual(limitsOf([p, g]), { gb: 3, area: 500, cabecas: 150, pessoas: 15 }); assert.deepEqual(limitsOf([]), { gb: 5 });
  assert.equal(suggest([p], { pessoas: 15 }).limits.gb, 2); const more = suggest([p], { pessoas: 28 }).limits; assert.equal(more.gb, 4); assert.equal(more.pessoas, 28);
  assert.deepEqual(custom(more, limitsOf([p])), { gb: 4, pessoas: 28 });
  const part = (uso: number) => partOf({ item: 'gb', uso, teto: 2e9 });
  assert.deepEqual([level(part(1e9)), level(part(1.6e9)), level(part(2e9))], ['ok', 'perto', 'cheio']); assert.deepEqual([pctText(0), pctText(part(6e5)), pctText(part(1.999e9)), pctText(part(2e9)), pctText(part(2.5e9))], ['0%', '1%', '99%', '100%', '125%']);
  assert.deepEqual([bytes(0), bytes(640000), bytes(12.4e6), bytes(1.7e9)], ['0', '640 KB', '12,4 MB', '1,7 GB']);
});

test('planilha: fórmula nunca é conta, nem ao digitar, nem ao importar, nem ao baixar', () => {
  for (const f of ['=1+1', '+SOMA(A1)', '-1+2', '@A1', ' =1+1', '\t=1+1', '\n=1+1', '=HYPERLINK("http://x";"y")']) assert.match(csvCell(f), /^"'[\s\S]*"$/, f);
  assert.deepEqual([csvCell('Diesel S10'), csvCell('-5,00'), csvCell(12.5), csvCell(null), csvCell('João "Zé"')], ['"Diesel S10"', '"-5,00"', '"12.5"', '""', '"João ""Zé"""']);
  for (const f of ['=1+1', '=A1', '1+1', '=10']) assert.ok(Number.isNaN(parseMoney(f)), f);
  const r = readSheet('09/10/2026\t=SOMA(A:A) energia da bomba\tCPFL\t100,00\n10/10/2026\tEnergia da casa sede\tCPFL\t=50*2\n11/10/2026\tConta de agua do curral\tSaae\t20,00'), d = draftsOf(r.rows, r.cols, []);
  assert.equal(d[0].descricao, '=SOMA(A:A) energia da bomba'); assert.ok(d[1].bad, 'valor em fórmula não entra'); assert.equal(d[2].bad, '');
});

test('listas ao vivo: troca só o que mudou, e nada se perde', () => {
  type R = { id: string; n: number; mudou_em?: string | null }; const by = (a: R, b: R) => b.n - a.n, a: R[] = [{ id: 'a', n: 3 }, { id: 'b', n: 2, mudou_em: '2027-01-01T10:00:00Z' }, { id: 'c', n: 1 }];
  assert.equal(mix(a, [{ id: 'b', n: 2, mudou_em: '2027-01-01T10:00:00Z' }], [], by), a, 'igual não refaz a tela'); assert.equal(mix(a, [], ['zzz'], by), a, 'exclusão de outra fazenda não muda nada');
  assert.deepEqual(mix(a, [{ id: 'd', n: 9 }, { id: 'c', n: 5 }], ['a'], by).map((x) => x.id), ['d', 'c', 'b']); assert.deepEqual(mix(a, [{ id: 'a', n: 3 }], ['a'], by).map((x) => x.id), ['b', 'c']);
  assert.equal(newest(a), '2027-01-01T10:00:00Z'); assert.equal(newest([{ id: 'x' }]), ''); assert.equal(newest([{ id: 'x', mudou_em: '2027-01-01T07:30:00-03:00' }], '2027-01-01T10:00:00Z'), '2027-01-01T07:30:00-03:00'); assert.equal(asked('2027-01-01T10:00:00Z'), '2027-01-01T09:58:00.000Z'); assert.equal(asked(''), '1970-01-01T00:00:00.000Z');
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]); assert.deepEqual(chunks([]), []);
});
test('uma busca por vez: dez pedidos juntos viram duas buscas', async () => {
  let n = 0; const go = oneByOne(async () => { n++; await new Promise((ok) => setTimeout(ok, 5)); }); await Promise.all(Array.from({ length: 10 }, go)); assert.equal(n, 2); await go(); assert.equal(n, 3);
  let k = 0; const bad = oneByOne(async () => { k++; if (k === 1) throw new Error('x'); }); await bad().catch(() => {}); await bad(); assert.equal(k, 2, 'uma falha não trava a próxima');
});

test('duas pessoas na mesma OS: junta o que não bate de frente, e pergunta o resto', () => {
  const o = { id: 'x', campo: 't1', local: null, tipo: 'Adubação de cobertura', data: '2027-01-04', inicio: '07:00:00', fim: '07:00:00', area: 8, aberta: true, funcionario: 'w1', equipe: null, maquina: 'm1', implemento: null, hor_inicial: 100, hor_final: 100, data_final: null, horas: null, observacao: '', prioridade: 2, bracal: null, ordens_produtos: [{ item: 'i1', nome: 'Ureia', unidade: 'kg', quantidade: 50 }], diesel_gasto: null, abastecido: null, tanque: null, diesel_preco: null } as any;
  const n = { place: (c: string) => `Talhão ${c}`, people: [{ id: 'w1', nome: 'Ana' }, { id: 'w2', nome: 'Rui' }] as any, machines: [{ id: 'm1', nome: 'Trator azul' }] as any, items: [{ id: 'i1', nome: 'Ureia', unidade: 'kg' }] as any }, base = formOf(o), me = (p: object) => ({ ...base, v: { ...base.v, ...p } });
  let m = mixForms(base, me({ area: '5' }), formOf({ ...o, observacao: 'ANA ESCREVEU' }), n); assert.equal(m.clash.length, 0); assert.deepEqual(m.joined, [{ name: 'Observação', to: 'ANA ESCREVEU' }]); assert.equal(m.form.v.area, '5'); assert.equal(m.form.v.observacao, 'ANA ESCREVEU');
  m = mixForms(base, me({ area: '5' }), formOf({ ...o, area: 6.5, funcionario: 'w2' }), n); assert.deepEqual(m.clash, [{ key: 'area', name: 'Área', mine: '5 ha', theirs: '6,5 ha' }]); assert.equal(m.form.v.area, '5', 'sem escolher, fica o meu'); assert.equal(m.form.v.funcionario, 'w2'); assert.deepEqual(m.joined, [{ name: 'Quem faz', to: 'Rui' }]); assert.equal(takeTheirs(m.form, formOf({ ...o, area: 6.5 }), ['area']).v.area, '6,5');
  m = mixForms(base, base, formOf({ ...o, ordens_produtos: [{ item: 'i1', nome: 'Ureia', unidade: 'kg', quantidade: 70 }] }), n); assert.deepEqual(m.joined, [{ name: 'Produtos', to: 'Ureia 70 kg' }]); assert.equal(m.form.lines[0].total, '70');
  m = mixForms(base, me({ area: '6' }), formOf({ ...o, area: 6, mudou_em: 'z', enviada_em: 'y' }), n); assert.deepEqual([m.joined, m.clash], [[], []], 'os dois puseram o mesmo, ou só o operador começou: não pergunta');
});

test('hora da fazenda: Mato Grosso e Acre não seguem Brasília', () => {
  const t = Date.UTC(2027, 0, 6, 3, 30), h = { fazenda: 'f1', dias: [1, 2, 3, 4, 5], inicio: '07:00', almoco: null, volta: null, saida: '17:00', tolerancia: 0, mudancas: false } as any;
  setZone(); assert.deepEqual([farmDate(t), farmClock(t)], ['2027-01-06', '00:30']); assert.equal(outside(h, new Date(Date.UTC(2027, 0, 5, 10, 0))), false, 'Brasília, 7h');
  setZone('America/Cuiaba'); assert.deepEqual([farmDate(t), farmClock(t)], ['2027-01-05', '23:30']); assert.equal(outside(h, new Date(Date.UTC(2027, 0, 5, 10, 0))), true, '6h lá'); assert.equal(outside(h, new Date(Date.UTC(2027, 0, 5, 20, 55))), false, '16h55 lá'); assert.equal(farmAt('2027-01-05', '07:00').toISOString(), '2027-01-05T11:00:00.000Z'); assert.equal(farmNow(new Date(t)).day, '2027-01-05');
  setZone('America/Rio_Branco'); assert.equal(farmClock(t), '22:30'); setZone('invalido'); assert.equal(zoneOf(), 'America/Sao_Paulo'); assert.deepEqual([zoneByState('MT'), zoneByState('AC'), zoneByState('SP'), zoneByState('')], ['America/Cuiaba', 'America/Rio_Branco', 'America/Sao_Paulo', 'America/Sao_Paulo']);
});

test('onde foi: acha o talhão escrevendo, e o que não existe vale como outro lugar', () => {
  const g = { type: 'Polygon' as const, coordinates: [[[-47, -22], [-46.999, -22], [-46.999, -22.001], [-47, -22]]] }, f = ['1', '126', 'CA20', '26', '2'].map((number, i) => ({ id: `t${i}`, number, name: number === '2' ? 'Baixada' : '', geometry: g })), go = (t: string) => placesFor(t, f, ['Curral', 'Sede']).map((h) => h.name);
  assert.deepEqual(go('26'), ['Talhão 26', 'Talhão 126']); assert.deepEqual(go('talhão 26')[0], 'Talhão 26'); assert.deepEqual(go('ca'), ['Talhão CA20']); assert.deepEqual(go('baix'), ['Talhão 2']); assert.deepEqual(go('cur'), ['Curral']); assert.deepEqual(go(''), []); assert.deepEqual(go('ponte'), []); assert.equal(go('talhão').length, 7);
});

const batch = (id: string, saldo: number, validade: string | null, o: Partial<Batch> = {}): Batch => ({ id, item: 'i', lote: id, validade, nota: '1', fornecedor: 'F', receita: 'R1', agronomo: '', receita_em: null, quantidade: saldo, saldo, criado_em: '2026-01-01', ...o });
test('lote: a mesma ordem de saída do servidor', () => {
  const b = [batch('novo', 10, '2028-10-31'), batch('antes', 10, '2027-03-31'), batch('vencido', 10, '2026-01-31')], ids = (q: number, saldo: number, first?: string[]) => plan(q, 'i', saldo, b, '2027-01-01', first).map((s) => `${s.batch?.id ?? 'solto'}:${s.q}`).join();
  assert.equal(ids(5, 30), 'antes:5');
  assert.equal(ids(15, 30), 'antes:10,novo:5');
  assert.equal(ids(25, 30), 'antes:10,novo:10,vencido:5', 'o vencido por último');
  assert.equal(ids(8, 33), 'solto:3,antes:5', 'o que entrou sem lote sai primeiro');
  assert.equal(ids(12, 30, ['novo']), 'novo:10,antes:2', 'o escolhido na frente');
});
test('validade: só mês e ano, e vale até o último dia', () => {
  for (const [t, d] of [['10/2028', '2028-10-31'], ['2/28', '2028-02-29'], ['02/2027', '2027-02-28'], ['13/2028', ''], ['2028', ''], ['', ''], ['1/1999', '']]) assert.equal(monthEnd(t), d, t);
});
test('lista do café: proibido, reduzir, e nada de confundir um nome com outro', () => {
  const l = (t: string) => coffeeLimits(t).map((x) => `${x.level}:${x.name}`).join();
  assert.equal(l('clorotalonil 720 g/L'), 'nunca:clorotalonil'); assert.equal(l('tebuconazol 200 g/L'), 'menos:tebuconazol'); assert.equal(l('Flutriafol 200 g/L + Imidacloprido 250 g/L'), 'menos:Imidacloprido');
  assert.equal(l('beta-ciflutrina 50 g/L'), 'nunca:beta-ciflutrina'); assert.equal(l('glifosato-sal de potássio 588 g/L'), 'menos:glifosato-sal de potássio'); assert.equal(l('2,4-D-dimetilamina 806 g/L'), 'menos:2,4-D-dimetilamina');
  assert.equal(l('azoxistrobina 250 g/L'), ''); assert.equal(l('óleo mineral 756 g/L'), ''); assert.equal(l('cipermetrina 250 g/L'), 'menos:cipermetrina'); assert.equal(l('fosfeto de alumínio 560 g/kg'), 'nunca:fosfeto de alumínio');
});
test('classe do Ministério vira a categoria do Estoque', () => {
  for (const [c, n] of [['Herbicida', 'Herbicida'], ['Acaricida/Inseticida', 'Acaricida'], ['Inseticida Microbiológico', 'Biológico'], ['Cupinicida/Formicida/Inseticida', 'Inseticida'], ['Regulador de Crescimento', 'Regulador de crescimento'], ['Moluscicida', 'Outro']]) assert.equal(categoryOf(c), n, c);
});
test('antes de enviar: certo é uma linha, grave pede motivo, e fora do café a lista não vale', () => {
  const item = (o = {}) => ({ id: 'i', nome: 'Produto', categoria: 'Fungicida', unidade: 'L', minimo: null, saldo: 20, custo: 1, ativo: true, ficha: { registro: '1', ingrediente: 'clorotalonil 720 g/L', fecha: 48 }, ...o }), at = { lines: [{ item: 'i', q: 5 }], day: '2027-01-01' };
  const cane = review({ ...at, items: [item()], batches: [batch('A', 20, '2028-10-31')], coffee: false }); assert.equal(cane.notes.length, 0); assert.equal(cane.used, 'Lote A, receita R1');
  assert.deepEqual(review({ ...at, items: [item()], batches: [batch('A', 20, '2026-10-31', { receita: '' })], coffee: true, closed: '04/01, 10:20' }).notes.map((n) => n.level), ['para', 'para', 'falta', 'falta']);
  assert.deepEqual(review({ ...at, items: [item({ ficha: null })], batches: [], coffee: false }).notes.map((n) => n.title), ['Produto está sem a ficha', 'Produto sem nota e sem lote']);
  assert.equal(review({ ...at, items: [item({ categoria: 'Adubo', ficha: null })], batches: [], coffee: true }).notes.length, 0, 'adubo não entra');
  assert.match(batchRows([{ item: 'i', nome: 'Produto', unidade: 'L', quantidade: 5, lotes: [{ id: 'A', q: 5 }] }], [batch('A', 15, '2028-10-31')])[0][1], /^5 L, lote A, vale até 10\/2028, nota 1, F, receita R1$/);
});
test('talhão fechado: vale o que abre por último, e abre sozinho', () => {
  const c = (campo: string, ate: string) => ({ campo, desde: '2027-01-01T10:00:00Z', ate }), l = [c('a', '2027-01-02T10:00:00Z'), c('a', '2027-01-03T10:00:00Z'), c('b', '2027-01-01T11:00:00Z')], m = closedNow(l, Date.parse('2027-01-01T12:00:00Z'));
  assert.equal(m.size, 1); assert.equal(m.get('a')!.ate, '2027-01-03T10:00:00Z'); assert.equal(leftText('2027-01-03T10:00:00Z', Date.parse('2027-01-01T17:00:00Z')), 'Faltam 41 horas.');
});
