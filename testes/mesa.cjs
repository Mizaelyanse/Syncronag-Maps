// O computador do Escritório e da chefia: pasta em planilha, busca, conta, especiais, arquivar e desfazer.
// O servidor é de mentira. node testes/mesa.cjs [pasta do site] ; FOTOS=pasta guarda as telas
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../dist')), FOTOS = process.env.FOTOS, SO = process.env.SO;
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[path.extname(f)] ?? 'application/octet-stream' }); r.end(e ? '' : d); }); });
const REF = fs.readFileSync(path.join(__dirname, '../.env.production'), 'utf8').match(/https:\/\/([^.]+)\.supabase/)[1];
let bad = 0, n = 0;
const check = (name, ok, extra = '') => { n++; if (!ok) { bad++; console.log('FALHOU mesa:', name, extra); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PLUGINS = ['trajeto', 'locais', 'solo', 'tv', 'ordens', 'estoque', 'servico', 'toneis', 'pecuaria'], uid = (k) => `22222222-2222-4222-8222-${String(k).padStart(12, '0')}`;
const ROLES = {
  editor: { nome: 'Marcos Lima', papel: 'EDITOR', funcao: 'EDITOR', editaMapa: true }, adm: { nome: 'Ana Prado', papel: 'ADM', funcao: 'ADM', editaMapa: false }, diretor: { nome: 'Rui Prado', papel: 'ADM', funcao: 'DIRETOR', editaMapa: false },
  operador: { nome: 'João Reis', papel: 'TECNICO', funcao: 'OPERADOR', editaMapa: false }, visitante: { nome: 'Paulo Reis', papel: 'TECNICO', funcao: 'VISITANTE', editaMapa: false, venceEm: new Date(Date.now() + 9e7).toISOString() },
};
/** Vaivém de trator, no formato de src/servico/stroke.ts. */
const paint = (w, h, step, upTo) => {
  const bytes = [], put = (v) => { let k = v < 0 ? -v * 2 - 1 : v * 2; for (; k > 127; k = Math.floor(k / 128)) bytes.push((k % 128) + 128); bytes.push(k); };
  const pts = []; for (let x = step / 2, i = 0; x < w * upTo; x += step, i++) pts.push(...(i % 2 ? [[x, h - 4], [x, 4]] : [[x, 4], [x, h - 4]]));
  put(pts.length); let a = 0, b = 0; for (const [x, y] of pts) { const p = Math.round(x * 10), q = Math.round(y * 10); put(p - a); put(q - b); a = p; b = q; }
  return `L|${Buffer.from(bytes).toString('base64')}|`;
};

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const id = '11111111-1111-4111-8111-111111111111', now = new Date().toISOString(), exp = Math.floor(Date.now() / 1000) + 3600;
  const X = -55.73, Y = -12.65, box = (x, y, w = 0.003, h = 0.0024) => ({ type: 'Polygon', coordinates: [[[X + x, Y - y], [X + x + w, Y - y], [X + x + w, Y - y - h], [X + x, Y - y - h], [X + x, Y - y]]] });
  const items = () => [['farms', 'f1', { id: 'f1', name: 'Fazenda Teste', route: [[[X - 0.0003, Y + 0.0002], [X + 0.0066, Y + 0.0002]], [[X + 0.0015, Y + 0.0002], [X + 0.0015, Y - 0.0056]]] }], ['farms', 'f2', { id: 'f2', name: 'Sítio Novo' }], ['seasons', 's1', { id: 's1', name: 'Safra 2026/27' }],
    ['crops', 'c1', { id: 'c1', name: 'Café', color: '#814937', unit: 'sc/ha' }], ['crops', 'c2', { id: 'c2', name: 'Cana-de-açúcar', color: '#4bb99e', unit: 't/ha' }],
    ...[['t1', 'CA20', 0, 0, 'c1'], ['t2', '2', 0.0032, 0, 'c2'], ['t3', '3', 0, 0.0026, 'c2'], ['t4', '4', 0.0032, 0.0026, 'c1']].flatMap(([i, number, x, y, cropId]) => [['fields', i, { id: i, farmId: 'f1', number, name: '', soil: '', geometry: box(x, y) }], ['plantings', `${i}|s1`, { cropId }]])]
    .map(([kind, i, data]) => ({ kind, id: i, data, deleted: false, created_at: now, updated_at: now }));
  const mx = 111320 * Math.cos((12.65 * Math.PI) / 180), W = 0.003 * mx, H = 0.0024 * 110574;
  const JOBS = [['Calagem', 'preparo', 12, 1, '2026-09-18'], ['Adubação de cobertura', 'adubacao', 14, 1, '2026-10-21'], ['Pulverização', 'pulverizacao', 16, 0.96, '2026-11-06'], ['Pulverização', 'pulverizacao', 16, 0.68, '2026-12-10'], ['Roçada', null, 0, 0, '2026-11-25']];
  const orders = JOBS.map(([tipo, , , , data], k) => ({ id: uid(k + 1), campo: 't1', safra: 's1', numero: `2462${10 + k}`, tipo, data, inicio: '07:00', fim: '11:00', area: 8, aberta: false, data_final: null, horas: 3.5 + k, funcionario: uid(90), funcionario_nome: k % 2 ? 'João Reis' : 'Pedro Dias', maquina: k < 4 ? uid(91) : null, maquina_nome: k < 4 ? 'Trator azul' : '', implemento: null, implemento_nome: '', hor_inicial: k < 4 ? 100 + k * 10 : null, hor_final: k < 4 ? 104 + k * 10 : null, diesel_gasto: k < 4 ? 20 + k * 4 : null, abastecido: null, tanque: null, diesel_preco: null, observacao: k === 3 ? 'Choveu. Falta a parte da direita' : '', por_nome: 'Marcos', bracal: k === 4 || null, prioridade: null, equipe: null, local: null, missao: null, enviada_em: now, exclusao: null, ordens_produtos: k === 2 || k === 3 ? [{ item: uid(92), nome: 'Fungicida', unidade: 'L', quantidade: 3 }] : [], ordens_custos: { mao_obra: 77 + k, diesel: 122, produtos: k * 90 } }))
    .concat([{ id: uid(20), campo: 't4', safra: 's1', numero: '246230', tipo: 'Pulverização', data: '2026-12-28', inicio: '07:00', fim: '07:00', area: 8, aberta: true, data_final: null, horas: null, funcionario: uid(90), funcionario_nome: 'João Reis', maquina: uid(91), maquina_nome: 'Trator azul', implemento: null, implemento_nome: '', hor_inicial: 150, hor_final: 150, diesel_gasto: null, abastecido: null, tanque: null, diesel_preco: null, observacao: '', por_nome: 'Marcos', bracal: null, prioridade: 1, equipe: null, local: null, missao: {}, enviada_em: now, exclusao: null, ordens_produtos: [], ordens_custos: null }]);
  const services = JOBS.slice(0, 4).map(([nome, tipo, largura, feito, dia], k) => ({ id: uid(k + 40), campo: 't1', safra: 's1', tipo, cultura: null, largura, dia, status: 'feito', feito: Math.round(feito * 100), operador: id, ordem: uid(k + 1), nome, recado: null, bracal: null, prioridade: null, equipe: null, local: null, fazendo: null, pediu: null, devolvido: null, criado_em: `${dia}T10:00:00Z`, inicio_em: `${dia}T11:00:00Z`, fim_em: `${dia}T15:00:00Z`, mudou_em: `${dia}T15:00:00Z` }));
  const soil = [{ id: uid(70), laudo: uid(71), campo: 't1', safra: 's1', data: '2026-09-05', laboratorio: 'Laboratório Teste', descricao: 'CA20', de: 0, ate: 20, cultura: 'Café', valores: { ph: 5.4, v: 58 }, abaixo: [] }];
  const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', aal: 'aal1', session_id: id })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id, aud: 'authenticated', email: 'teste@zz', app_metadata: {}, user_metadata: {}, created_at: now } };

  const open = async (role, { phone = false, map = true, extra = {}, tz = 'America/Sao_Paulo' } = {}) => {
    const user = { id, empresa: 'zz-mesa', empresaNome: 'Fazenda Teste', login: role, trocarSenha: false, aceitarTermos: false, plugins: PLUGINS, ...ROLES[role], ...extra.user }, db = { items: items(), calls: [], ...extra };
    const ctx = await browser.newContext({ ...(phone ? { ...devices['Pixel 7'], deviceScaleFactor: FOTOS ? 2 : 1 } : { viewport: { width: 1366, height: 768 } }), locale: 'pt-BR', timezoneId: tz, serviceWorkers: 'block', acceptDownloads: true }), p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => check(`${role} sem erro na página`, false, e.message));
    await p.routeWebSocket(/realtime/, (w) => w.close());
    await p.route(/supabase\.co/, (r) => {
      const q = r.request(), u = new URL(q.url()), head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
      const say = (v, status = 200) => r.fulfill({ status, headers: { ...head, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(v) }), at = u.pathname.replace(/.*\/v1\//, ''), one = /object\+json/.test(q.headers().accept ?? '');
      if (q.method() !== 'GET') db.calls.push({ at, body: /^object\//.test(at) ? undefined : q.postDataJSON?.() });
      const answer = extra.route?.(at, q, u);
      if (answer === 'CAIU') return r.abort('internetdisconnected');
      if (answer !== undefined) return say(answer);
      // a área de arquivos: sem ela, tudo tem de seguir pelo banco, como antes
      if (/^object\//.test(at)) { const k = at.replace(/^object\/(authenticated\/)?arquivos\//, ''); if (!db.box) return say({ statusCode: '500', error: 'x', message: 'fora do ar' }, 500); if (q.method() === 'POST') { db.box.set(k, { type: q.headers()['content-type'], body: q.postDataBuffer() }); return say({ Key: `arquivos/${k}`, Id: uid(999) }); } const f = db.box.get(k); return f ? r.fulfill({ status: 200, headers: { ...head, 'content-type': f.type }, body: f.body }) : say({ statusCode: '404', error: 'not_found', message: 'Object not found' }, 400); }
      if (at === 'rpc/meu_perfil') return say(user);
      if (at === 'auth/v1/user' || at === 'user') return say(session.user);
      // a fazenda é gravada só se a versão ainda é a mesma, como no servidor de verdade
      if (at === 'maps_items' && q.method() === 'PATCH') { const of = (k) => (u.searchParams.get(k) ?? '').replace('eq.', ''), row = db.items.find((i) => i.kind === of('kind') && i.id === of('id')); if (!row || Date.parse(row.updated_at) !== Date.parse(of('updated_at'))) return say([]); Object.assign(row, q.postDataJSON(), { updated_at: new Date().toISOString() }); return say([{ updated_at: row.updated_at }]); }
      if (at === 'maps_items' && q.method() !== 'GET') { for (const b of [q.postDataJSON()].flat()) { db.items = db.items.filter((i) => !(i.kind === b.kind && i.id === b.id)); db.items.push({ ...b, deleted: !!b.deleted, created_at: now, updated_at: new Date().toISOString() }); } return say([]); }
      if (at === 'maps_items') return say(db.items);
      if (at === 'ordens') return say(orders);
      if (at === 'servicos') { const l = /contorno/.test(u.search) ? services.map((s) => ({ id: s.id, contorno: box(0, 0) })) : services, of = (u.searchParams.get('id') ?? '').replace('eq.', ''); return say(one ? l.find((s) => s.id === of) : l); }
      if (at === 'servicos_pintura') return say(services.map((s, k) => ({ servico: s.id, por: id, pintura: paint(W, H, JOBS[k][2], JOBS[k][3]) })).filter((x) => u.search.includes(x.servico)));
      if (at === 'solo_amostras') return say(soil);
      return say(one ? null : []);
    });
    await p.route(/arcgis|esri|versao\.json/i, (r) => r.abort());
    await p.addInitScript(({ ref, session, user }) => { if (localStorage.getItem('syncronag-maps:user')) return; localStorage.setItem('syncronag-maps:user', JSON.stringify(user)); localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)); localStorage.setItem('syncronag-maps:avisos-depois', String(Date.now() + 9e9)); if (!user.novato) localStorage.setItem(`syncronag-maps:tutorial:${user.id}`, 'true'); localStorage.setItem('syncronag-maps:fundo', '"branco"'); }, { ref: REF, session, user });
    if (extra.before) await p.addInitScript(extra.before);
    await p.goto(url);
    if (map) await p.locator('.map-canvas canvas').first().waitFor();
    await sleep(500);
    p.db = db;
    p.foto = async (nome) => { /* formulário dentro de formulário recarrega a página ao salvar */ if (await p.evaluate(() => !!document.querySelector('form form')).catch(() => false)) check(`${nome}: formulário dentro de outro`, false); if (FOTOS) { await sleep(350); await p.screenshot({ path: path.join(FOTOS, `${nome}.png`) }); } };
    return p;
  };
  const text = async (p, q) => (await p.locator(q).allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  // a tela pode ainda estar chegando: cada uma é um arquivo
  const menu = async (p, name) => { await p.click('.burger'); await p.locator('.side button', { hasText: name }).first().click(); await sleep(60); await p.waitForFunction(() => !document.querySelector('.later')); if (name === 'Registro de OS') { const t = p.locator('.solo-page .tabs button', { hasText: 'Ordens em aberto' }); if (await t.count()) await t.click(); } };

  /** O servidor da cópia completa, de mentira, mas com as mesmas regras: selo por parte, ensaio antes, uma pessoa por cópia. */
  const vault = async (p, st) => p.route(/rpc\/(backup|restaurar)_/, async (r) => {
    const q = r.request(), at = q.url().replace(/.*rpc\//, '').replace(/\?.*/, ''), b = q.postDataJSON?.() ?? {}, head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, sha = (v) => require('crypto').createHash('sha256').update(v).digest('hex');
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
    const say = (v, status = 200) => r.fulfill({ status, headers: { ...head, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(v) }), no = (message) => say({ code: 'P0001', message }, 400);
    st.calls.push([at, b]);
    if (at === 'backup_ultimo') return say(null);
    if (at === 'backup_abrir') { st.parts = {}; return say({ id: uid(900), empresa: 'zz', nome: 'Fazenda São João', tabelas: ['maps_items', 'ordens', 'contas'] }); }
    if (at === 'backup_parte') { const t = b.p_pagina ? null : b.p_tabela === 'maps_items' ? JSON.stringify(items().map((x) => ({ ...x, empresa: 'zz' }))) : b.p_tabela === 'ordens' ? JSON.stringify(orders.map((o) => ({ ...o, por_nome: 'Conceição' }))) : null; if (t) st.parts[`${b.p_tabela}-0`] = sha(t); return say(t); }
    if (at === 'backup_fechar') { if (st.moved) { st.moved = false; return say(null); } return say({ id: uid(900), empresa: 'zz', nome: 'Fazenda São João', feito_em: '2026-12-31T15:00:00Z', por: 'Marcos Lima', linhas: 30, partes: st.parts, arquivos: [{ tipo: 'laudo', id: uid(901), nome: 'laudo nº 1.pdf', hash: 'x' }, { tipo: 'foto', id: uid(902), nome: 'a', anotacao: uid(903), ordem: 0, hash: 'x' }] }); }
    if (at === 'backup_arquivo') return say(b.p_id === uid(901) ? Buffer.from('%PDF-1.4 teste').toString('base64') : 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
    if (at === 'restaurar_abrir') return say({ id: uid(910) });
    if (at === 'restaurar_parte') return st.parts[b.p_nome] === sha(b.p_dados) ? say(null) : no(`BACKUP_MEXIDO|${b.p_nome}`);
    if (at === 'restaurar_aplicar') return say({ ensaio: b.p_ensaio, tabelas: { maps_items: { arquivo: 24, voltou: 2 }, ordens: { arquivo: 6, voltou: 0 } } });
    if (at === 'restaurar_arquivo') { st.files = [...(st.files ?? []), b]; return say(true); }
    return no('?');
  });
  const tests = {
    antigas: async () => {
      const ten = [2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034].map((y, i) => ({ kind: 'seasons', id: i === 1 ? 's1' : `v${i}`, data: { id: i === 1 ? 's1' : `v${i}`, name: `Safra ${y}/${String(y + 1).slice(2)}` }, deleted: false, created_at: now, updated_at: now })), all = [...items().filter((x) => x.kind !== 'seasons'), ...ten];
      const p = await open('editor', { extra: { items: all } }), sel = p.getByLabel('Safra', { exact: true }).first();
      check('safras: 8 no seletor, 2 em Safras antigas', (await sel.locator('> option').count()) === 9 && (await sel.locator('optgroup[label="Safras antigas"] option').allInnerTexts()).sort().join() === 'Safra 2025/26,Safra 2026/27', (await sel.innerText()).replace(/\n/g, ','));
      await sel.selectOption({ label: 'Safra 2026/27' }); await sleep(300); check('safra antiga abre inteira', /34,7 ha/.test(await text(p, 'aside')), await text(p, 'aside')); await p.context().close();
      const c = await open('visitante', { phone: true, extra: { items: all } }); await c.locator('.op-nav button', { hasText: 'Fazenda' }).click(); await c.locator('dialog[open]').waitFor(); if (!(await c.locator('.old-seasons').getAttribute('open') !== null)) await c.locator('.old-seasons summary').click(); await c.foto('safras-antigas');
      check('safras antigas no celular', (await c.locator('.old-seasons button').allInnerTexts()).sort().join() === 'Safra 2025/26,Safra 2026/27'); await c.context().close();
    },
    caixa: async () => {
      const box = new Map(), jpg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');
      const v = await open('visitante', { phone: true, extra: { box, route: (at) => (at === 'rpc/anotacao_salvar' ? uid(600) : undefined) } });
      await v.locator('.op-nav .op-go').click(); await v.locator('.note-form select').selectOption('t1'); await v.locator('#note-text').fill('Ferrugem'); await v.locator('.note-form input[accept="image/*"]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpg }); await v.locator('.note-photos img').first().waitFor(); await v.getByRole('button', { name: 'Enviar para o Escritório' }).click();
      let sent; for (let i = 0; i < 40 && !sent; i++) { sent = v.db.calls.find((c) => c.at === 'rpc/anotacao_arquivo')?.body; await sleep(150); }
      check('foto vai para a área de arquivos, e o banco recebe só o endereço', sent?.p_dados === `guardado:nota/zz-mesa/${sent?.p_id}.jpg` && box.get(`nota/zz-mesa/${sent?.p_id}.jpg`)?.type === 'image/jpeg', JSON.stringify([sent?.p_dados?.slice(0, 90), [...box.keys()]])); await v.context().close();
      const where = [...box.keys()][0], note = { id: uid(600), campo: 't1', texto: 'Ferrugem', por: uid(601), por_nome: 'Paulo Reis', criado_em: now, mudou_em: now, guardada_em: now, guardada_por: 'Marcos Lima', fotos_sairam_em: null };
      const p = await open('editor', { extra: { box, route: (at, q) => (at === 'anotacoes' ? [note] : at === 'anotacoes_arquivos' ? (/dados/.test(q.url()) ? { dados: 'data:image/jpeg;base64,AVISO', caminho: where } : [{ id: uid(602), anotacao: uid(600), tipo: 'foto', ordem: 0, nome: 'a', paginas: null }]) : undefined) } });
      await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await sleep(400); await p.locator('aside button', { hasText: 'Anotações' }).first().click(); await p.locator('.note-photos img').first().waitFor(); const src = await p.locator('.note-photos img').first().getAttribute('src');
      check('Escritório vê a foto da área, e não o aviso', src?.startsWith('data:image/jpeg;base64,/9j/'), src?.slice(0, 60)); check('foto guardada diz até quando fica', /A foto fica até \d\d\/\d\d\/\d{4}\. O texto fica para sempre/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]')); await p.foto('caixa-anotacao'); await p.context().close();
    },
    fantasma: async () => {
      // a ficha ficava apagada por cima do mapa enquanto se ajustava uma área especial no celular
      const P = (i, type, geometry, more = {}) => ({ kind: 'places', id: i, data: { id: i, farmId: 'f1', type, name: `Lugar ${i}`, phone: '', notes: '', geometry, ...more }, deleted: false, created_at: now, updated_at: now }), special = [P('m1', 'mata', box(0.0066, 0)), P('s1', 'sede', { type: 'Point', coordinates: [X + 0.0075, Y - 0.004] }), P('e1', 'energia', { type: 'Polygon', coordinates: [[[X, Y - 0.0056], [X + 0.003, Y - 0.006], [X + 0.006, Y - 0.0056], [X + 0.003, Y - 0.006], [X, Y - 0.0056]]] }, { forma: 'linha' })];
      const clear = (p) => p.evaluate(() => { const a = document.querySelector('.app aside'), r = a.getBoundingClientRect(), bar = document.querySelector('.help'), b = bar?.getBoundingClientRect(), go = [...document.querySelectorAll('.help button')].find((x) => /^Salvar/.test(x.innerText)), g = go?.getBoundingClientRect(), top = g && document.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2); return { ficha: r.top < innerHeight - 1 && getComputedStyle(a).visibility !== 'hidden' && getComputedStyle(a).display !== 'none', barra: !!b, livre: !!top && (top === go || go.contains(top)) }; });
      for (const [i, name, ok] of [['m1', 'Ajustar contorno', 'Salvar contorno'], ['s1', 'Mudar de lugar', 'Salvar'], ['e1', 'Ajustar a linha', 'Salvar']]) {
        const p = await open('editor', { phone: true, extra: { route: (at, q) => (at === 'maps_plugin_items' && q.method() === 'GET' ? special : undefined) } });
        await p.locator('nav button', { hasText: 'Mais' }).click(); await p.locator('button', { hasText: 'Talhões e áreas' }).click(); await p.locator('dialog[open] button', { hasText: `Lugar ${i}` }).first().click(); await sleep(500);
        for (let k = 0; k < 3 && !(await p.getByRole('button', { name, exact: true }).isVisible().catch(() => false)); k++) { const e = p.locator('aside.open button', { hasText: 'Editar' }).first(); if (await e.isVisible().catch(() => false)) await e.click(); else await p.locator('button.info').click(); await sleep(400); }
        await p.foto(`fantasma-${i}-ficha`); await p.getByRole('button', { name, exact: true }).click(); await sleep(600); await p.foto(`fantasma-${i}-ajuste`);
        const c = await clear(p); check(`celular: ${name.toLowerCase()} deixa só o mapa e a barra`, !c.ficha && c.barra && c.livre, JSON.stringify(c));
        check(`celular: ${name.toLowerCase()} tem como salvar`, new RegExp(ok).test(await text(p, '.help')), await text(p, '.help'));
        await p.locator('.help button', { hasText: 'Cancelar' }).click(); await sleep(400); check('celular: cancelar volta ao mapa limpo', !(await clear(p)).ficha && !(await p.locator('.help').count())); await p.context().close();
      }
    },
    limites: async () => {
      const uso = (gb, more = {}) => ({ itens: [{ item: 'gb', uso: gb * 1e9, teto: 2e9 }, { item: 'area', uso: 310.4, teto: 500 }, { item: 'pessoas', uso: 9, teto: 15 }, { item: 'cabecas', uso: 0, teto: null }], tipos: [{ tipo: 'laudo', n: 41, bytes: gb * 0.8e9 }, { tipo: 'foto', n: 120, bytes: gb * 0.2e9 }], excesso: null, arquivos: Array.from({ length: 9 }, (_, i) => ({ tipo: i % 3 === 2 ? 'foto' : 'laudo', id: uid(700 + i), nome: i % 3 === 2 ? 'Foto de Paulo Reis' : `Laudo de solo ${2026 - i}.pdf`, em: '2026-09-0' + (i + 1), campo: `t${(i % 4) + 1}`, bytes: (9 - i) * 5.2e5 })), ...more });
      const over = { itens: [{ item: 'pessoas', uso: 18, teto: 15 }], desde: now, prazo: new Date(Date.now() + 20 * 36e5).toISOString(), travado: false, segurado: '' };
      for (const [name, gb, cls, pct, more] of [['azul', 0.6, 'ok', '30%'], ['amarelo', 1.7, 'perto', '85%'], ['vermelho', 2, 'cheio', '100%'], ['ponto', 0.0006, 'ok', '1%', { excesso: over }]]) {
        const p = await open('editor', { extra: { route: (at) => (at === 'rpc/meu_uso' ? uso(gb, more) : undefined) } }), ring = p.locator('.use-ring'); await ring.waitFor();
        check(`reloginho ${name}`, (await ring.getAttribute('class')).includes(cls) && (await ring.innerText()).trim() === pct && (await ring.locator('i').count()) === (more ? 1 : 0), await ring.innerText());
        const box = async (w, h) => { await p.setViewportSize({ width: w, height: h }); await sleep(250); return p.evaluate(() => { const l = [...document.querySelectorAll('.app > header > *')].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map((e) => e.getBoundingClientRect()), r = document.querySelector('.use-ring').getBoundingClientRect(); return { fora: l.some((a) => a.right > innerWidth + 1), junto: l.some((a, i) => l.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom && b.top < a.bottom)), largura: Math.round(r.width), nome: ['Fazenda', 'Safra'].every((n) => { const e = document.querySelector(`select[aria-label="${n}"]`), c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(e).font; return e.clientWidth - parseFloat(getComputedStyle(e).paddingLeft) - 22 >= c.measureText(e.selectedOptions[0].text).width; }) }; }); };
        if (name === 'amarelo') { for (const [w, h] of [[1024, 700], [1152, 720], [1280, 720], [1366, 768], [1920, 1080]]) { const b = await box(w, h); check(`reloginho cabe na barra em ${w}`, !b.fora && !b.junto && b.largura > 40 && b.nome, JSON.stringify(b)); await p.foto(`limite-barra-${w}`); } await p.setViewportSize({ width: 1366, height: 768 }); }
        await p.foto(`limite-${name}`); await ring.click(); await p.locator('.use-panel').waitFor(); const t = await text(p, 'dialog[open]');
        if (name === 'amarelo') check('painel do uso: só as barras, sem lista de arquivos', /1,7 GB de 2 GB/.test(t) && /310 ha de 500 ha/.test(t) && !/O que ocupa|laudo|Laudo|Foto|Talhão|maiores|Para abrir espaço|Cabeças|Máquinas/.test(t) && /Pedir mais ao suporte/.test(t), t);
        if (name === 'ponto') check('painel: passou do contrato, com o prazo', /18 pessoas, e o contrato vai até 15/.test(t) && /Prazo para ajustar: (hoje|amanhã), às/.test(t), t);
        await p.foto(`limite-painel-${name}`); await p.context().close();
      }
      const a = await open('adm', { extra: { route: (at) => (at === 'rpc/meu_uso' ? uso(1.7) : undefined), user: { excesso: over } } }); check('chefia: aviso do contrato na tela, com a data', /A fazenda passou do contrato/.test(await text(a, '.plan-halt')) && /Ajuste até/.test(await text(a, '.plan-halt')), await text(a, '.plan-halt')); await a.foto('limite-chefia'); await a.locator('.plan-halt button').click(); await menu(a, 'Uso do plano'); check('chefia abre pelo menu', /Uso da fazenda/.test(await text(a, 'dialog[open]'))); await a.context().close();
      const o = await open('operador', { phone: true, extra: { user: { parada: 'consulta', excesso: { ...over, travado: true } } } }), says = await text(o, '.plan-halt'); check('operador não sabe do contrato', /Só consulta/.test(says) && !/contrato|pessoas|plano/i.test(says) && !o.db.calls.some((c) => c.at === 'rpc/meu_uso'), says); await o.context().close();
      const f = await open('editor', { phone: true, extra: { route: (at) => (at === 'rpc/meu_uso' ? uso(0.6) : undefined) } }); check('no celular o reloginho não aperta a barra', (await f.locator('.use-ring').count()) === 0); await f.locator('nav button', { hasText: 'Mais' }).click(); await f.locator('button', { hasText: 'Uso do plano' }).click(); await f.locator('.use-panel').waitFor(); await f.foto('limite-celular'); await f.context().close();
      const c = await open('editor', { extra: { route: (at) => (at === 'rpc/meu_uso' ? uso(0.6, { itens: [{ item: 'gb', uso: 1, teto: 2e9 }, { item: 'area', uso: 34.7, teto: 35 }] }) : undefined) } }); await c.locator('.tools button', { hasText: 'Desenhar' }).click(); const b = await c.locator('.map-canvas canvas').first().boundingBox();
      for (const [x, y] of [[0.05, 0.05], [0.1, 0.05], [0.1, 0.95], [0.05, 0.95]]) { await c.mouse.click(b.x + b.width * (x + 0.08), b.y + b.height * y); await sleep(150); } const n0 = c.db.calls.length; await c.locator('.help .primary').click(); await sleep(400);
      check('área além do plano: explica e não perde o desenho', /O plano da fazenda vai até 35 ha/.test(await text(c, 'dialog[open]')) && !c.db.calls.slice(n0).some((x) => x.at === 'maps_items'), await text(c, 'dialog[open]')); await c.foto('limite-area'); await c.locator('dialog[open] button', { hasText: 'Voltar' }).click(); check('voltou para o desenho', (await c.locator('.help .primary').count()) === 1); await c.context().close();
    },
    liberar: async () => {
      const S = (codigo, setor, nome, ordem, ate, maquinas, pessoas, gb) => ({ codigo, setor, nome, ordem, ate, maquinas, pessoas, horas_mes: 2, mes: 100, gb }), sizes = [S('pequeno', 'lavoura', 'Pequeno', 1, 500, 5, 15, 2), S('medio1', 'lavoura', 'Médio 1', 2, 1000, 10, 25, 3), S('g150', 'pecuaria', 'Até 150 cabeças', 1, 150, null, null, 1)];
      const firm = { codigo: 'zz', nome: 'Fazenda São João', responsavel: '', cnpj: '', proprietario: 'Rui', telefone: '19900000000', email: '', endereco: '', cidade: 'Leme', uf: 'SP', observacoes: '', ativa: true, excluida: false, excluir_em: null, criada_em: now, teste_ate: null, jeito: 'lista', setor: 'lavoura' };
      const card = { empresa: 'zz', etapa: '', setor: 'lavoura', contrato: true, plano: 'anual', porte: 'pequeno', inicio: '2026-12-01', vale_ate: '2027-12-01', limite: '2027-12-01', prevista: '', segura_ate: null, segura_motivo: null, segura_por: null, assinado_em: '2026-12-01', bloqueia: true, horas: 24, usados: 0, veio_por: '', cuida: null, cabecas_ditas: null, passos: {}, area: 310, talhoes: 12, maquinas: 3, cabecas: 0, app: true, dias_uso: 9 };
      let mine = {}; const uso = () => ({ itens: [{ item: 'gb', uso: 1.7e9, teto: (mine.gb ?? 2) * 1e9 }, { item: 'area', uso: 310, teto: mine.area ?? 500 }, { item: 'pessoas', uso: 18, teto: mine.pessoas ?? 15 }, { item: 'cabecas', uso: 0, teto: null }], tipos: [], definidos: mine, bloqueia: true, excesso: (mine.pessoas ?? 15) < 18 ? { itens: [{ item: 'pessoas', uso: 18, teto: 15 }], desde: new Date(Date.now() - 4 * 36e5).toISOString(), prazo: new Date(Date.now() + 20 * 36e5).toISOString(), travado: false, segurado: '' } : null });
      const route = (at, q) => (at === 'empresas' ? [firm] : at === 'rpc/clientes_painel' ? [card] : at === 'contratos' ? [{ id: uid(950), empresa: 'zz', setor: 'lavoura', porte: 'pequeno', plano: 'anual', tabela: 1000, valor: 1000, desconto_motivo: '', forma: 'pix', inicio: '2026-12-01', vale_ate: '2027-12-01', assinado_em: '2026-12-01', horas: 24, bloqueia: true, segura_ate: null, cancelado_em: null, por_nome: 'Dono', criado_em: now }] : at === 'parcelas' ? [{ id: uid(951), contrato: uid(950), n: 1, vence: '2026-12-01', valor: 1000, paga_em: '2026-12-01', pago_valor: 1000, forma: 'pix', nota: '', por_nome: 'Dono' }] : at === 'portes' || at === 'rpc/portes_lista' ? sizes : at === 'rpc/cliente_uso' ? uso() : at === 'rpc/cliente_limites' ? ((mine = q.postDataJSON().p), null) : at === 'rpc/espaco_geral' ? { plano: q.postDataJSON().p_plano ?? 'gratis', arquivos: 2.1e7, arquivos_teto: q.postDataJSON().p_plano === 'pro' ? 1e11 : 1e9, banco: 2.7e7, banco_teto: 5e8, liberado: 1.2e10 } : at === 'acessos' ? { empresa: 'zz-nova', pessoas: [] } : undefined);
      const go = (funcao) => open('editor', { map: false, extra: { route, user: { id, empresa: 'syncronag', empresaNome: 'Syncronag', papel: 'SUPORTE', funcao, plugins: [], editaMapa: false, nome: 'Dono do Sistema' } } }), d = await go('DEV');
      await d.locator('.cl-server').waitFor(); await d.locator('.cl-server').scrollIntoViewIfNeeded(); check('servidor: todos os clientes juntos', /21 MB de 1 GB/.test(await text(d, '.cl-server')) && /Você já liberou 12 GB/.test(await text(d, '.cl-server')), await text(d, '.cl-server')); await d.foto('liberar-servidor');
      await d.locator('.cl-server select').selectOption('pro'); await sleep(300); check('servidor: no Pro, 100 GB', /21 MB de 100 GB/.test(await text(d, '.cl-server')));
      await d.locator('.cl-row .cl-name').first().click(); await d.locator('.support .tabs button', { hasText: 'Sistema' }).click(); await d.locator('.cl-limits .use-bars').waitFor(); await d.locator('.cl-limits').scrollIntoViewIfNeeded(); const t = await text(d, '.cl-limits');
      check('ficha: uso, quem passou e o prazo', /18 de 15/.test(t) && /18 pessoas, e o contrato vai até 15/.test(t) && /Prazo: (hoje|amanhã)/.test(t), t); await d.foto('liberar-ficha');
      await d.getByRole('button', { name: 'Mudar os limites' }).click(); const e = d.locator('dialog[open]'); check('limites: sugere 3 GB para 18 pessoas', /Sugestão: 3 GB/.test(await text(d, 'dialog[open]')) && /já usa mais que isto em pessoas/.test(await text(d, 'dialog[open]')), await text(d, 'dialog[open]')); await d.foto('liberar-limites');
      await e.getByRole('button', { name: 'Usar a sugestão' }).click(); await d.foto('liberar-sugestao'); await e.getByRole('button', { name: 'Salvar limites' }).click(); await sleep(500);
      check('limites: guarda só o que foge do porte, e libera na hora', JSON.stringify(mine) === JSON.stringify({ gb: 3, pessoas: 18 }) && !/Passou do contrato/.test(await text(d, '.cl-limits')), JSON.stringify(mine));
      await d.locator('.support .tabs button', { hasText: 'Contrato' }).click(); await d.getByRole('button', { name: 'Mudar o contrato' }).click(); { check('contrato: o que vem no porte', /Com este porte: 500 ha, 15 pessoas, 2 GB/.test(await text(d, 'dialog[open]')), await text(d, 'dialog[open]')); await d.locator('dialog[open] .use-tip').scrollIntoViewIfNeeded(); await d.foto('liberar-contrato'); await d.locator('dialog[open]').getByRole('button', { name: 'Cancelar' }).click(); }
      await d.locator('.burger').click(); await d.locator('.side nav button', { hasText: 'Novo cliente' }).click(); await d.locator('input[name=nome]').first().fill('Fazenda Nova'); await d.locator('.newcompany label', { hasText: 'Área, em hectares' }).locator('input').fill('800'); await sleep(200);
      check('novo cliente: sugere pelo tamanho', /Sugestão: 3 GB de armazenamento/.test(await text(d, '.newcompany')) && /Médio 1/.test(await text(d, '.use-tip')), await text(d, '.use-tip')); await d.locator('.newcompany .use-tip').scrollIntoViewIfNeeded(); await d.foto('liberar-novo'); await d.context().close();
      const h = await go('SUPORTE'); await h.locator('.cl-row .cl-name').first().click(); await h.locator('.support .tabs button', { hasText: 'Sistema' }).click(); await h.locator('.cl-limits .use-bars').waitFor(); check('ajudante vê, e não muda os limites', !(await h.getByRole('button', { name: 'Mudar os limites' }).count())); await h.context().close();
    },
    planilhas: async () => {
      const CAT = ['Defensivo', 'Adubo e corretivo', 'Semente e muda', 'Peça e outros'], many = Array.from({ length: 300 }, (_, i) => ({ id: uid(5000 + i), nome: `${['Glifosato', 'Ureia', 'Milho', 'Filtro', 'Calcário', 'Mancozebe'][i % 6]} ${String(i + 1).padStart(3, '0')}`, categoria: CAT[i % 4], unidade: ['L', 'kg', 'saco', 'un'][i % 4], minimo: i % 5 ? null : 50, saldo: i % 7 ? 10 + i : 0, custo: 5 + (i % 9), ativo: i % 50 !== 49, criado_em: `2026-${String((i % 12) + 1).padStart(2, '0')}-05T12:00:00Z` }));
      const crew = [['João Reis', 'Tratorista', true], ['Pedro Dias', 'Tratorista', true], ['Ana Prado', 'Escritório', false]].map(([nome, cargo, ativo], i) => ({ id: uid(5400 + i), nome, cargo, ativo, tem_salario: i < 2, usuario: null, criado_em: `2026-0${i + 1}-10T12:00:00Z` })), gear = [['maquina', 'Trator', 'John Deere 6125J', 'FR-07', 1240, 12, 3], ['maquina', 'Caminhão', 'Volvo', 'ABC-1D23', null, null, null], ['implemento', 'Grade', 'Grade 16 discos', '', null, null, 4]].map(([classe, tipo, nome, identificacao, horimetro, consumo, largura], i) => ({ id: uid(5500 + i), classe, tipo, nome, identificacao, horimetro, consumo, largura, ativo: true, criado_em: now }));
      const firms = [['Posto Central', 'posto', 'Leme'], ['Laticínio Bom Leite', 'laticinio', 'Araras']].map(([nome, tipo, cidade], i) => ({ id: uid(5600 + i), nome, tipo, cidade, ativo: true, criado_em: now }));
      const route = (at, q) => (q.method() !== 'GET' && !/^rpc\/estoque_(mover|ultimas)$/.test(at) ? undefined : at === 'estoque_itens' ? many : at === 'rpc/estoque_ultimas' ? { [many[1].id]: '2026-12-20', [many[2].id]: '2026-10-02' } : at === 'ordens_funcionarios' ? crew : at === 'ordens_salarios' ? [{ funcionario: crew[0].id, mensal: 2200, horas: 220 }] : at === 'ordens_equipamentos' ? gear : at === 'armazens' ? firms : at === 'armazens_fichas' ? [{ armazem: firms[0].id, documento: '11222333000181', ie: '', contato: 'Marcos', telefone: '19900000000', email: '', endereco: '', observacao: '' }] : at === 'rpc/estoque_mover' ? null : undefined);
      const p = await open('editor', { extra: { route } }), g = p.locator('.fs-list'), lines = () => g.locator('tbody tr').count(); await menu(p, 'Estoque'); await g.waitFor(); await p.foto('planilha-estoque'); check('estoque: o total fica à vista sem rolar a página', await p.evaluate(() => document.querySelector('.fs-list tfoot td').getBoundingClientRect().bottom <= innerHeight && document.querySelector('.solo-body').scrollHeight <= document.querySelector('.solo-body').clientHeight + 2), await p.evaluate(() => [document.querySelector('.fs-list tfoot td').getBoundingClientRect().bottom, innerHeight, document.querySelector('.solo-body').scrollHeight, document.querySelector('.solo-body').clientHeight].join()));
      check('estoque: 300 produtos em planilha, com total', (await lines()) === 300 && /300 linhas/.test(await text(p, '.fs-list tfoot')) && /R\$/.test(await text(p, '.fs-list tfoot')));
      await g.locator('input[type=search]').fill('glif 007'); check('estoque: busca por pedaços', (await lines()) === 1 && /1 de 300/.test(await text(p, '.fs-list tfoot')), String(await lines())); await g.getByRole('button', { name: 'Limpar filtro' }).click();
      await g.locator('select').selectOption('Semente e muda'); check('estoque: filtra a categoria', (await lines()) === 75); await g.getByRole('button', { name: 'Filtrar Situação' }).click(); await g.locator('.fs-menu button', { hasText: 'Acabou' }).click(); const zero = await lines(); check('estoque: funil da situação soma com a categoria', zero > 5 && zero < 20, String(zero)); await p.foto('planilha-filtro'); await g.getByRole('button', { name: 'Limpar filtro' }).click();
      await g.locator('input[aria-label="De"]').fill('2026-12-01'); check('estoque: por data da última entrada', (await lines()) === 1 && /20\/12\/2026/.test(await text(p, '.fs-list tbody'))); await g.getByRole('button', { name: 'Limpar filtro' }).click();
      const head = (n) => g.locator('thead button', { hasText: n }).first(); await head('Em estoque').click(); await head('Em estoque').click(); check('estoque: ordena por número, do maior', /309 un/.test(await g.locator('tbody tr').nth(0).innerText()) || /30\d/.test(await g.locator('tbody tr').nth(0).innerText()), await g.locator('tbody tr').nth(0).innerText());
      const [dl] = await Promise.all([p.waitForEvent('download'), g.getByRole('button', { name: 'Baixar no Excel' }).click()]); check('estoque: Excel com tudo', dl.suggestedFilename() === 'estoque.csv' && fs.readFileSync(await dl.path(), 'utf8').split('\r\n').length === 301);
      await g.locator('tbody .fs-open').nth(3).click(); const side = await text(p, '.fs-side'); check('estoque: a ficha do lado tem todas as ações', ['Entrada', 'Editar', 'Ajustar o saldo', 'Descarte', 'Histórico'].every((x) => side.includes(x)), side); await p.foto('planilha-ficha'); await g.locator('tbody td.c-do button', { hasText: 'Entrada' }).first().click(); check('estoque: Entrada direto na linha', /Entrada de/.test(await text(p, 'dialog[open]:not(.solo-page)'))); await p.context().close();
      const c = await open('editor', { extra: { route } }), r = c.locator('.fs-list'); await menu(c, 'Cadastros'); await r.waitFor(); check('cadastros: o menu continua igual', (await c.locator('.tabs [role=tab]').allInnerTexts()).join() === 'Funcionários,Máquinas e veículos,Implementos,Empresas', (await c.locator('.tabs [role=tab]').allInnerTexts()).join()); check('funcionários: função, salário e situação', /Tratorista/.test(await text(c, '.fs-list')) && /R\$ ?2\.200,00/.test(await text(c, '.fs-list')) && /Desativado/.test(await text(c, '.fs-list')), await text(c, '.fs-list')); await c.foto('planilha-funcionarios'); check('cadastros: cabe na tela, sem rolar a página', await c.evaluate(() => document.querySelector('.solo-body').scrollHeight <= document.querySelector('.solo-body').clientHeight + 2), await c.evaluate(() => [document.querySelector('.solo-body').scrollHeight, document.querySelector('.solo-body').clientHeight].join()));
      await c.locator('[role=tab]', { hasText: 'Máquinas' }).click(); check('máquinas: placa, horímetro e só máquina', /FR-07/.test(await text(c, '.fs-list')) && !/Grade 16/.test(await text(c, '.fs-list'))); await c.foto('planilha-maquinas'); await r.locator('tbody .fs-open').first().click(); check('máquinas: desativar e excluir à vista', /Desativar.*Excluir/.test(await text(c, '.fs-side')), await text(c, '.fs-side'));
      await c.locator('[role=tab]', { hasText: 'Empresas' }).click(); await c.locator('.fs-list', { hasText: 'Posto Central' }).waitFor(); check('empresas: CNPJ, cidade e quem falta', /11\.222\.333\/0001-81/.test(await text(c, '.fs-list')) && /Falta/.test(await text(c, '.fs-list'))); await c.foto('planilha-empresas'); await c.context().close();
      const o = await open('editor', { extra: { route } }); await menu(o, 'Registro de OS'); await o.locator('button', { hasText: 'Nova OS' }).click(); await o.locator('.os-form').waitFor(); await o.locator('.os-levels button').nth(1).click().catch(() => {}); check('OS: ícone em cada serviço, e nas prioridades', (await o.locator('.os-kinds .k-go').count()) >= 6 && (await o.locator('.os-levels .lv').count()) === 3); await o.foto('icones-os'); await o.locator('.os-style button', { hasText: 'Braçal' }).click(); await o.locator('.os-hand button').first().click(); await o.getByRole('button', { name: 'Usou algum produto do estoque?' }).click(); const box = o.locator('#os-item-0'); await box.click(); check('OS: tocou no produto, a lista abre', (await o.locator('.os-product .pick-box li button').count()) === 7);
      await box.pressSequentially('mil 0', { delay: 30 }); check('OS: dá para ver o que se escreve na busca do produto', (await box.inputValue()) === 'mil 0' && (await o.locator('.os-product .pick-box li button').allInnerTexts()).every((x) => /Milho/.test(x)), await box.inputValue()); await o.foto('os-produto-busca'); await o.locator('.os-product .pick-box li button').first().click(); check('OS: escolhido, com o saldo na lista', /^Milho \d+/.test(await box.inputValue()), await box.inputValue());
      await o.getByRole('button', { name: 'Outro produto' }).click(); await o.locator('#os-item-1').fill('Ureia 002'); check('OS: segundo produto, e o primeiro continua', (await o.locator('#os-item-0').inputValue()).startsWith('Milho') && (await o.locator('#os-item-1').inputValue()) === 'Ureia 002'); await o.getByRole('button', { name: 'Tirar este produto' }).first().click(); check('OS: tirou o primeiro, e o segundo sobe com o nome certo', (await o.locator('#os-item-0').inputValue()) === 'Ureia 002', await o.locator('#os-item-0').inputValue()); await o.context().close();
      const f = await open('editor', { phone: true, extra: { route } }); await f.locator('nav button', { hasText: 'Mais' }).click(); await f.locator('button', { hasText: 'Estoque' }).first().click(); await f.locator('.fs-list tbody tr').first().waitFor(); await f.foto('planilha-celular'); await f.locator('.fs-list .fs-open').first().click(); check('no celular: a ficha abre com as ações', /Entrada/.test(await text(f, 'dialog[open]:not(.solo-page)'))); await f.foto('planilha-celular-ficha'); await f.context().close();
    },
    claro: async () => {
      const CAT = ['Defensivo', 'Adubo e corretivo', 'Semente e muda', 'Peça e outros'], many = Array.from({ length: 300 }, (_, i) => ({ id: uid(5000 + i), nome: `${['Glifosato', 'Ureia', 'Milho', 'Filtro', 'Calcário', 'Mancozebe'][i % 6]} ${String(i + 1).padStart(3, '0')}`, categoria: CAT[i % 4], unidade: ['L', 'kg', 'saco', 'un'][i % 4], minimo: i % 5 ? null : 50, saldo: i % 7 ? 10 + i : 0, custo: 5 + (i % 9), ativo: i % 50 !== 49, criado_em: `2026-${String((i % 12) + 1).padStart(2, '0')}-05T12:00:00Z` }));
      const crew = [['João Reis', 'Tratorista', true], ['Pedro Dias', 'Tratorista', true], ['Ana Prado', 'Escritório', false]].map(([nome, cargo, ativo], i) => ({ id: uid(5400 + i), nome, cargo, ativo, tem_salario: i < 2, usuario: null, criado_em: `2026-0${i + 1}-10T12:00:00Z` })), gear = [['maquina', 'Trator', 'John Deere 6125J', 'FR-07', 1240, 12, 3], ['maquina', 'Caminhão', 'Volvo', 'ABC-1D23', null, null, null], ['implemento', 'Grade', 'Grade 16 discos', '', null, null, 4]].map(([classe, tipo, nome, identificacao, horimetro, consumo, largura], i) => ({ id: uid(5500 + i), classe, tipo, nome, identificacao, horimetro, consumo, largura, ativo: true, criado_em: now }));
      const firms = [['Posto Central', 'posto', 'Leme'], ['Laticínio Bom Leite', 'laticinio', 'Araras']].map(([nome, tipo, cidade], i) => ({ id: uid(5600 + i), nome, tipo, cidade, ativo: true, criado_em: now }));
      const route = (at, q) => (q.method() !== 'GET' && !/^rpc\/estoque_(mover|ultimas)$/.test(at) ? undefined : at === 'estoque_itens' ? many : at === 'rpc/estoque_ultimas' ? { [many[1].id]: '2026-12-20', [many[2].id]: '2026-10-02' } : at === 'ordens_funcionarios' ? crew : at === 'ordens_salarios' ? [{ funcionario: crew[0].id, mensal: 2200, horas: 220 }] : at === 'ordens_equipamentos' ? gear : at === 'armazens' ? firms : at === 'armazens_fichas' ? [{ armazem: firms[0].id, documento: '11222333000181', ie: '', contato: 'Marcos', telefone: '19900000000', email: '', endereco: '', observacao: '' }] : at === 'rpc/estoque_mover' ? null : undefined);
      const look = (q) => q.evaluate(() => { const c = (x, k = 'backgroundColor') => { const e = document.querySelector(x); return e ? getComputedStyle(e)[k] : null; }; return { dentro: c('.fs-grid tbody tr:nth-child(3) td:nth-child(3)'), letra: c('.fs-grid tbody tr:nth-child(3) td:nth-child(3)', 'color'), topo: c('.fs-grid thead th'), numero: c('.fs-grid tbody td.n'), aviso: c('.solo-body .warn'), avisoLetra: c('.solo-body .warn', 'color') }; });
      const p = await open('editor', { extra: { route } });
      await menu(p, 'Estoque'); await p.locator('.fs-list tbody tr').first().waitFor(); const dark = await look(p); check('tela escura: o aviso continua marrom e a planilha escura', dark.aviso === 'rgb(107, 47, 19)' && dark.dentro !== 'rgb(255, 255, 255)', JSON.stringify(dark)); await p.foto('claro-escura'); await p.locator('.solo-page button', { hasText: 'Mapa' }).first().click();
      await p.locator('aside label', { hasText: 'Tela clara' }).click(); await sleep(400); await menu(p, 'Estoque'); await p.locator('.fs-list tbody tr').first().waitFor(); const sun = await look(p); check('tela clara: planilha branca, letra preta, margem cinza e aviso amarelo fraco', sun.dentro === 'rgb(255, 255, 255)' && sun.letra === 'rgb(20, 17, 14)' && sun.topo === 'rgb(241, 241, 241)' && sun.numero === 'rgb(241, 241, 241)' && sun.aviso === 'rgb(255, 248, 220)' && sun.avisoLetra === 'rgb(61, 46, 0)', JSON.stringify(sun));
      await p.locator('.fs-list .fs-open').nth(3).click(); await sleep(250); await p.foto('claro-estoque'); await p.locator('.solo-page button', { hasText: 'Mapa' }).first().click();
      await menu(p, 'Histórico de OS'); await p.locator('.blue-folders button', { hasText: 'CA20' }).click(); await sleep(500); const past = await look(p); check('tela clara: histórico de OS igual', past.dentro === 'rgb(255, 255, 255)' && past.topo === 'rgb(241, 241, 241)', JSON.stringify(past)); await p.foto('claro-historico'); await p.context().close();
      const c = await open('editor', { extra: { route } }); await c.locator('aside label', { hasText: 'Tela clara' }).click(); await menu(c, 'Cadastros'); await c.locator('.fs-list tbody tr').first().waitFor(); await c.foto('claro-cadastros'); await c.locator('button', { hasText: 'Mapa' }).first().click(); await menu(c, 'Registro de OS'); await sleep(600); await c.foto('claro-ordens'); await c.context().close();
      const f = await open('editor', { phone: true, extra: { route } }); await f.locator('nav button', { hasText: 'Mais' }).click(); await f.locator('button', { hasText: 'Estoque' }).first().click(); await f.locator('.fs-list tbody tr').first().waitFor(); check('celular: aviso amarelo fraco e planilha branca', await f.evaluate(() => getComputedStyle(document.querySelector('.solo-body .warn')).backgroundColor === 'rgb(255, 248, 220)' && getComputedStyle(document.querySelector('.fs-grid tbody tr:nth-child(3) td:nth-child(3)')).backgroundColor === 'rgb(255, 255, 255)')); await f.foto('claro-celular'); await f.context().close();
    },
    juntos: async () => {
      // outra pessoa gravou a mesma OS enquanto ela estava aberta aqui
      const was = { ...orders.find((o) => o.numero === '246230'), tipo: 'Adubação de cobertura', mudou_em: '2027-01-01T10:00:00+00:00' }, hers = { ...was, area: 6.5, observacao: 'Levar a chave', mudou_em: '2027-01-01T10:05:00+00:00' }, sent = []; let now = was;
      const route = (at, q, u) => { if (at === 'ordens') { if (/id=eq/.test(u.search)) return now; return [was]; } if (/^rpc\/ordem_(salvar|programar)$/.test(at)) { const b = q.postDataJSON(); sent.push(b); return b.p.visto === now.mudou_em ? '246230' : 'MUDOU'; } if (at === 'ordens_funcionarios') return [{ id: uid(90), nome: 'João Reis', cargo: '', usuario: id, ativo: true, tem_salario: true }]; if (at === 'ordens_equipamentos') return [{ id: uid(91), classe: 'maquina', tipo: 'Trator', nome: 'Trator azul', identificacao: '', consumo: 12, horimetro: 150, largura: 12, ativo: true }]; if (at === 'rpc/servico_operadores') return [{ id, nome: 'João Reis' }]; return undefined; };
      const p = await open('editor', { extra: { route } }), area = p.locator('.os-form label', { hasText: 'Área trabalhada' }).locator('input'), save = () => p.locator('.os-form > .row button.primary').click(); await p.route(/rpc\/ordem_(salvar|programar)/, async (r) => { const b = r.request().postDataJSON(); if (r.request().method() === 'OPTIONS' || b.p.visto === now.mudou_em) return r.fallback(); sent.push(b); return r.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }, body: JSON.stringify({ code: 'P0001', message: 'OS_MUDOU' }) }); });
      const edit = async () => { await menu(p, 'Registro de OS'); await p.locator('.os-sheet tbody tr').first().waitFor(); const row = p.locator('.os-sheet tbody tr', { hasText: '246230' }), fix = row.locator('button', { hasText: 'Corrigir' }); if (await fix.count()) await fix.click(); else { await row.locator('button', { hasText: 'Mais' }).click(); await p.locator('button', { hasText: 'Corrigir' }).last().click(); } await p.locator('.os-form').waitFor(); };
      await edit(); await area.fill('5'); now = hers; await save(); await p.locator('.clash').waitFor(); const t = await text(p, 'dialog[open]:not(.solo-page)'); check('duas pessoas na OS: avisa, junta e pergunta', /Outra pessoa mudou esta OS/.test(t) && /Observação Levar a chave/.test(t) && /O seu ?5 ha/.test(t) && /Da outra pessoa ?6,5 ha/.test(t), t); await p.foto('os-juntos');
      await p.locator('.clash button', { hasText: 'Da outra pessoa' }).click(); await p.locator('button', { hasText: 'Juntar e conferir' }).click(); check('duas pessoas na OS: a escolha e o que veio da outra entram no formulário', (await area.inputValue()) === '6,5' && (await p.locator('.os-form textarea').first().inputValue()) === 'Levar a chave' && /Juntei as mudanças/.test(await text(p, '.os-form'))); await save(); await sleep(700); const last = sent.at(-1); check('duas pessoas na OS: grava com as duas', last.p.area === 6.5 && last.p.observacao === 'Levar a chave' && last.p.visto === hers.mudou_em, JSON.stringify(last.p)); await p.context().close();
    },
    tonel: async () => {
      const F = uid(5700), made = []; let firms = []; const route = (at, q) => { const body = q.method() !== 'GET' ? q.postDataJSON?.() : null; return at === 'armazens' ? firms : at === 'armazens_fichas' ? [] : at === 'rpc/empresa_salvar' ? ((firms = [{ id: body.p_id, nome: body.p.nome, cidade: '', ativo: true, tipo: body.p.tipo }]), null) : at === 'toneis' ? (q.method() === 'GET' ? made : (made.push(...[body].flat().map((t) => ({ entrou: 0, saiu: 0, liberados: null, entram: null, criado_em: now, ...t }))), [])) : at === 'rpc/tonel_origens' ? firms.map((x) => ({ tipo: 'empresa', id: x.id, nome: x.nome, dica: '' })) : undefined; };
      const p = await open('editor', { extra: { route } }), d = p.locator('dialog[open]').last(); await menu(p, 'Silos e tonéis'); await p.getByRole('button', { name: 'Adicionar' }).click(); await p.locator('.tank-kinds button', { hasText: 'Diesel' }).click();
      check('tonel: sem empresa, só dá para cadastrar a empresa', /Nenhuma empresa cadastrada ainda/.test(await text(p, '.partner')) && !(await p.locator('#tank-name').count()) && !(await p.locator('.partner-own').count()) && !(await p.locator('.tank-form button.primary', { hasText: 'Salvar' }).count()), await text(p, '.partner')); await p.foto('tonel-sem-empresa');
      await p.locator('.partner-none button').click(); await p.locator('.firm-form input[name=nome]').fill('Posto Central'); await p.locator('#firm-doc').fill('11.222.333/0001-81'); await p.locator('.firm-form button.primary').click(); await p.locator('#tank-name').waitFor();
      check('tonel: cadastrou a empresa, ela já vem escolhida e o resto aparece', (await p.locator('#tank-firm').inputValue()) === 'Posto Central'); await p.locator('#tank-name').fill('Tanque 1'); await p.locator('#tank-cap').fill('5000'); await p.locator('#tank-now').fill('800'); await p.locator('#tank-first-price').fill('6,10'); await p.foto('tonel-diesel'); await d.locator('.tank-form button.primary').last().click(); await sleep(700);
      const first = p.db.calls.filter((c) => c.at === 'rpc/tonel_mover').at(-1)?.body; check('tonel: nasce ligado à empresa, e a primeira compra é dela', made[0]?.armazem === firms[0].id && made[0].proprio === false && first?.p_armazem === firms[0].id && first.p_preco === 6.1, JSON.stringify([made[0], first]));
      await p.locator('.silos button, .silos .silo').first().click(); await sleep(600); check('tonel aberto: diz de quem vem, e a entrada já traz a empresa', /Vem de Posto Central/.test(await text(p, '.tank-top')) && (await p.locator('#in-from').inputValue()) === 'Posto Central', await text(p, '.tank-top')); await p.foto('tonel-aberto'); await p.locator('.solo-page button', { hasText: 'Todos' }).first().click();
      await p.getByRole('button', { name: 'Adicionar' }).click(); await p.locator('.tank-kinds button', { hasText: 'Ração' }).click(); check('ração: empresa ou produção própria', /De uma empresa/.test(await text(p, '.partner')) && /Produção própria/.test(await text(p, '.partner')) && !(await p.locator('#tank-name').count())); await p.locator('.partner-own button', { hasText: 'Produção própria' }).click(); check('ração: as duas escolhas lado a lado, sem espremer', await p.evaluate(() => { const f = document.querySelector('.partner').getBoundingClientRect(), l = [...document.querySelectorAll('.partner-own button')].map((x) => x.getBoundingClientRect()); return l.every((x) => x.width > 140 && x.left >= f.left && x.right <= f.right + 1); })); await p.locator('#tank-name').fill('Ração da casa'); await p.locator('#tank-cap').fill('3000'); await p.foto('tonel-propria'); await d.locator('.tank-form button.primary').last().click(); await sleep(600); check('ração própria: sem empresa, marcada como da fazenda', made[1]?.armazem === null && made[1].proprio === true, JSON.stringify(made[1])); void F; await p.context().close();
    },
    copia: async () => {
      const st = { calls: [], moved: true }, p = await open('editor'); await vault(p, st);
      await p.getByRole('button', { name: 'Arquivo' }).click(); await p.foto('copia-menu');
      await p.getByRole('button', { name: 'Guardar cópia completa da fazenda' }).click(); await p.locator('dialog[open]', { hasText: 'Nenhuma cópia foi guardada ainda' }).waitFor(); await p.foto('copia-1');
      const [got] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Baixar a cópia' }).click()]), file = await got.path(), bytes = fs.readFileSync(file);
      check('cópia: nome com a fazenda e o dia', got.suggestedFilename() === 'copia-fazenda-sao-joao-2026-12-31.zip', got.suggestedFilename());
      check('cópia: lançaram no meio, começa de novo sozinha', st.calls.filter(([a]) => a === 'backup_abrir').length === 2);
      await p.locator('dialog[open]', { hasText: 'Cópia pronta' }).waitFor(); await p.foto('copia-2');
      const names = (() => { const out = []; let at = bytes.readUInt32LE(bytes.length - 6); for (let k = bytes.readUInt16LE(bytes.length - 12); k > 0; k--) { const len = bytes.readUInt16LE(at + 28); out.push(bytes.subarray(at + 46, at + 46 + len).toString()); at += 46 + len; } return out; })();
      check('cópia: leva planilha, mapa, laudo, foto e a parte do sistema', ['LEIA-ME.txt', 'Planilhas/Fazenda.xlsx', 'Mapa/talhoes.kml', 'Laudos/laudo no 1.pdf', 'sistema/dados/maps_items-0.json', 'sistema/capa.json'].every((x) => names.includes(x) || (x.startsWith('Laudos') && names.some((y) => y.startsWith('Laudos/')))) && names.some((x) => /^Anotacoes\/.*\.jpg$/.test(x)), names.join());
      if (FOTOS) fs.copyFileSync(file, path.join(FOTOS, 'copia.zip'));
      await p.locator('dialog[open] .primary').click(); await p.context().close();
      const o = await open('visitante', { phone: true }); check('visitante não vê cópia', !/cópia completa/i.test(await text(o, 'body'))); await o.context().close();
      const boss = await open('adm'); await menu(boss, 'Guardar cópia completa'); check('a chefia também guarda a cópia', /Um arquivo só/.test(await text(boss, 'dialog[open]'))); await boss.context().close();
      // a volta, na ficha do cliente
      const firm = { codigo: 'zz', nome: 'Fazenda São João', responsavel: '', cnpj: '', proprietario: 'Rui', telefone: '', email: '', endereco: '', cidade: '', uf: 'SP', observacoes: '', ativa: true, excluida: false, excluir_em: null, criada_em: now, teste_ate: null, jeito: 'lista', setor: 'completo' };
      const d = await open('editor', { map: false, extra: { route: (at) => (at === 'empresas' ? [firm] : undefined), user: { id, empresa: 'syncronag', empresaNome: 'Syncronag', papel: 'SUPORTE', funcao: 'DEV', plugins: [], editaMapa: false, nome: 'Dono' } } }); await vault(d, st);
      await d.locator('.cl-row .cl-name').first().click(); await d.locator('.support .tabs button', { hasText: 'Sistema' }).click(); await d.locator('.cl-backup').scrollIntoViewIfNeeded(); await d.foto('copia-ficha');
      await d.locator('.cl-backup input[type=file]').setInputFiles({ name: 'copia.zip', mimeType: 'application/zip', buffer: bytes }); await d.locator('dialog[open]', { hasText: 'Restaurar em' }).waitFor(); await d.foto('copia-ensaio');
      check('volta: mostra o que falta antes de mudar qualquer coisa', /Mapa e safras 24 2/.test(await text(d, 'dialog[open]')) && /nada falta/.test(await text(d, 'dialog[open]')) && !st.calls.some(([a, b]) => a === 'restaurar_aplicar' && !b.p_ensaio), await text(d, 'dialog[open]'));
      await d.locator('dialog[open]').getByRole('button', { name: 'Restaurar', exact: true }).click(); await d.locator('dialog[open]', { hasText: 'Cópia restaurada' }).waitFor(); await d.foto('copia-volta');
      check('volta: PDF e foto chegam como saíram', st.files?.length === 2 && st.files.some((f) => f.p_dados === Buffer.from('%PDF-1.4 teste').toString('base64')) && st.files.some((f) => f.p_dados === 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='), JSON.stringify(st.files));
      await d.locator('dialog[open] .primary').click();
      const bad = Buffer.from(bytes), i = bad.indexOf('sistema/dados/maps_items-0.json'); bad[i + 60] ^= 255;
      for (const [name, b] of [['estragado', bad], ['outro', Buffer.from('nada')]]) { await d.locator('.cl-backup input[type=file]').setInputFiles({ name: `${name}.zip`, mimeType: 'application/zip', buffer: b }); await d.locator('.cl-backup .warn').waitFor(); check(`volta: arquivo ${name} não entra`, /não é uma cópia completa|alterado/.test(await text(d, '.cl-backup .warn')) && !(await d.locator('dialog[open]').count()), await text(d, '.cl-backup')); }
      await d.context().close();
    },
    pasta: async () => {
      const p = await open('adm');
      await menu(p, 'Ordens de serviço');
      const page = p.locator('dialog[open]');
      await page.locator('.blue-folders button').first().waitFor();
      check('ordens: só pastas e busca', (await page.locator('.tabs').count()) === 0 && (await page.locator('#os-search').count()) === 1 && (await page.locator('.blue-folders button').count()) >= 4);
      await p.foto('ordens');
      await page.locator('#os-search').fill('246213');
      check('busca acha pelo número da OS', /246213/.test(await text(p, '.os-found')));
      await page.locator('#os-search').fill('ca20');
      check('busca acha pelo talhão', (await page.locator('.blue-folders button').count()) === 1);
      await page.locator('.blue-folders button').first().click();
      await p.locator('.fs-grid tbody tr').first().waitFor();
      check('pasta: uma linha por registro, com o solo', (await p.locator('.fs-grid tbody tr').count()) === 6, `${await p.locator('.fs-grid tbody tr').count()}`);
      check('pasta: total embaixo', /6 linhas/.test(await text(p, '.fs-grid tfoot')));
      const tabs = (await text(p, '.fs-tabs')).replace(/([a-z])(\d)/g, '$1 $2'); for (const x of ['Tudo 6', 'Ordens 5', 'Mapas 4', 'Custos', 'Solo 1']) check(`pasta: aba ${x}`, tabs.includes(x), tabs);
      await p.locator('.fs-grid tbody tr', { hasText: '246213' }).click();
      await p.locator('.fs-side .os-sketch').waitFor();
      check('clicou na linha: mapa e quanto falta', /Pintado, 68%/.test(await text(p, '.fs-side')) && /Falta, 32%/.test(await text(p, '.fs-side')), await text(p, '.fs-side'));
      await p.foto('pasta-tudo');
      await p.locator('.fs-switch button', { hasText: 'Trajeto' }).click();
      check('troca para o trajeto', (await p.locator('.fs-side .os-sketch circle').count()) >= 2);
      await p.locator('.fs-filter select').selectOption('Pulverização');
      check('filtro por serviço', (await p.locator('.fs-grid tbody tr').count()) === 2);
      const [file] = await Promise.all([p.waitForEvent('download'), p.locator('.excel').click()]), csv = fs.readFileSync(await file.path(), 'utf8');
      check('baixa no Excel o que está filtrado', csv.startsWith('\ufeff') && csv.split('\r\n').length === 3 && /246213/.test(csv), csv.slice(0, 200));
      await p.locator('.fs-tabs button', { hasText: 'Mapas' }).click();
      await p.locator('.fs-maps .os-sketch').nth(3).waitFor();
      await p.foto('pasta-mapas');
      await p.locator('.fs-tabs button', { hasText: 'Custos' }).click();
      check('custos mês a mês', /Mão de obra/.test(await text(p, '.fs-costs')) && /Total/.test(await text(p, '.fs-costs')));
      await p.foto('pasta-custos');
    },
    escritorio: async () => {
      const p = await open('editor');
      await menu(p, 'Histórico de OS');
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click();
      check('Escritório também vê custo na pasta', /Custo/.test(await text(p, '.fs-grid thead')));
      await p.locator('.fs-grid tbody tr', { hasText: '246211' }).click();
      check('Escritório pede para apagar com o botão escrito', await p.locator('.fs-side button', { hasText: 'Apagar esta OS' }).isVisible());
      await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    },
    conta: async () => {
      for (const role of ['editor', 'adm', 'operador']) {
        const p = await open(role, { phone: true });
        await p.click('.op-who');
        const t = await text(p, 'dialog[open]');
        check(`${role}: tocar no nome abre a mesma janela`, ['Trocar fazenda ou safra', 'Mudar nome ou usuário', 'Trocar senha', 'Esqueci a senha atual', 'Notificações', 'Sair'].every((x) => t.includes(x)), t);
        await p.locator('dialog[open] .where').click();
        await p.locator('dialog[open] button', { hasText: 'Sítio Novo' }).click();
        check(`${role}: troca de fazenda`, /Sítio Novo/.test(await text(p, '.op-who')));
        if (role === 'editor') { check('Escritório: televisão verde no lugar da prancheta', (await p.locator('.live-tv').count()) === 1); await p.foto('celular-escritorio'); }
        await p.context().close();
      }
      const p = await open('editor');
      await p.click('.burger'); await p.locator('.side-name').click();
      check('no computador, o nome abre a mesma janela', /Trocar fazenda ou safra/.test(await text(p, 'dialog[open]')));
      await p.foto('conta-computador');
    },
    planilha: async () => {
      const p = await open('adm', { phone: true });
      await p.locator('.op-nav button', { hasText: 'Ordens' }).click();
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click();
      await p.locator('.fs-grid tbody tr').first().waitFor();
      const left = await p.evaluate(() => { const g = document.querySelector('.fs-grid'); g.scrollLeft = 400; const c = g.querySelector('tbody .k-what').getBoundingClientRect(); return Math.round(c.left - g.getBoundingClientRect().left); });
      check('celular: "O que foi" fica parado ao arrastar', left === 0, `${left}`);
      await p.foto('celular-pasta');
      await p.locator('.fs-grid tbody tr', { hasText: '246213' }).first().click();
      await p.locator('dialog[open] .os-sketch').waitFor();
      check('celular: tocou na linha, abre o mapa pintado', /Pintado, 68%/.test(await text(p, 'dialog[open] .fs-map')));
      await p.foto('celular-linha');
    },
    desfazer: async () => {
      const p = await open('editor'), pick = async (n) => { await menu(p, 'Talhões e áreas'); await p.locator('.map-lists .list button', { hasText: n }).first().click(); };
      await pick('CA20');
      await p.locator('aside label', { hasText: 'Cultura' }).locator('select').selectOption('c2');
      await p.locator('.tools button', { hasText: 'Desfazer' }).click();
      check('desfazer diz o que voltou', /Desfeito: Cultura do talhão CA20\. Voltou para Café/.test(await text(p, '.toast')), await text(p, '.toast'));
      await p.locator('.toast button', { hasText: 'Refazer' }).click();
      check('refazer devolve', /Refeito: Cultura do talhão CA20/.test(await text(p, '.toast')));
      await sleep(1700);
      await p.reload();
      await p.locator('.map-canvas canvas').first().waitFor();
      check('depois de recarregar, continua podendo desfazer', await p.locator('.tools button', { hasText: 'Desfazer' }).isEnabled());
      const b = await p.locator('.tools button', { hasText: 'Desfazer' }).boundingBox();
      await p.mouse.move(b.x + 20, b.y + 10); await p.mouse.down(); await p.locator('.steps').waitFor({ timeout: 5000 }).catch(() => {}); await p.mouse.up();
      check('segurando, mostra as últimas', /1\. Cultura do talhão CA20/.test(await text(p, 'dialog[open]')));
      await p.foto('desfazer');
      await p.locator('.steps button').first().click();
      await pick('CA20');
      check('voltou para Café', (await p.locator('aside label', { hasText: 'Cultura' }).locator('select').inputValue()) === 'c1');
      await p.click('.tools >> text=Desenhar');
      const m = await p.locator('.map-canvas').boundingBox(), at = (x, y) => p.mouse.click(m.x + x, m.y + y);
      for (const [x, y] of [[300, 90], [460, 90], [460, 190]]) { await at(x, y); await sleep(400); }
      await p.foto('ponto');
      await p.locator('.tools button', { hasText: 'Desfazer' }).click();
      check('desenhando, desfaz o ponto', await p.locator('.help button', { hasText: 'Salvar talhão' }).isDisabled());
      await p.locator('.tools button', { hasText: 'Refazer' }).click();
      check('e refaz o ponto', await p.locator('.help button', { hasText: 'Salvar talhão' }).isEnabled());
      await p.locator('.help button', { hasText: 'Cancelar' }).click();
    },
    arquivar: async () => {
      const p = await open('editor');
      await menu(p, 'Talhões e áreas'); await p.locator('.map-lists .list button', { hasText: 'CA20' }).first().click();
      await p.locator('aside button.danger', { hasText: /excluir/i }).click();
      check('com histórico, a pergunta é arquivar', /Arquivar o talhão CA20/.test(await text(p, 'dialog[open]')) && /5 ordens de serviço/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]'));
      await p.foto('arquivar');
      await p.locator('dialog[open] button', { hasText: /^Arquivar$/ }).click();
      check('sai do mapa, e o lado do computador fica limpo', /em 3 talhões/.test(await text(p, 'aside')) && !/Arquivados|Especiais/.test(await text(p, 'aside')), await text(p, 'aside'));
      await menu(p, 'Talhões e áreas'); check('Arquivados fica em Talhões e áreas', /Arquivados/.test(await text(p, '.map-lists')) && /CA20/.test(await text(p, '.kept-list')), await text(p, '.map-lists')); await p.foto('talhoes-e-areas');
      await p.locator('.kept-list button', { hasText: 'Abrir' }).click();
      await p.locator('.fs-grid tbody tr').first().waitFor();
      check('a pasta do arquivado continua com tudo', /Talhão CA20/.test(await text(p, '.fs-head')) && (await p.locator('.fs-grid tbody tr').count()) === 6);
      await p.locator('dialog[open] header button').first().click();
      await p.setInputFiles('input[type=file]', { name: 'x.geojson', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'CA20' }, geometry: box(0.0001, 0) }, { type: 'Feature', properties: { name: '2' }, geometry: box(0.0033, 0) }, { type: 'Feature', properties: { name: '9' }, geometry: box(0.0066, 0) }] })) });
      await p.locator('.import-list').waitFor();
      check('importar o que já existe pergunta antes', /2 talhões do arquivo já existem/.test(await text(p, 'dialog[open]')) && /Outro talhão do arquivo é novo/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]'));
      await p.foto('importar');
      await p.locator('dialog[open] button.primary', { hasText: 'Importar' }).click();
      check('atualizou o contorno sem dobrar', /1 talhão novo e 2 contornos atualizados/.test(await text(p, '.toast')) && /em 5 talhões/.test(await text(p, 'aside')), await text(p, '.toast'));
      await menu(p, 'Talhões e áreas'); check('o arquivado voltou com o número dele', !/Arquivados/.test(await text(p, '.map-lists')) && /CA20/.test(await text(p, '.map-lists'))); await p.keyboard.press('Escape'); await p.locator('.map-lists').waitFor({ state: 'detached' });
      if (!(await p.locator('.map-lists').count())) await menu(p, 'Talhões e áreas'); await p.locator('.map-lists .list button', { hasText: /^9/ }).first().click();
      await p.locator('aside button.danger', { hasText: /excluir/i }).click();
      check('sem histórico, pode excluir', /Excluir o talhão 9/.test(await text(p, 'dialog[open]')));
      await p.locator('dialog[open] button', { hasText: 'Cancelar' }).click();
      for (let i = 0; i < 40 && !p.db.items.some((x) => x.kind === 'fields' && x.data.number === '9'); i++) await sleep(250);
      const sent = p.db.items.filter((i) => i.kind === 'fields');
      check('o servidor recebeu o mesmo talhão, com o desenho novo', sent.filter((i) => i.data.number === 'CA20' && !i.deleted).length === 1 && sent.find((i) => i.id === 't1').data.geometry.coordinates[0][0][0] > X, JSON.stringify(sent.map((i) => [i.id, i.data.number, i.deleted])));
    },
    especiais: async () => {
      const p = await open('editor');
      await p.click('.tools >> text=Especiais');
      const names = await p.locator('.picker li').allInnerTexts();
      check('Especiais abre nas áreas, com a divisa primeiro', /Divisa da propriedade/.test(names[0]) && names.length === 6, names.join());
      check('área especial fica à esquerda', /^Uma área especial/.test((await text(p, '.picker .switch')).trim()));
      await p.foto('especiais');
      await p.locator('.picker .switch button', { hasText: 'Um ponto' }).click();
      check('ponto não oferece divisa', !/Divisa/.test(await text(p, '.picker ul')) && /Sede/.test(await text(p, '.picker ul')));
      await p.locator('.picker .switch button').first().click();
      await p.locator('.picker li button', { hasText: 'Divisa' }).click();
      await p.setInputFiles('dialog[open] input[type=file]', { name: 'car.kml', mimeType: 'text/xml', buffer: Buffer.from(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document>${[['Reserva legal', box(0, 0)], ['Área do imóvel', box(-0.0008, -0.0008, 0.0082, 0.0074)]].map(([n, g]) => `<Placemark><name>${n}</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${g.coordinates[0].map((c) => c.join(',')).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`).join('')}</Document></kml>`) });
      await p.locator('.edge-pick').first().waitFor();
      check('arquivo com mais de um contorno pergunta, com a maior primeiro', /Qual destas é a divisa/.test(await text(p, 'dialog[open]')) && /Área do imóvel\s*Parece esta/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]'));
      await p.locator('.edge-pick').first().click();
      check('confere antes de salvar', /É esta a divisa/.test(await text(p, 'dialog[open]')) && (await p.locator('.edge-view').count()) === 1);
      await p.foto('divisa-conferir');
      await p.locator('dialog[open] button', { hasText: 'Salvar divisa' }).click();
      await sleep(1500);
      await menu(p, 'Talhões e áreas');
      check('a divisa não vira talhão nem soma área', /34,7 ha em 4 talhões/.test(await text(p, 'aside')) && /Divisa da propriedade/.test(await text(p, '.spots')) && !/ha/.test(await text(p, '.spots')), await text(p, '.spots'));
      await p.keyboard.press('Escape'); await p.locator('.map-lists').waitFor({ state: 'detached' });
      await p.foto('divisa-mapa');
      const m = await p.locator('.map-canvas').boundingBox();
      await p.mouse.click(m.x + m.width * 0.42, m.y + m.height * 0.36);
      await sleep(300);
      check('o clique passa para o talhão', /Talhão CA20/.test(await text(p, 'aside h2')), await text(p, 'aside h2'));
    },
    largura: async () => {
      const p = await open('editor');
      await sleep(900);
      const m = await p.locator('.map-canvas').boundingBox();
      // a linha de cima corre logo acima dos talhões
for (let turn = 0; turn < 3 && !(await p.locator('.road-form').count()); turn++) { await sleep(700); await p.click('.tools >> text=Enquadrar'); await sleep(1300); for (let y = 66; y < 130 && !(await p.locator('.road-form').count()); y += 8) { await p.mouse.click(m.x + m.width * 0.3, m.y + y); await sleep(420); } }
      check('tocar na linha abre a largura', (await p.locator('.road-form').count()) === 1 && /a linha inteira/.test(await text(p, '.road-form')));
      check('começa em 4 metros', (await p.locator('.road-width input').inputValue()) === '4');
      await p.foto('largura');
      await p.locator('.road-width input').fill('0');
      check('largura impossível não salva', await p.locator('.road-form button.primary').isDisabled());
      await p.locator('.road-width input').fill('6,5');
      await p.locator('.road-form button.primary').click();
      check('salvou só esta linha', /Esta estrada: 6,5 m/.test(await text(p, '.toast')));
      for (let i = 0; i < 40 && !p.db.calls.some((c) => JSON.stringify(c.body ?? '').includes('larguras')); i++) await sleep(250);
      const f = p.db.items.find((i) => i.kind === 'farms' && i.id === 'f1') ?? {}, sent = p.db.calls.filter((c) => JSON.stringify(c.body ?? '').includes('larguras'));
      check('o servidor recebeu a largura', sent.length > 0 && JSON.stringify(sent[0].body).includes('6.5'), JSON.stringify(f).slice(0, 200));
      // só a linha vermelha no mapa: a largura continua guardada
      for (let turn = 0; turn < 3 && !(await p.locator('.road-form').count()); turn++) { await sleep(700); await p.click('.tools >> text=Enquadrar'); await sleep(1300); for (let y = 66; y < 130 && !(await p.locator('.road-form').count()); y += 8) { await p.mouse.click(m.x + m.width * 0.3, m.y + y); await sleep(420); } }
      await p.locator('.road-form [role=radio]', { hasText: 'Só a linha' }).click(); check('estrada: explica que os metros continuam', /6,5 metros continuam valendo/.test(await text(p, '.road-form'))); await p.foto('largura-so-linha');
      await p.locator('.road-form button.primary').click(); check('estrada: avisa que ficou só a linha', /6,5 m, só a linha vermelha/.test(await text(p, '.toast')), await text(p, '.toast')); await sleep(900); await p.foto('estrada-so-linha');
      const thin = () => p.db.calls.filter((c) => /"soLinhas":\{[^}]*true/.test(JSON.stringify(c.body ?? ''))); for (let i = 0; i < 40 && !thin().length; i++) await sleep(250); check('estrada: servidor recebeu a escolha com a largura', thin().length > 0 && JSON.stringify(thin()[0].body).includes('6.5')); await p.waitForFunction(() => /Sincronizado/.test(document.querySelector('header')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {}); check('estrada: sincroniza sem falha', /Sincronizado/.test(await text(p, 'header')), await text(p, 'header'));
    },
    aovivo: async () => {
      const live = (role) => ({ phone: true, extra: { route: (at, q, u) => (at === 'servicos' && !/contorno/.test(u.search) ? ['t1', 't4'].map((campo, k) => ({ ...services[k], id: uid(k + 40), campo, status: 'andando', feito: 40 + k * 20, fim_em: null, inicio_em: now, mudou_em: now, ordem: null })) : undefined) } });
      for (const role of ['editor', 'adm']) {
        const p = await open(role, live(role));
        await p.evaluate(() => localStorage.setItem('syncronag-maps:modo-sol-campo', 'false'));
        await p.reload();
        await p.locator('.map-canvas canvas').first().waitFor(); await sleep(900);
        if (role === 'editor') { check('televisão mostra quantas máquinas', /2/.test(await text(p, '.live-tv'))); await p.click('.live-tv'); } else await p.click('.op-go');
        await p.locator('.live-bar').waitFor();
        await p.foto(`aovivo-${role}`);
        check(`${role}: barra do ao vivo com as duas máquinas`, /CA20/.test(await text(p, '.live-bar')) && /4/.test(await text(p, '.live-bar')));
        await p.context().close();
      }
    },
    conferir: async () => {
      const day = (n) => new Date(Date.now() + n * 864e5 - 3 * 36e5).toISOString().slice(0, 10), base = orders.at(-1), mk = (k, tipo, campo, data, x = {}) => ({ ...base, id: uid(60 + k), numero: `2463${10 + k}`, tipo, campo, data, prioridade: (k % 3) + 1, ...x });
      const list = [mk(0, 'Gradagem', 't1', day(-1)), mk(1, 'Pulverização', 't2', day(1), { mudancas: [{ de: day(-1), para: day(0), motivo: 'Chuva', por: 'M', em: 'a' }, { de: day(0), para: day(1), motivo: 'Quebrou', por: 'M', em: 'b' }, { de: day(0), para: day(1), motivo: 'Chuva', por: 'M', em: 'c' }] }), mk(2, 'Roçada', 't3', day(0))];
      const work = [{ ...services[0], id: uid(80), campo: 't1', nome: 'Gradagem', status: 'parado', feito: 92, terminou_em: new Date(Date.now() - 36e5).toISOString(), terminou_por: 'João Reis', ordem: uid(60), fim_em: null }, { ...services[0], id: uid(81), campo: 't2', nome: 'Pulverização', status: 'parado', feito: 40, parou_motivo: 'Chuva', ordem: uid(61), fim_em: null }, { ...services[0], id: uid(82), campo: 't3', nome: 'Roçada', status: 'andando', feito: 12, ordem: uid(62), fim_em: null, mudou_em: now }];
      const extra = { route: (at, q, u) => (at === 'ordens' ? [...list, ...orders.slice(0, 5)] : at === 'servicos' && !/contorno/.test(u.search) ? work : at === 'rpc/ordem_passar' ? '246310' : undefined) }, p = await open('editor', { extra });
      await menu(p, 'Registro de OS');
      const body = () => text(p, 'dialog[open]');
      await p.locator('.os-asked.ready').waitFor();
      check('conferir: quem terminou vem no alto, com os três caminhos', /1 serviço para conferir/.test(await body()) && (await p.locator('.os-asked.ready button').count()) === 3 && /João Reis terminou/.test(await body()), await text(p, '.os-asked.ready'));
      const cells = await text(p, '.os-sheet tbody');
      check('as mesmas palavras na tabela', /Aguardando conferência/.test(cells) && /Parado\s*40%, chuva, mudou de dia 3 vezes/.test(cells) && /Em andamento\s*12%/.test(cells), cells);
      await p.foto('registro');
      await p.locator('.os-asked.ready button', { hasText: 'Passar para outra data' }).click();
      await p.locator('dialog[open] .chips button', { hasText: 'Quebrou' }).click();
      await p.foto('passar');
      await p.locator('dialog[open] button.primary', { hasText: /^Passar$/ }).click();
      await sleep(600);
      const sent = p.db.calls.find((c) => c.at === 'rpc/ordem_passar')?.body;
      check('passar manda o dia e o motivo', sent?.p_dia === day(1) && sent.p_motivo === 'Quebrou' && sent.p_id === uid(60), JSON.stringify(sent));
      await p.locator('.tabs button', { hasText: 'Calendário' }).click(); await p.locator(`.cal-day[data-day="${day(0)}"]`).click();
      check('o dia mostra o que saiu dele', /passou para/.test(await text(p, '.day-win')), await text(p, '.day-win'));
      await p.locator('.day-bar button', { hasText: 'Próximo dia' }).click(); await p.locator('.day-cards button', { hasText: 'Pulverização' }).first().click();
      check('a folha mostra as mudanças de dia', (await p.locator('.paper li', { hasText: /de .* para / }).count()) === 3); await p.locator('.paper-acts button', { hasText: 'Corrigir' }).click();
      await p.locator('.os-form').waitFor();
      check('serviço começado: dá para corrigir, e a pintura continua', /já começou, com 40% feito/.test(await body()) && /Largura de trabalho/.test(await body()));
      await p.foto('corrigir');
    },
    lista: async () => {
      const day = (n) => new Date(Date.now() + n * 864e5 - 3 * 36e5).toISOString().slice(0, 10), base = { ...orders.at(-1), por_dia: true, bracal: true, maquina: null, maquina_nome: '', hor_inicial: null, hor_final: null, area: null, campo: 'local', tipo: 'Outro serviço', ordens_custos: null };
      const mk = (k, observacao, local, x = {}) => ({ ...base, id: uid(200 + k), numero: `2465${10 + k}`, observacao, local, data: day(-1), prioridade: (k % 3) + 1, ...x });
      const list = [mk(0, 'Roçar a sede', 'Sede', { equipe: [{ id: uid(93), nome: 'Carlos Melo' }] }), mk(1, 'Adubar o café', 'Horta', { funcionario: null, funcionario_nome: '' }), mk(2, 'Vaca atolada', 'Curral de baixo', { aberta_por_operador: true }), mk(3, 'Arrumar a cerca', 'Divisa', { aberta: false, data_final: day(0), conferida_por: 'Marcos' })];
      const work = [{ ...services[0], id: uid(210), campo: 'local', local: 'Curral de baixo', nome: 'Vaca atolada', tipo: 'outro', bracal: true, status: 'parado', feito: 100, terminou_em: now, terminou_por: 'João Reis', ordem: uid(202), fim_em: null }];
      const extra = { user: { jeito: 'lista' }, route: (at, q, u) => (at === 'ordens' ? list : at === 'servicos' && !/contorno/.test(u.search) ? work : at === 'rotinas' ? [{ id: 'r1', nome: 'Recolher os ovos', campo: null, local: 'Granja', dias: [0, 1, 2, 3, 4, 5, 6], pessoas: null, prioridade: null, ativa: true, desde: '2026-01-01', ate: null }] : at === 'rpc/servico_operadores' ? [{ id: uid(95), nome: 'João Reis' }, { id: uid(96), nome: 'Carlos Melo' }] : at === 'rpc/ordem_programar' ? '246599' : undefined) };
      for (const role of ['editor', 'adm']) {
        const p = await open(role, { extra }), body = () => text(p, 'dialog[open]');
        check(`${role}: menu da Lista sem falar em OS`, await (async () => { await p.click('.burger'); const m = await text(p, '.side'); await p.keyboard.press('Escape'); await sleep(200); if (await p.locator('.side').isVisible()) await p.mouse.click(1200, 500); return /Novo serviço.*Histórico de trabalho/.test(m) && !/Registro de OS|Histórico de OS|Ordem de serviço/.test(m); })());
        await menu(p, 'Novo serviço');
        await p.locator('.os-asked.ready').waitFor();
        check(`${role}: a Lista não cobra data nem hora`, /Roçar a sede/.test(await body()) && /Quem puder/.test(await body()) && /aberta pelo operador/.test(await body()) && /Recolher os ovos/.test(await body()) && !/Passar para outra data/.test(await body()) && !/atrasado/.test(await body()), (await body()).slice(0, 900));
        if (role === 'editor') await p.foto('lista');
        await p.locator('.tabs button', { hasText: 'Reunião' }).click();
        check(`${role}: reunião de sexta em uma tela`, /Pedido: 3\. Feito: 1\./.test(await body()) && /Não foi feito/.test(await body()) && /Abertas pelos operadores/.test(await body()), (await text(p, '.meeting')).slice(0, 500));
        if (role === 'editor') await p.foto('reuniao');
        await p.locator('button.primary', { hasText: 'Novo serviço' }).click();
        await p.locator('.os-form').waitFor();
        check(`${role}: escrever um serviço sem data, para quem puder`, !(await p.locator('.os-form input[type=date]').count()) && /Quem puder/.test(await body()));
        await p.locator('.os-form .os-link', { hasText: 'Outro lugar' }).click();
        await p.locator('#os-local').fill('Sede');
        await p.locator('.os-hand button', { hasText: 'Outro serviço' }).click();
        await p.locator('.os-form textarea').first().fill('Trocar a lâmpada do galpão');
        await p.locator('.os-form button.primary').click();
        await sleep(700);
        const sent = p.db.calls.find((c) => c.at === 'rpc/ordem_programar')?.body;
        check(`${role}: vai para a lista por dia`, sent?.p.por_dia === true && sent.p.funcionario === null && sent.p_servico.operador === null && sent.p_enviar === true, JSON.stringify(sent));
        await p.context().close();
      }
    },
    ocorrencias: async () => {
      const ago = (h) => new Date(Date.now() - h * 36e5).toISOString(), o = (k, x) => ({ id: uid(300 + k), motivo: 'pneu', gravidade: 'simples', texto: null, parado: true, servico: null, ordem: uid(20), maquina: uid(91), maquina_nome: 'Trator azul', campo: 't1', local: null, pessoa: id, pessoa_nome: 'João Reis', inicio_em: ago(1.33), fim_em: null, fim_por: null, conferida_em: null, conferida_por: null, notas: [], ...x });
      const extra = { route: (at) => (at === 'ocorrencias' ? [o(0), o(1, { motivo: 'quebrou', gravidade: 'seria', maquina_nome: 'Trator verde', inicio_em: ago(5), fim_em: ago(3) }), o(2, { motivo: 'chuva', maquina_nome: '', inicio_em: ago(9), fim_em: ago(7), conferida_em: ago(7) })] : undefined) };
      // sempre no meio da tarde: a noite não conta como hora perdida, e o teste não pode depender da hora em que roda
      const off = 14 - new Date().getUTCHours(), p = await open('editor', { extra, tz: off ? `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}` : 'UTC' });
      check('ocorrência aberta aparece no mapa', /Trator azul, pneu furado/.test(await text(p, '.oc-alert')) && /talhão CA20, há 1h/.test(await text(p, '.oc-alert')), await text(p, '.oc-alert'));
      // passou da meia-noite: diz desde quando, e nunca "há 0 min"
      { const late = 0 - new Date().getUTCHours(), fix = late < -12 ? late + 24 : late, q = await open('editor', { extra, tz: fix ? `Etc/GMT${fix > 0 ? '-' : '+'}${Math.abs(fix)}` : 'UTC' }), said = await text(q, '.oc-alert'); check('ocorrência da noite diz desde quando', /desde ontem, \d+h/.test(said) && !/há 0 min/.test(said), said); await q.foto('ocorrencia-noite'); await q.locator('.oc-alert').click(); const inside = await text(q, 'dialog[open]'); check('lista de ocorrências também', /parado desde ontem, \d+h/.test(inside), inside.slice(0, 400)); await q.foto('ocorrencia-noite-lista'); await q.context().close(); }
      await p.locator('.oc-alert').click();
      const body = await text(p, 'dialog[open]');
      check('página de ocorrências: agora, conferir e horas perdidas', /Agora: 1/.test(body) && /Máquina para conferir/.test(body) && /Por motivo/.test(body) && /Por máquina/.test(body), body.slice(0, 700));
      await p.foto('ocorrencias');
      { const q = await open('editor', { extra }); await q.locator('.oc-alert').click(); await q.locator('.oc-list').first().waitFor(); await q.locator('dialog[open] button', { hasText: 'Mapa' }).first().click(); await sleep(400); check('ocorrência vista: a faixa some do mapa', !(await q.locator('.oc-alert').count())); await q.click('.burger'); check('ocorrência vista: o número some do menu', !/\d/.test(await q.locator('.side button', { hasText: 'Ocorrências' }).first().innerText())); await q.reload(); await q.locator('.burger').waitFor(); await sleep(1500); check('ocorrência vista: não volta ao abrir de novo', !(await q.locator('.oc-alert').count())); await q.context().close(); }
      { const hurt = { route: (at) => (at === 'ocorrencias' ? [o(0, { motivo: 'acidente', gravidade: 'acidente' })] : undefined) }, q = await open('editor', { extra: hurt }); await q.locator('.oc-alert').click(); await q.locator('.oc-list.open button', { hasText: 'Encerrar' }).click(); const go = q.locator('dialog[open] button.primary', { hasText: 'Encerrar' }).last(); check('acidente: o Escritório encerra, dizendo o que foi feito', await go.isDisabled()); await q.locator('dialog[open] textarea').fill('Foi socorrido'); await go.click(); await sleep(400); check('acidente: vai com a observação', q.db.calls.some((c) => c.at === 'rpc/ocorrencia_fechar' && c.body.p_nota === 'Foi socorrido')); await q.context().close(); }
      await p.locator('.oc-list.yellow button', { hasText: 'Marcar como conferida' }).click();
      await p.locator('dialog[open] textarea').fill('Trocou a embreagem');
      await p.locator('dialog[open] button.primary', { hasText: 'Está certa' }).click();
      await sleep(500);
      check('conferir manda a observação', p.db.calls.some((c) => c.at === 'rpc/ocorrencia_conferir' && c.body.p_nota === 'Trocou a embreagem'));
    },
    relatorio: async () => {
      const d0 = Date.UTC(2026, 10, 6, 11) / 1000, trechos = [[d0, d0 + 2940, 2900, 4, 0], [d0 + 7000, d0 + 8080, 1000, 4, 0, 1], [d0 + 9200, d0 + 14000, 4600, 5, 0]];
      const os = orders.find((o) => o.numero === '246212'), bad = { id: uid(7951), motivo: 'acidente', gravidade: 'acidente', texto: null, parado: true, servico: null, ordem: os.id, maquina: null, maquina_nome: 'Cg150', campo: 't1', local: null, pessoa: id, pessoa_nome: 'Kaio Lima', inicio_em: now, fim_em: now, fim_por: 'Maria', conferida_em: null, conferida_por: null, notas: [{ em: now, por: 'Maria', texto: 'Já foi socorrido' }] };
      const route = (at) => (at === 'servicos_tempos' ? [{ folha: id, trechos, minutos: 108 }] : at === 'pinturas_originais' ? [] : at === 'ocorrencias' ? [bad] : at === 'rpc/relatorio_emitir' ? { codigo: 'ABCD-EFGH-JKLM', conteudo: 'x', gerado_em: now } : at === 'rpc/relatorio_selar' ? true : undefined), p = await open('editor', { extra: { route } });
      await menu(p, 'Histórico de OS');
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click();
      await p.locator('.fs-grid tbody tr', { hasText: '246212' }).click();
      await p.locator('.fs-side button', { hasText: 'Imprimir ou PDF' }).click();
      await p.locator('.rep-sheets .work-plan').first().waitFor(); check('relatório: um mapa só, colorido, e a planta junto', (await p.locator('.rep-sheets .work-plan').count()) === 1 && (await p.locator('.rep-planta img').count()) === 1 && !/Sem gravar/.test(await text(p, 'dialog[open]:has(.rep-sheets)'))); await p.locator('.rep-choice label', { hasText: 'Trajeto do trator' }).click(); await sleep(200); check('relatório: o trajeto vai por cima do mesmo mapa', (await p.locator('.rep-sheets .work-plan').count()) === 1 && (await p.locator('.work-plan path[stroke]').count()) > 3);
      check('histórico: a ocorrência aparece na impressão', /Kaio Lima/.test(await text(p, '.rep-order')) && /socorrido/.test(await text(p, '.rep-order')));
      const body = await text(p, 'dialog[open]');
      check('relatório: duas folhas, números e o que não gravou', /Mapa pintado e trajeto/.test(body) && /Planta do talhão/.test(body) && /Tempo andando ?1h48/.test(body) && /Sem gravar: 1h08/.test(body) && /Parado: 19 min/.test(body) && /Precisão média/.test(body), body.slice(0, 900));
      await p.foto('relatorio');
      const down = p.waitForEvent('download').catch(() => null); await p.locator('dialog[open] button', { hasText: 'Baixar PDF' }).click(); const f = await down; if (!f) return check('relatório: PDF', false, (await text(p, 'dialog[open]')).slice(-900)); const bytes = fs.readFileSync(await f.path());
      check('relatório: PDF com a ordem, o mapa com o trajeto e a planta', bytes.length > 20000 && (bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 3, String(bytes.length));
      { const all = [bytes.toString('latin1')]; for (const m of all[0].matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) try { all.push(require('zlib').inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1')); } catch {} const t = all.join('\n'); check('relatório: só a fazenda no papel, sem a marca nem o endereço do sistema', /Emitido em/.test(t) && !/syncronag|github|whatsapp/i.test(t), (t.match(/.{30}(syncronag|github|whatsapp).{30}/i) ?? [''])[0]); }
      if (FOTOS) fs.writeFileSync(path.join(FOTOS, 'relatorio.pdf'), bytes);
      for (const x of ['Ordem de serviço', 'Trajeto do trator', 'Planta do talhão']) await p.locator('.rep-choice label', { hasText: x }).click();
      const again = p.waitForEvent('download').catch(() => null); await p.locator('dialog[open] button', { hasText: 'Baixar PDF' }).click(); const g = fs.readFileSync(await (await again).path());
      check('relatório: só o mapa, uma folha', (g.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 1);
      await p.locator('dialog[open] button', { hasText: 'Mandar para o suporte' }).click();
      await p.locator('dialog[open] textarea').fill('Faixa sem pintar');
      await p.locator('dialog[open] button', { hasText: 'Enviar' }).click();
      await sleep(400);
      check('relatório: vai para o suporte com o recado', p.db.calls.some((c) => c.at === 'rpc/relato_mandar' && c.body.p_texto === 'Faixa sem pintar'));
      await p.locator('dialog[open] button', { hasText: 'Apagar um risco errado' }).click();
      await p.locator('.rep-pick g[style] path').first().dispatchEvent('click');
      await p.foto('relatorio-risco');
      await p.locator('dialog[open] button', { hasText: 'Apagar o risco' }).click();
      await p.locator('dialog[open] button.danger', { hasText: 'Apagar' }).click();
      await sleep(400);
      const c = p.db.calls.find((x) => x.at === 'rpc/pintura_corrigir')?.body;
      check('risco errado: sai da pintura, com o original marcado', c?.p_folhas?.[0]?.fora?.[0] === 0 && c.p_feito === 0, JSON.stringify(c)?.slice(0, 200));
    },
    tv: async () => {
      const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' }), p = await ctx.newPage(), st = { mode: 'ok', bad: [], foto: 'f1', calls: [] };
      p.on('pageerror', (e) => check('TV sem erro na página', false, e.message));
      const face = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', job = services[2];
      await p.routeWebSocket(/realtime/, (w) => w.close());
      await p.route(/arcgis|esri|versao\.json/i, (r) => r.abort());
      await p.route(/supabase\.co/, (r) => {
        const q = r.request(), at = new URL(q.url()).pathname.replace(/.*\/v1\//, ''), head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
        const say = (v) => r.fulfill({ status: 200, headers: { ...head, 'content-type': 'application/json' }, body: JSON.stringify(v) });
        st.calls.push(at);
        if (at === 'rpc/tv_pedir') return say({ segredo: `s${st.calls.length}`, codigo: 'ABC234' });
        if (at === 'rpc/tv_soltar') { st.mode = 'espera'; return say(null); }
        if (at === 'rpc/tv_dados') return say(st.mode === 'parada' ? { estado: 'parada', empresa: 'Fazenda Teste', motivo: 'encerrada', dia: '10/12/2026' } : st.mode === 'espera' ? { estado: 'espera' } : { estado: 'ok', versao: `v${st.mode}`, empresa: 'Fazenda Teste', ajustes: { cenas: ['agenda', 'mapa'], fundo: 'branco', tempo: 20, fotos: true }, itens: items().map((i) => ({ k: `${i.kind}:${i.id}`, d: i.data })), solo: [] });
        if (at === 'rpc/tv_servicos') return say({ estado: 'ok', versao: `x${st.foto}`, ritmo: { [job.id]: { v: 5.2, media: 4.6, m: 2900, min: 49, ha: 3 } }, servicos: [{ id: job.id, campo: 't1', safra: 's1', nome: 'Limpeza', tipo: 'pulverizacao', cultura: null, largura: 16, status: 'andando', feito: 60, contorno: box(0, 0), agora: true, foto: st.foto, pintura: [paint(W, H, 16, 0.6)] }] });
        if (at === 'rpc/tv_foto') return say(face);
        if (at === 'rpc/tv_semana') { const day = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), m = new Date(`${day}T12:00Z`); m.setUTCDate(m.getUTCDate() - ((m.getUTCDay() + 6) % 7)); return say({ estado: 'ok', versao: `w${st.bad.length}`, segunda: m.toISOString().slice(0, 10), ocorrencias: st.bad, rotinas: [], toneis: [], estoque: [], ordens: [{ id: 'o1', campo: 't1', local: null, dia: day, nome: 'Limpeza', prioridade: 1, feita: false, bracal: false, area: 8, andando: true, conferir: false, situacao: 'andando' }, { id: 'o2', campo: 't2', local: null, dia: day, nome: 'Trincha', prioridade: 2, feita: false, bracal: false, area: 8, andando: false, conferir: false, situacao: 'parado' }] }); }
        return say([]);
      });
      const snap = async (n) => { if (FOTOS) { await sleep(1200); await p.screenshot({ path: path.join(FOTOS, `${n}.png`) }); } };
      await p.goto(`${url}?tv`);
      await p.locator('.tv-pace').waitFor({ timeout: 20000 });
      const live = await text(p, '.tv-show aside');
      check('TV: velocidade, média, distância e tempo, sem nome', /5,2 ?km\/h/.test(live) && /4,6/.test(live) && /2,9 ?km/.test(live) && /49 ?min/.test(live) && !/João|R\$/.test(await text(p, '.tv')), live);
      await p.locator('.tv-face').waitFor();
      await snap('tv-vivo');
      st.foto = null;
      await p.waitForFunction(() => !document.querySelector('.tv-face'), null, { timeout: 15000 });
      check('TV: tirou a autorização, a foto some', true);
      st.bad = [{ id: 'b1', motivo: 'pneu', gravidade: 'simples', maquina: 'Trator azul', onde: 'Talhão CA20', campo: 't1', desde: new Date(Date.now() - 80 * 6e4).toISOString() }];
      await p.locator('.tv-trouble').waitFor({ timeout: 40000 });
      check('TV: ocorrência com faixa vermelha e tela própria', /Trator azul, pneu furado, há 1h20/.test(await text(p, 'footer.tv-bad')) && /Pneu furado/.test(await text(p, '.tv-trouble')), await text(p, 'footer'));
      await snap('tv-ocorrencia');
      await p.reload();
      await p.locator('.tv-today').waitFor({ timeout: 70000 });
      check('TV: agora na fazenda em cima da semana', /60%|59%|6\d%/.test(await text(p, '.tv-today')) && /parado/i.test(await text(p, '.tv-today')), await text(p, '.tv-today'));
      await snap('tv-agenda');
      st.mode = 'parada';
      await p.locator('.tv-code').waitFor({ timeout: 15000 });
      check('TV pausada diz o motivo', /encerrada em 10\/12\/2026/.test(await text(p, '.tv-code')));
      await snap('tv-pausada');
      await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
      await p.locator('strong', { hasText: 'ABC 234' }).waitFor();
      check('TV pausada: código novo só com o controle', st.calls.includes('rpc/tv_soltar'));
    },
    contas: async () => {
      const N = uid(600), bills = [['2026-10-09', 'Energia da bomba', 'Escritório', '5521', 312.4], ['2026-11-14', 'Conserto do pulverizador', 'Oficina Central', '887', 680], ['2026-09-05', 'Análise de solo', 'Laboratório', '', 180]].map(([data, descricao, quem, nota, valor], k) => ({ id: uid(610 + k), campo: 't1', fazenda: null, data, descricao, quem, nota, valor, por_nome: 'Marcos Lima' }));
      const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const note = { id: N, campo: 't1', texto: 'Ferrugem no café, mais forte perto da mata.', por: uid(601), por_nome: 'Paulo Reis', criado_em: '2026-12-29T13:15:00Z', mudou_em: now, guardada_em: null, guardada_por: null };
      const route = (at, q) => (at === 'contas' ? bills : at === 'anotacoes' ? [note] : at === 'anotacoes_arquivos' ? (/dados/.test(q.url()) ? { dados: px } : [{ id: uid(602), anotacao: N, tipo: 'foto', ordem: 0, nome: 'a', paginas: null }, { id: uid(603), anotacao: N, tipo: 'pdf', ordem: 9, nome: 'Recomendação CA20.pdf', paginas: 2 }]) : at === 'rpc/anotacoes_prazos' ? [{ id: N, some_em: new Date(Date.now() + 20 * 36e5).toISOString() }] : undefined);
      const p = await open('editor', { extra: { route } });
      await menu(p, 'Histórico de OS');
      check('pasta Fazenda para as contas da fazenda inteira', /Contas da fazenda inteira/.test(await text(p, '.solo-page')));
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click();
      check('contas e anotações entram em Tudo', /Energia da bomba/.test(await text(p, '.fs-grid')) && /Anotação/.test(await text(p, '.fs-grid')));
      await p.locator('.fs-tabs button', { hasText: 'Contas' }).click();
      check('contas com total', /1\.172,40/.test(await text(p, '.accounts tfoot')), await text(p, '.accounts'));
      const row = p.locator('.accounts tr.new');
      await row.getByLabel('Data').fill('15/02/2027'); await row.getByLabel('O que foi').fill('Óleo diesel'); await row.getByLabel('Valor').fill('250,00');
      await row.getByRole('button', { name: 'Lançar' }).click();
      check('conta de diesel avisa antes', /Isto é diesel ou produto/.test(await text(p, 'dialog[open]')) && !p.db.calls.some((c) => c.at === 'rpc/contas_salvar'));
      await p.locator('dialog[open] .choices .primary').click();
      await row.getByLabel('O que foi').fill('Frete do adubo');
      await p.foto('contas');
      await row.getByLabel('Valor').press('Enter'); await sleep(400);
      const one = p.db.calls.find((c) => c.at === 'rpc/contas_salvar')?.body.p[0];
      check('conta digitada na linha, com Enter', one?.valor === 250 && one.data === '2027-02-15' && one.campo === 't1' && one.descricao === 'Frete do adubo', JSON.stringify(one));
      await p.locator('.fs-do button', { hasText: 'Importar do Excel' }).click();
      await p.fill('#paste', ['Data\tDescrição\tFornecedor\tNF\tValor', ...Array.from({ length: 30 }, (_, i) => `${String((i % 28) + 1).padStart(2, '0')}/12/2026\tEnergia ${i}\tCPFL\t${5000 + i}\tR$ 1.000,${String(i).padStart(2, '0')}`), '09/10/2026\tEnergia da bomba\tEscritório\t5521\t312,40', '01/12/2026\tSem valor\tX\t1\t'].join('\n'));
      const im = await text(p, 'dialog.wide');
      check('Excel: 30 linhas certas, a repetida e a incompleta de fora', /30 contas, R\$ ?30\.004,35/.test(im) && /Já está lançada/.test(im) && /1 linha não entra/.test(im) && /Falta valor/.test(im), im.slice(-600));
      await p.foto('importar');
      await p.locator('dialog.wide button.primary', { hasText: 'Salvar 30 contas' }).click(); await sleep(400);
      check('Excel: salva todas de uma vez', p.db.calls.filter((c) => c.at === 'rpc/contas_salvar').at(-1)?.body.p.length === 30);
      await p.locator('.fs-tabs button', { hasText: 'Anotações' }).click();
      await p.locator('.note-photo img').waitFor();
      const c = await text(p, '.note-card');
      check('anotação do visitante: texto, foto, PDF e quando some', /Paulo Reis/.test(c) && /Recomendação CA20\.pdf/.test(c) && /2 páginas/.test(c) && /Some em/.test(c), c);
      await p.foto('anotacao-escritorio');
      await p.locator('.note-card button', { hasText: 'Guardar' }).click(); await sleep(300);
      check('Escritório guarda', p.db.calls.some((x) => x.at === 'rpc/anotacao_guardar' && x.body.p_id === N));
      const a = await open('adm', { extra: { route } });
      await menu(a, 'Ordens de serviço');
      await a.locator('.blue-folders button', { hasText: 'CA20' }).click();
      check('por hectare no alto da pasta', /por hectare/.test(await text(a, '.fs-head')), await text(a, '.fs-head'));
      await a.locator('.fs-tabs button', { hasText: 'Custos' }).click();
      check('custos somam ordens, contas e análises', /Contas/.test(await text(a, '.fs-costs')) && /992,40/.test(await text(a, '.fs-costs')) && /Análises/.test(await text(a, '.fs-costs')) && /Por hectare/.test(await text(a, '.fs-costs')), await text(a, '.fs-costs'));
      await a.foto('custos-mes');
      await a.locator('.fs-tabs button', { hasText: 'Anotações' }).click();
      check('chefia lê, mas não guarda', (await a.locator('.note-card').count()) === 1 && !(await a.locator('.note-card button', { hasText: 'Guardar' }).count()));
    },
    anotacao: async () => {
      const p = await open('visitante', { phone: true, extra: { route: (at, q) => (/anotacao_(salvar|arquivo)/.test(at) ? (at.endsWith('salvar') ? q.postDataJSON().p_id : null) : undefined) } });
      await p.context().setOffline(true);
      await p.locator('.op-go').click();
      await p.locator('.note-form select').selectOption('t1');
      await p.fill('#note-text', 'Ferrugem no café');
      const jpg = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = '#4a8a3a'; g.fillRect(0, 0, 1600, 1200); g.fillStyle = '#8a4a1a'; g.arc(800, 600, 90, 0, 7); g.fill(); return c.toDataURL('image/jpeg').split(',')[1]; });
      await p.locator('.note-form input[type=file]').first().setInputFiles(Array.from({ length: 7 }, (_, i) => ({ name: `f${i}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(jpg, 'base64') })));
      await p.locator('.note-photos img').nth(5).waitFor();
      check('visitante: cabem 6 fotos', /Fotos, 6 de 6/.test(await text(p, '.note-form')) && /Cabem 6 fotos/.test(await text(p, '.note-form')));
      check('visitante: diz quando some', /Some em \d\d\/\d\d, às \d/.test(await text(p, '.note-until')), await text(p, '.note-until'));
      await p.foto('anotacao-visitante');
      await p.locator('.note-send').click(); await sleep(700);
      check('sem sinal: fica guardada e avisa', /1 anotação esperando sinal/.test(await text(p, '.visit')) && !p.db.calls.some((c) => /anotacao/.test(c.at)), await text(p, '.visit'));
      await p.foto('visitante-mapa');
      await p.context().setOffline(false);
      for (let i = 0; i < 40 && p.db.calls.filter((c) => /anotacao_arquivo/.test(c.at)).length < 6; i++) await sleep(250);
      const sent = p.db.calls.filter((c) => /anotacao_/.test(c.at));
      check('voltou o sinal: vão o texto e as 6 fotos, uma vez cada', sent[0]?.at === 'rpc/anotacao_salvar' && sent[0].body.p_texto === 'Ferrugem no café' && new Set(sent.slice(1).map((c) => c.body.p_id)).size === 6 && sent.filter((c) => /arquivo/.test(c.at)).length === 6 && sent[1].body.p_dados.length < 500000, sent.map((c) => c.at).join());
      await sleep(600);
      check('depois de enviar, nada fica esperando', !/esperando/.test(await text(p, '.visit')));
    },
    suporte: async () => {
      const firm = { codigo: 'zz-cli', nome: 'Fazenda Cliente', cnpj: '', proprietario: 'Rui Prado', responsavel: 'Rui Prado', cargo: '', telefone: '19900000000', email: '', endereco: '', cidade: 'Pirassununga', uf: 'SP', observacoes: '', ativa: true, excluida: false, excluir_em: null, criada_em: now, teste_ate: null, adm_edita: false, jeito: 'cronograma' };
      const iso = (d) => new Date(Date.now() + d * 864e5 - 3 * 36e5).toISOString().slice(0, 10), many = Array.from({ length: 99 }, (_, i) => ({ ...firm, codigo: `zz-c${i}`, nome: `Sítio ${String(i).padStart(2, '0')}`, proprietario: `Dono ${i}`, uf: i % 2 ? 'SP' : 'GO' }));
      const card = (empresa, x = {}) => ({ empresa, etapa: '', setor: 'completo', contrato: false, plano: null, porte: null, inicio: null, vale_ate: null, limite: null, prevista: '', segura_ate: null, segura_motivo: null, segura_por: null, assinado_em: null, bloqueia: null, horas: null, usados: 0, veio_por: '', cuida: null, cabecas_ditas: null, passos: {}, area: 0, talhoes: 0, maquinas: 0, cabecas: 0, app: false, dias_uso: 0, ...x });
      const cards = [card('zz-cli', { etapa: 'vencendo', contrato: true, plano: 'anual', porte: 'peq', inicio: iso(-337), vale_ate: iso(28), limite: iso(28), prevista: 'vencendo', assinado_em: iso(-337), bloqueia: true, horas: 24, usados: 580, area: 700, talhoes: 9, dias_uso: 118 }), ...many.map((f, i) => card(f.codigo, i < 3 ? { contrato: true, plano: 'anual', porte: 'peq', etapa: 'tolerancia', limite: iso(-3), vale_ate: iso(-3), inicio: iso(-368) } : {}))];
      const ppl = [['ADM', 'DIRETOR', 'Rui Prado', uid(711), 'zz-cli'], ['EDITOR', 'EDITOR', 'Lia Sá', uid(712), 'zz-cli'], ['SUPORTE', 'DEV', 'Dono do Sistema', uid(720), 'syncronag'], ['SUPORTE', 'SUPORTE', 'Ajudante Um', uid(721), 'syncronag']].map(([papel, funcao, nome, i, empresa]) => ({ id: i, empresa, login: nome.split(' ')[0].toLowerCase(), nome, papel, funcao, ativo: true, excluir_em: null, visto_em: null, versao: null, aplicativo: null, aceitou_em: null, vence_em: null, telefone: papel === 'ADM' ? '19911112222' : null, opera: false, ve_valores: false }));
      const ask = { id: uid(730), empresa: 'zz-cli', descricao: 'Bloquear Fazenda Cliente', motivo: '', por_nome: 'Ajudante Um', em: now, status: 'aberto', respondido_em: null, resposta: '' };
      const sizes = [['peq', 'lavoura', 'Pequeno', 1, 500], ['med', 'lavoura', 'Médio', 2, 1000], ['gado1', 'pecuaria', 'Até 150 cabeças', 1, 150]].map(([codigo, setor, nome, ordem, ate]) => ({ codigo, setor, nome, ordem, ate, maquinas: 5, pessoas: 15, horas_mes: 2 }));
      const deal = { id: uid(740), empresa: 'zz-cli', setor: 'completo', porte: 'peq', plano: 'anual', tabela: 1000, valor: 1000, desconto_motivo: '', forma: 'pix', inicio: iso(-337), vale_ate: iso(28), assinado_em: iso(-337), horas: 24, bloqueia: true, segura_ate: null, cancelado_em: null }, parts = [1, 2].map((n) => ({ id: uid(740 + n), contrato: deal.id, n, vence: n === 1 ? iso(-337) : iso(28), valor: 500, paga_em: n === 1 ? iso(-337) : null, pago_valor: n === 1 ? 500 : null, forma: n === 1 ? 'pix' : null, nota: '', por_nome: n === 1 ? 'Dono do Sistema' : null }));
      const visits = [[42, 25, true, ''], [41, 40, false, 'Erro nosso']].map(([numero, minutos, conta, porque]) => ({ id: uid(750 + numero), numero, empresa: 'zz-cli', como: 'ligacao', em: now, minutos, assunto: conta ? 'Dividir o talhão' : 'Erro no relatório', interna: 'SEGREDO', conta, porque, acordo: '', por_nome: 'Ajudante Um', correcoes: [] }));
      const route = (at, q) => (at === 'rpc/cliente_uso' ? { itens: [{ item: 'gb', uso: 4e6, teto: 2e9 }, { item: 'area', uso: 700, teto: 500 }, { item: 'pessoas', uso: 2, teto: 15 }], tipos: [], definidos: {}, bloqueia: false, excesso: null } : at === 'empresas' ? [firm, ...many, { ...firm, codigo: 'syncronag', nome: 'Syncronag' }] : at === 'perfis' ? ppl : at === 'erros' ? [{ id: 1, empresa: 'zz-cli', mensagem: 'WebGL2 is required to display this map.', onde: 'x', versao: '1.74.0', aplicativo: false, agente: 'Mozilla/5.0 Chrome/159.0 OPR/142.0', vezes: 6, ultimo: now, perfis: { nome: 'Rui Prado' } }] : at === 'autorizacoes' ? [ask] : at === 'rpc/clientes_painel' ? cards : at === 'portes' ? sizes.map((s) => ({ ...s, mes: 100 })) : at === 'rpc/portes_lista' ? sizes : at === 'contratos' ? [deal] : at === 'parcelas' ? parts : at === 'atendimentos' ? visits : at === 'suporte_tarefas' ? [{ id: uid(760), empresa: 'zz-cli', tipo: 'renovacao', texto: 'Ainda não renovou', para: iso(0), responsavel: null, feita_em: null, feita_por: null, por_nome: 'Sistema' }] : at === 'rpc/atendimento_salvar' ? 43 : at === 'rpc/uso_das_empresas' ? [{ empresa: 'zz-cli', ultimo: now }] : at === 'rpc/pessoa_seguranca' ? { precisa: true, ate: null, desde: '2027-01-04T12:00:00Z', aparelhos: [{ agente: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120', visto: now }, { agente: 'SyncronagMapsApp Android', visto: now }] } : at === 'rpc/codigo_prazo' ? { pede: true, tem: true, ate: null, agora: false } : at === 'acessos' ? (q.postDataJSON().acao === 'aviso_grupo' ? { grupo: 'x', quantos: 3 } : {}) : undefined);
      const desk = async (funcao, i, phone = false) => { const p = await open('editor', { map: false, phone, extra: { route, user: { id: i, empresa: 'syncronag', empresaNome: 'Syncronag', papel: 'SUPORTE', funcao, plugins: [], editaMapa: false, nome: ppl.find((x) => x.id === i).nome } } }); await p.locator('.cl-row').first().waitFor(); return p; };
      const d = await desk('DEV', uid(720)), find = (p, n) => p.locator('.cl-row', { hasText: n }), said = (p, at) => p.db.calls.filter((c) => c.at === at).at(-1)?.body;
      await d.locator('.inbox', { hasText: 'pede autorização' }).waitFor();
      check('Desenvolvedor: pedido do ajudante com Autorizar e Negar', (await d.getByRole('button', { name: 'Autorizar' }).count()) === 1 && (await d.getByRole('button', { name: 'Negar' }).count()) === 1);
      const tiles = await text(d, '.cl-central .tiles');
      check('central: cinco números, 25 por página, quem está em atraso primeiro', /100 ativos/.test(tiles) && /1 vencem em 60 dias/.test(tiles) && /3 em atraso/.test(tiles) && (await d.locator('.cl-row').count()) === 25 && /Venceu há 3 dias.*Ligar hoje/.test(await d.locator('.cl-row').first().innerText().then((x) => x.replace(/\s+/g, ' '))), tiles);
      await d.foto('central');
      await d.locator('.cl-central .tiles button', { hasText: 'em atraso' }).click();
      check('número é botão: mostra os 3', (await d.locator('.cl-row').count()) === 3);
      await d.locator('.cl-head input').check(); await d.locator('.cl-foot button', { hasText: 'Avisar os 3 escolhidos' }).click();
      await d.locator('dialog[open] .chips button', { hasText: 'Vencimento' }).click();
      check('aviso de pagamento só para a chefia', await d.locator('dialog[open] select').nth(1).isDisabled());
      await d.foto('aviso-grupo');
      await d.locator('dialog[open] button.primary').click(); check('aviso em grupo mostra quantos vão receber', /3 clientes/.test(await text(d, 'dialog[open] >> nth=-1')));
      await d.locator('dialog[open]').last().getByRole('button', { name: 'Mandar' }).click(); await sleep(300);
      check('aviso em grupo só para os escolhidos', said(d, 'acessos')?.acao === 'aviso_grupo' && said(d, 'acessos').empresas.length === 3 && said(d, 'acessos').para === 'ADM');
      await d.keyboard.press('Escape'); await d.locator('.cl-central .tiles button', { hasText: 'em atraso' }).click();
      await d.getByRole('button', { name: 'Autorizar' }).click(); await sleep(300);
      check('autorizar vai para o servidor', d.db.calls.some((c) => c.body?.acao === 'responder_autorizacao' && c.body.sim === true));
      await d.locator('.lookup input').fill('rui prado cliente'); await find(d, 'Fazenda Cliente').locator('.cl-name').click();
      check('ficha: seis abas', /Cadastro Contatos Sistema Contrato Dinheiro Histórico/.test(await text(d, '.support .tabs')), await text(d, '.support .tabs'));
      check('ficha: mostra o que falta', /CNPJ ou CPF, e-mail da cobrança/.test(await text(d, '.cl-todo')) && /Treinamento feito/.test(await text(d, '.cl-todo')));
      await d.foto('ficha-cadastro');
      const tab = (n) => d.locator('.support .tabs button', { hasText: n }).click();
      await tab('Contrato'); await d.locator('.cl-stages').waitFor();
      check('contrato: etapa, valor e parcelas', /Vencendo/.test(await text(d, '.cl-stages [aria-current]')) && /em 2 vezes/.test(await text(d, '.cl-facts')), await text(d, '.cl-facts'));
      await d.foto('ficha-contrato');
      await d.getByRole('button', { name: 'Renovar' }).click(); await d.foto('contrato-renovar');
      await d.locator('dialog[open] label', { hasText: 'Valor combinado' }).locator('input').fill('900');
      check('desconto pede o motivo', (await d.locator('dialog[open] label', { hasText: 'Motivo do desconto' }).count()) === 1);
      await d.locator('dialog[open] label', { hasText: 'Motivo do desconto' }).locator('input').fill('Primeiro cliente'); await d.locator('dialog[open] label', { hasText: 'Parcelas' }).locator('select').selectOption('3');
      await d.locator('dialog[open] button.primary').click(); await sleep(300);
      const c = said(d, 'rpc/contrato_salvar')?.p; check('renovar: novo contrato, com parcelas que somam o valor', c && c.id !== deal.id && c.inicio === deal.vale_ate && c.parcelas.length === 3 && Math.abs(c.parcelas.reduce((n, x) => n + x.valor, 0) - 900) < 0.001 && c.bloqueia === false, JSON.stringify(c));
      await tab('Dinheiro'); await d.getByRole('button', { name: 'Registrar pagamento' }).click(); await d.foto('pagamento'); await d.locator('dialog[open] button.primary').click(); await sleep(300);
      check('pagamento registrado na parcela certa', said(d, 'rpc/parcela_pagar')?.p_id === parts[1].id && said(d, 'rpc/parcela_pagar').p_valor === 500);
      await tab('Sistema'); await d.locator('.cl-pick').waitFor();
      await d.locator('.cl-limits', { hasText: '700 ha de 500 ha' }).waitFor(); const sys = await text(d, '.support main');
      const clock = d.locator('.work-way', { hasText: 'Horário da fazenda' }); await clock.locator('select').selectOption('America/Cuiaba'); await sleep(500); check('suporte troca o horário da fazenda', d.db.calls.some((c) => c.at === 'rpc/definir_fuso' && c.body.p_fuso === 'America/Cuiaba'), JSON.stringify(d.db.calls.slice(-3)));
      check('sistema: setor, jeito, porte, TV e principal na mesma aba', ['Setor', 'Jeito de trabalhar', 'Horário da fazenda', 'Uso do contrato', 'TV da fazenda', 'Prazo de teste', 'Baixar cópia completa'].every((x) => sys.includes(x)) && /700 ha de 500 ha/.test(await text(d, '.cl-limits')), await text(d, '.support main'));
      await d.foto('ficha-sistema');
      await d.locator('.cl-pick button', { hasText: 'Pecuária' }).click(); await d.getByRole('button', { name: 'Trocar para Pecuária' }).click(); await sleep(200);
      check('trocar o setor', said(d, 'rpc/setor_mudar')?.p_setor === 'pecuaria');
      await tab('Histórico'); await d.locator('.cl-hours').waitFor();
      check('atendimentos: soma do mês, e o erro nosso não conta', /Total do mês: 1h05, sendo 25 min/.test(await text(d, '.cl-sum')) && /usou 9h40 de 24h00/.test(await text(d, '.cl-hours')), await text(d, '.support main'));
      await d.foto('ficha-historico');
      await d.getByRole('button', { name: 'Mandar para o cliente' }).click(); const pre = await text(d, '.cl-preview');
      check('resumo sem a anotação interna', /Dividir o talhão/.test(pre) && !/SEGREDO/.test(pre), pre); await d.keyboard.press('Escape');
      const [pdf] = await Promise.all([d.waitForEvent('download'), d.getByRole('button', { name: 'Gerar resumo' }).click()]); await pdf.saveAs(`${process.env.FOTOS ?? require('os').tmpdir()}/resumo.pdf`); check('resumo do mês em PDF', /atendimentos-zz-cli/.test(pdf.suggestedFilename()));
      await d.locator('.top-visit').click(); await d.locator('dialog[open] label', { hasText: 'Durou' }).locator('input').fill('25'); await d.locator('dialog[open] label', { hasText: 'O que foi feito' }).locator('input').fill('Ensinou a dividir'); await d.foto('atendimento');
      await d.locator('dialog[open] button.primary').click(); await d.locator('dialog[open]', { hasText: 'AT-0043 registrado' }).waitFor();
      check('registrar atendimento já com o cliente da tela', said(d, 'rpc/atendimento_salvar')?.p.empresa === 'zz-cli' && said(d, 'rpc/atendimento_salvar').p.conta === true); await d.getByRole('button', { name: 'Pronto' }).click();
      await tab('Contatos'); await d.locator('.users li', { hasText: 'Rui Prado' }).getByRole('button', { name: 'Abrir' }).click();
      await d.locator('.safety').waitFor(); await sleep(200);
      const acts = await text(d, '.person-acts'), safe = await text(d, '.safety');
      check('segurança da pessoa: protegido, aparelhos e os quatro botões', /Protegido/.test(safe) && /2 aparelhos conectados/.test(safe) && ['Zerar o código', 'Nova senha', 'Desligar o celular', 'Bloquear'].every((x) => acts.includes(x)), `${safe} | ${acts}`);
      await d.locator('.person-acts button', { hasText: 'Zerar o código' }).click();
      const go = d.locator('dialog[open] button.primary');
      check('zerar: só com a conferência e o motivo', await go.isDisabled());
      await d.locator('.safe-check input').nth(0).check(); await d.locator('.safe-check input').nth(1).check(); await d.locator('dialog[open] input[maxlength="200"]').fill('Trocou de celular');
      await go.click(); await sleep(300);
      check('zerar manda o que foi conferido', d.db.calls.some((x) => x.body?.acao === 'zerar_codigo' && x.body.telefone && x.body.dados && x.body.motivo === 'Trocou de celular'));
      await d.getByRole('button', { name: 'Bloquear', exact: true }).first().click(); check('bloquear pede o nome do cliente', await d.locator('dialog[open] button.danger').isDisabled()); await d.keyboard.press('Escape');
      await d.click('.burger'); await d.locator('.side button', { hasText: 'Novo cliente' }).click(); await d.locator('.newcompany').waitFor();
      await d.locator('.newcompany label', { hasText: 'Área, em hectares' }).locator('input').fill('180');
      check('abaixo de 250 ha, a Lista vem sugerida e o dono confirma', /sugerido: 180 ha/.test(await text(d, '.newcompany')) && (await d.locator('.newcompany label.check', { hasText: 'O dono sabe' }).count()) === 1 && (await d.locator('.newcompany label', { hasText: 'Porte da lavoura' }).locator('select').inputValue()) === 'peq');
      await d.foto('novo-cliente');
      const a = await desk('SUPORTE', uid(721));
      await a.locator('.inbox', { hasText: 'Esperando o Desenvolvedor' }).waitFor();
      check('ajudante: o pedido dele espera, sem botões', !(await a.getByRole('button', { name: 'Autorizar' }).count()));
      check('ajudante: sem planilha', !(await a.getByRole('button', { name: 'Baixar planilha' }).count()));
      await a.click('.burger');
      await menu(d, 'Erros do sistema'); await d.locator('dialog[open] .errors, dialog[open] .empty').first().waitFor(); const wide = await d.locator('dialog[open]').boundingBox(); check('erros: quadro largo e em português', wide.width > 850 && /aceleração de vídeo está desligada/.test(await text(d, 'dialog[open]')), `${wide.width} ${await text(d, 'dialog[open]')}`); await d.foto('visual-10-erros'); await d.locator('dialog[open] button', { hasText: 'Fechar' }).click();
      check('ajudante: sem satélite, preços nem erros no menu', !/satélite|preços|Erros do sistema/.test(await text(a, '.side')));
      await a.keyboard.press('Escape');
      await find(a, 'Fazenda Cliente').locator('.cl-name').click(); await a.locator('.support .tabs button', { hasText: 'Contrato' }).click();
      check('ajudante: sem valores, mas pode segurar', !/Dinheiro/.test(await text(a, '.support .tabs')) && !/R\$/.test(await text(a, '.support main')) && (await a.getByRole('button', { name: 'Segurar bloqueio' }).count()) === 1 && !(await a.getByRole('button', { name: 'Renovar' }).count()));
      const m = await open('editor', { map: false, phone: true, extra: { route, user: { id: uid(720), empresa: 'syncronag', empresaNome: 'Syncronag', papel: 'SUPORTE', funcao: 'DEV', plugins: [], editaMapa: false, nome: 'Dono do Sistema' } } }); await m.locator('.login', { hasText: 'só pelo computador' }).waitFor(); check('suporte no celular: não abre, e diz por quê', !(await m.locator('.support').count()) && (await m.evaluate(() => localStorage.getItem('syncronag-maps:user'))) === null); await m.foto('suporte-celular');
    },
    consulta: async () => {
      const p = await open('editor', { extra: { user: { parada: 'consulta' } } }); await p.locator('.plan-halt').waitFor();
      check('só consulta: o Escritório é avisado, sem falar de dívida', /Só consulta/.test(await text(p, '.plan-halt')) && !/venceu/.test(await text(p, '.plan-halt'))); await p.foto('so-consulta');
      const n = p.db.calls.filter((c) => c.at === 'maps_items').length;
      await p.evaluate(() => dispatchEvent(new Event('syncronag:consulta'))); await p.locator('dialog[open]', { hasText: 'Só consulta no momento' }).waitFor().catch(() => {}); check('tentou lançar: explica', /Só consulta no momento/.test(await text(p, 'dialog[open]')));
      check('nada foi gravado', p.db.calls.filter((c) => c.at === 'maps_items').length === n);
      const c = await open('adm', { extra: { user: { planoAte: '2026-12-20' } } }); await c.locator('.plan-halt').waitFor(); check('tolerância: só a chefia vê o prazo', /O plano venceu em 20\/12\/2026/.test(await text(c, '.plan-halt')) && /Falar com a Syncronag/.test(await text(c, '.plan-halt')));
      await c.click('.burger'); check('o cliente não vê mais Plugins', !/Plugins/.test(await text(c, '.side')));
    },
    setor: async () => {
      const PEN = 'cur1', V = [uid(811), uid(812)], LOT = uid(820), TK = uid(830), SL = uid(831);
      const cows = V.map((i, k) => ({ id: i, curral: PEN, area: null, lote: LOT, numero: k ? '105' : '104', nome: k ? 'Mimosa' : 'Estrela', especie: 'bovino', raca: '', sexo: 'F', nascimento: '2022-01-01', mae: null, peso: 480, saude: 'saudavel', prenhe: false, parto_previsto: null, leite: true, carencia_ate: null, carne_ate: null, observacao: '', situacao: 'ativo', baixa_em: null }));
      const extra = (x = {}, checks = []) => { const kept = { checks }; return { kept, user: { setor: 'completo', meuSetor: 'completo', ...x }, route: (at, q) => (at === 'maps_items' && q.method() === 'GET' ? [...items(), { kind: 'farms', id: PEN, data: { id: PEN, name: 'Retiro do leite', tipo: 'curral' }, deleted: false, created_at: now, updated_at: now }] : at === 'animais' ? cows : at === 'lotes' ? [{ id: LOT, curral: PEN, area: null, nome: 'Vacas em lactação', especie: 'bovino', cabecas: 0, fora: {}, carencia_ate: null, carne_ate: null, ativo: true }] : at === 'pecuaria_equipe' ? [{ usuario: id }] : at === 'rpc/pecuaria_toneis' ? [{ id: TK, nome: 'Tanque de leite', tipo: 'leite', capacidade: 2000, tem: 500, centro: PEN }, { id: SL, nome: 'Silo de ração', tipo: 'beneficiamento', capacidade: 9000, tem: 4000, centro: PEN }] : at === 'rpc/medicacoes' ? [] : at === 'rpc/pecuaria_resumo' ? { racao: 10, racao_kg: 5, sem_preco: 0, remedio: 0, diesel: 0, vendas: 0, tanque: 0, descarte: 0, vendido: null, lotes: [], animais: [] } : at === 'para_conferir' ? kept.checks : at === 'rpc/conferir_resolver' ? ((kept.checks = []), null) : at === 'rpc/pecuaria_entregar' ? 'ok' : at === 'servicos' || at === 'ordens' ? [] : undefined) }; };
      /** Laranja da paleta em qualquer coisa à vista. O logotipo e o botão que leva à Lavoura podem. */
      const orange = (p) => p.evaluate(() => { const bad = []; for (const e of document.querySelectorAll('body *')) { if (e.closest('.sector-go, .sector-top, svg.brand, .brand, img, canvas, .maplibregl-map, .to-lavoura') || !e.getClientRects().length) continue; const c = getComputedStyle(e), top = document.querySelector('dialog[open]') ?? document.querySelector('.solo-page') ?? document.querySelector('.herd-home'); if (top && !top.contains(e)) continue; for (const k of ['color', 'backgroundColor', 'borderTopColor', 'fill', 'stroke']) { if (k === 'borderTopColor' && c.borderTopWidth === '0px') continue; const m = c[k].match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/); if (!m || m[4] === '0') continue; const [r, g, b] = [+m[1], +m[2], +m[3]]; if (r > 225 && g > 95 && g < 190 && b < 100) bad.push(`${e.tagName}.${e.className} ${k} ${c[k]}`); } } return bad.slice(0, 5); });
      const p = await open('operador', { phone: true, extra: extra() });
      await p.locator('.op-herd').click(); await p.foto('setor-pergunta');
      check('troca de setor: pergunta antes', /saindo da Lavoura e vai entrar na Pecuária/.test(await text(p, 'dialog[open]')));
      await p.getByRole('button', { name: 'Ir para a Pecuária' }).click(); await p.locator('.herd-four').first().waitFor();
      check('Pecuária: número, quatro botões e azul', (await p.locator('.herd-four .herd-big').allInnerTexts()).join() === 'Ordenha,Trato,Remédio,Girar' && (await p.evaluate(() => document.documentElement.dataset.setor)) === 'pecuaria' && /Tudo enviado/.test(await text(p, '.herd-home')));
      await p.foto('pecuaria-celular');
      check('nenhum botão da Lavoura na Pecuária', !/Talhão|Safra|Lista|Tonéis/.test(await text(p, '.herd-home')), await text(p, '.herd-home'));
      check('nenhum laranja da paleta no início', !(await orange(p)).length, JSON.stringify(await orange(p)));
      await p.locator('#herd-n').fill('104'); await p.locator('.herd-found button').first().click();
      check('confere a vaca antes', /104, Estrela/.test(await text(p, 'dialog[open]')) && /Vacas em lactação/.test(await text(p, 'dialog[open]')) && /Leite liberado/.test(await text(p, 'dialog[open]'))); await p.foto('pecuaria-vaca');
      await p.getByRole('button', { name: 'É esta, continuar' }).click(); check('depois da vaca certa, o que fazer com ela', /Ordenha\s*Remédio\s*Girar\s*Ficha/.test(await text(p, 'dialog[open] .herd-four')), await text(p, 'dialog[open] .herd-four'));
      await p.context().setOffline(true);
      await p.locator('dialog[open] .herd-big', { hasText: 'Remédio' }).click(); await p.locator('#ev-texto').fill('Antibiótico'); await p.locator('#ev-carencia').fill('3'); await p.locator('dialog[open] button.primary').click();
      await p.locator('.herd-sync.wait').waitFor(); check('sem sinal: guarda e diz', /1 para enviar/.test(await text(p, '.herd-sync')));
      const t0 = Date.now(); await p.locator('.herd-big', { hasText: 'Ordenha' }).click(); await p.locator('#milk-l').waitFor(); await p.locator('.herd-work button', { hasText: 'Vacas em lactação' }).click();
      check('carência conferida no celular, sem sinal', /Em carência: 104/.test(await text(p, '.herd-stop')), await text(p, '.solo-page')); await p.locator('.herd-stop input').check(); await p.locator('#milk-l').fill('48'); await p.foto('pecuaria-ordenha');
      check('nenhum laranja na ordenha', !(await orange(p)).length, JSON.stringify(await orange(p)));
      await p.locator('.solo-page button', { hasText: 'Início' }).first().click(); check('digitou e não salvou: avisa antes de sair', /Sair sem salvar/.test(await text(p, 'dialog[open] >> nth=-1'))); await p.locator('dialog[open]').last().getByRole('button', { name: 'Cancelar' }).click();
      await p.getByRole('button', { name: 'Registrar ordenha' }).click(); await p.locator('.os-sent').waitFor(); check('ordenha em menos de 15 segundos, guardada', /guardado neste celular/.test(await text(p, '.os-sent')) && Date.now() - t0 < 15000);
      check('o tanque já soma o que falta enviar', /Tem 548 litros|Tem 53\d litros/.test(await text(p, '.herd-tanks')), await text(p, '.herd-tanks'));
      check('nada foi ao servidor', !p.db.calls.some((c) => /pecuaria_(ordenha|evento|entregar)/.test(c.at)));
      await p.locator('.solo-page button', { hasText: 'Início' }).first().click(); await p.locator('.herd-sync').click(); check('a fila mostra o que é, com a hora', /Remédio, 104/.test(await text(p, 'dialog[open]')) && /Ordenha, 48 litros/.test(await text(p, 'dialog[open]'))); await p.foto('pecuaria-fila'); await p.locator('button', { hasText: /^Fechar$/ }).click();
      await p.context().setOffline(false); await p.locator('.herd-sync:not(.wait)').waitFor({ timeout: 15000 });
      const went = p.db.calls.filter((c) => c.at === 'rpc/pecuaria_entregar').map((c) => c.body); check('o sinal voltou: vai um por um, na ordem, com a hora', went.length === 2 && went[0].p_nome === 'pecuaria_evento' && went[1].p_nome === 'pecuaria_ordenha' && went.every((x) => Date.parse(x.p_em) < Date.now()), JSON.stringify(went.map((x) => x.p_nome)));
      await p.locator('.sector-go').click(); await p.locator('dialog[open] .primary').click(); await p.locator('.op-nav').waitFor(); check('volta para a Lavoura', (await p.locator('.herd-home').count()) === 0 && (await p.evaluate(() => document.documentElement.dataset.setor)) === 'lavoura');
      const so = await open('operador', { phone: true, extra: extra({ meuSetor: 'pecuaria' }) }); await so.locator('.herd-home').waitFor(); check('só da Pecuária: abre nela, sem o botão de trocar', !(await so.locator('.sector-go').count()));
      const la = await open('operador', { phone: true, extra: extra({ meuSetor: 'lavoura' }) }); check('só da Lavoura: não vê o botão', !(await la.locator('.op-herd, .sector-go').count()));
      const broken = [{ id: uid(840), nome: 'pecuaria_ordenha', args: { p_litros: 20, p_animal: V[0], p_destino: 'tanque' }, em: now, motivo: 'PEC_CARENCIA|104', pessoa_nome: 'João Reis' }];
      const d = await open('editor', { extra: extra({}, broken) }); await d.locator('.sector-top').click(); await d.locator('dialog[open] .primary').click(); await d.locator('.herd-four').first().waitFor(); await d.foto('pecuaria-computador');
      check('computador: nenhum laranja', !(await orange(d)).length, JSON.stringify(await orange(d)));
      await d.click('.herd-home .burger'); const side = await text(d, '.side'); check('menu da Pecuária sem a Lavoura', /Animais/.test(side) && /Leite/.test(side) && !/Registro de OS|Análise de solo|Desenhar|Rotas/.test(side), side); await d.foto('pecuaria-menu'); await d.keyboard.press('Escape');
      await d.locator('.herd-check').click(); check('para conferir: diz o que é e por quê', /Ordenha, 20 litros, 104, Estrela/.test(await text(d, 'dialog[open]')) && /Em carência/.test(await text(d, 'dialog[open]')), await text(d, 'dialog[open]')); await d.foto('pecuaria-conferir');
      await d.getByRole('button', { name: 'Lançar como descarte' }).click(); await sleep(300); check('leite de vaca em carência só entra como descarte', d.db.calls.some((c) => c.at === 'rpc/conferir_resolver' && c.body.p_troca.p_destino === 'descarte')); await d.locator('dialog[open]').locator('button', { hasText: /^Fechar$/ }).click();
      await d.locator('.herd-links button', { hasText: 'Novo lugar' }).click(); await d.locator('dialog[open] input').first().fill('Piquete 3'); await d.locator('dialog[open] button.primary').click(); await sleep(2500);
      check('lugar só com o nome vai para o servidor', d.db.calls.some((c) => c.at === 'maps_plugin_items' && [c.body].flat().some((x) => x.kind === 'spots' && x.data.name === 'Piquete 3')), JSON.stringify(d.db.calls.slice(-2)).slice(0, 300));
      for (const [b, sel] of [['Animais', '.herd-list'], ['Saúde', '.solo-page'], ['Custos', '.solo-page'], ['Quem lança', '.solo-page']]) { await d.locator('.herd-links button', { hasText: b }).click(); await d.locator(sel).first().waitFor(); const o = await orange(d); check(`${b}: nenhum laranja`, !o.length, JSON.stringify(o)); await d.locator('.solo-page button', { hasText: 'Início' }).first().click(); }
      await d.locator('.herd-links button', { hasText: 'Mapa do curral' }).click(); await sleep(600); check('mapa do curral em um botão, com volta', (await d.locator('.herd-home').count()) === 0 && /Voltar à Pecuária/.test(await text(d, 'header')) && !/Safra/.test(await text(d, '.app > header')), await text(d, 'header')); await d.foto('pecuaria-mapa');
      await d.locator('.sector-top').click(); check('volta ao início da Pecuária', (await d.locator('.herd-home').count()) === 1);
      const c = await open('adm', { extra: extra() }); await c.click('.burger'); await c.locator('.side button', { hasText: 'Resumo da fazenda' }).click(); check('chefia: resumo com os dois juntos', /Pecuária Animais 2/.test(await text(c, 'dialog[open]')) && /Área mapeada/.test(await text(c, 'dialog[open]')), await text(c, 'dialog[open]'));
    },
    horario: async () => {
      // 10h de uma quarta-feira, na fazenda
      const DAY = '2026-12-30', noon = `${DAY}T13:00:00Z`, H = { fazenda: 'f1', dias: [0, 1, 2, 3, 4, 5, 6], inicio: '07:00:00', almoco: null, volta: null, saida: '23:59:00', tolerancia: 20, mudancas: true };
      const today = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), job = { ...services[0], id: uid(901), campo: 't1', dia: today, status: 'programado', feito: 0, inicio_em: null, fim_em: null, terminou_em: null, mudou_em: '2026-01-01T10:00:00Z', operador: id, nome: 'Trincha', ordem: uid(20), devolvido: null };
      const span = { servico: uid(901), pessoa: uid(77), dia: '2026-12-29', ordem: uid(20), pessoa_nome: 'João Reis', comecou_em: '2026-12-29T10:00:00Z', sistema_fim: '2026-12-29T20:12:00Z', informado_fim: '2026-12-30T00:00:00Z', confirmado_fim: null, situacao: 'conferir', nota: '', conferido_por: null };
      const change = { id: uid(910), origem: 'operador', servico: uid(901), ordem: uid(20), de: 'Trincha, talhão CA20', pessoa: uid(77), pessoa_nome: 'João Reis', quem: null, quem_nome: 'A administração', o_que: 'Roçada', campo: 't2', onde: 'Talhão 2', em: '2026-12-29T12:22:00Z', ate: null, situacao: 'aberta', respostas: [], recebida_em: null, nova_ordem: null };
      const extra = (o = {}) => ({ user: { jeito: 'cronograma', ...o.user }, route: (at, q, u) => (at === 'horarios' ? o.hours ?? [H] : at === 'servicos_horas' ? o.spans ?? [] : at === 'mudancas' ? o.changes ?? [] : at === 'horario_avisos' ? [] : at === 'rpc/quem_manda' ? [{ id: uid(78), nome: 'Ana Prado' }] : at === 'rpc/servico_operadores' ? [{ id: uid(77), nome: 'João Reis' }] : at === 'rotinas' ? [] : at === 'servicos' ? (/contorno/.test(u.search) ? [{ id: job.id, contorno: box(0, 0) }] : [job]) : undefined) });
      const e = await open('editor', { extra: extra({ spans: [span], changes: [change] }) });
      await menu(e, 'Horário e conferência'); await e.locator('.hr-list li.open').first().waitFor();
      const c = await text(e, '.hr-list li.open'); check('conferir: as horas que não batem, lado a lado', /O operador informou 21h00/.test(c) && /Último movimento do GPS 17h12 não bate/.test(c), c); await e.foto('horario-conferir');
      await e.locator('button', { hasText: 'Contestar' }).click(); check('contestar pede o motivo', (await e.locator('dialog[open]').last().locator('[required]').count()) === 1); await e.locator('dialog[open]').last().getByRole('button', { name: 'Cancelar' }).click();
      await e.locator('button', { hasText: 'Confirmar 21h00' }).click(); await sleep(300); check('confirmar vai para o servidor', e.db.calls.some((x) => x.at === 'rpc/hora_conferir' && x.body.p_confirma === true));
      await e.locator('.tabs button', { hasText: 'Mudanças' }).click(); check('mudança: três respostas, sem julgar', /Fui eu/.test(await text(e, '.hr-list')) && /Foi outra pessoa/.test(await text(e, '.hr-list')) && /Não sei disso/.test(await text(e, '.hr-list'))); await e.foto('horario-mudancas');
      await e.locator('button', { hasText: 'Fui eu' }).click(); await sleep(200); check('resposta vai para o servidor', e.db.calls.some((x) => x.at === 'rpc/mudanca_responder' && x.body.p_resposta === 'fui_eu'));
      await e.locator('.tabs button', { hasText: 'Planejado' }).click(); check('planejado e feito', /Mudados pela chefia/.test(await text(e, '.tiles'))); await e.foto('horario-semana');
      await e.locator('.tabs button', { hasText: 'Horário' }).click(); await e.foto('horario-form'); await e.locator('.hr-form button', { hasText: 'dom' }).first().click(); await e.locator('.hr-form button.primary').first().click(); await sleep(200); check('horário salvo por propriedade', e.db.calls.some((x) => x.at === 'rpc/horario_salvar' && x.body.p_fazenda === 'f1' && !x.body.p.dias.includes(0)));
      const o = await open('operador', { phone: true, extra: extra({ hours: [{ ...H, inicio: '00:00:00', saida: '23:59:00', tolerancia: 5 }] }) });
      await o.locator('dialog[open]', { hasText: 'Você ainda não iniciou' }).waitFor(); await o.foto('horario-nao-iniciou'); await o.getByRole('button', { name: 'Não, esqueci' }).click(); await sleep(300);
      check('esqueci: fica anotado e não pergunta de novo', o.db.calls.some((x) => x.at === 'rpc/horario_ciente' && x.body.p_tipo === 'esqueci') && !(await o.locator('dialog[open]').count()));
      const night = await open('operador', { phone: true, extra: extra({ hours: [{ ...H, dias: [(new Date(Date.now() - 3 * 36e5).getUTCDay() + 3) % 7] }] }) });
      await night.locator('.go.start').first().click(); await night.locator('dialog[open]', { hasText: 'Fora do horário' }).waitFor(); await night.foto('horario-fora'); check('fora do horário: avisa e deixa trabalhar', /Pode trabalhar normalmente/.test(await text(night, 'dialog[open]')));
      await night.getByRole('button', { name: 'Estou ciente, começar' }).click(); await sleep(500); check('ciente registrado', night.db.calls.some((x) => x.at === 'rpc/horario_ciente' && x.body.p_tipo === 'fora'));
      const got = await open('operador', { phone: true, extra: extra({ hours: [], changes: [{ ...change, id: uid(911), origem: 'chefia', pessoa: id, quem_nome: 'Ana Prado' }] }) }); await got.locator('dialog[open]', { hasText: 'Mudaram o seu serviço' }).waitFor(); await got.foto('horario-recebi'); await got.getByRole('button', { name: 'Recebi' }).click(); await sleep(300); check('chefia muda, operador responde Recebi', got.db.calls.some((x) => x.at === 'rpc/mudanca_recebi'));
      const off = await open('operador', { phone: true, extra: extra({ hours: [] }) }); await sleep(600); check('sem horário preenchido, nenhum aviso', !(await off.locator('dialog[open]').count()));
      const li = await open('editor', { extra: extra({ user: { jeito: 'lista' } }) }); await li.click('.burger'); check('na Lista, nada de horário', !/Horário e conferência/.test(await text(li, '.side')) && !li.db.calls.some((x) => /horario/.test(x.at)));
    },
    oficial: async () => {
      const cow = (k, x) => ({ id: uid(920 + k), curral: 'cur1', area: null, lote: null, numero: String(104 + k), nome: k ? 'Mimosa' : 'Estrela', especie: 'bovino', raca: '', sexo: 'F', nascimento: '2022-01-01', mae: null, peso: 480, saude: 'saudavel', prenhe: false, parto_previsto: null, leite: true, carencia_ate: null, carne_ate: null, observacao: '', situacao: 'ativo', baixa_em: null, ...x });
      const p = await open('editor', { extra: { user: { meuSetor: 'pecuaria', setor: 'completo' }, route: (at, q) => (at === 'maps_items' && q.method() === 'GET' ? [...items(), { kind: 'farms', id: 'cur1', data: { id: 'cur1', name: 'Retiro', tipo: 'curral' }, deleted: false, created_at: now, updated_at: now }] : at === 'animais' ? [cow(0, { oficial: '076000000012345' }), cow(1, { oficial: '' })] : undefined) } });
      await p.locator('#herd-n').fill('12345'); check('busca pelo número oficial abre a ficha certa', /104/.test(await text(p, '.herd-found')) && (await p.locator('.herd-found li').count()) === 1);
      await p.locator('#herd-n').fill(''); await p.locator('.herd-links button', { hasText: 'Animais' }).click(); await p.locator('.chips button', { hasText: 'Sem número oficial (1)' }).click(); check('lista de quem ainda não tem', (await p.locator('.herd-list li').count()) === 1 && /105/.test(await text(p, '.herd-list')));
      await p.locator('.herd-list button').first().click(); await p.locator('.beast').waitFor(); check('ficha com os dois números', /Número do brinco 105/.test(await text(p, '.beast-body')) && /Número oficial a preencher/.test(await text(p, '.beast-body')), await text(p, '.beast-body')); await p.foto('numero-oficial');
    },
    codigo: async () => {
      const day = (d) => (at) => (at === 'rpc/codigo_prazo' ? { pede: true, tem: false, ate: new Date(Date.now() + d * 864e5).toISOString(), agora: false } : undefined);
      const p = await open('editor', { extra: { route: day(2.5) } }); await p.locator('.bell-card').waitFor();
      check('duas etapas: avisa embaixo do sino, com os dias', /Faltam 3 dias/.test(await text(p, '.bell-card')) && !(await p.locator('dialog[open]').count()) && (await text(p, '.bell i')) === '1', await text(p, '.bell-card')); await p.foto('codigo-aviso');
      // o aviso também some sozinho: em máquina lenta, ele pode sair antes do toque
      await p.locator('.bell-card .shut').click({ timeout: 4000 }).catch(() => {}); await p.locator('.bell-card').waitFor({ state: 'detached' }); await p.locator('.bell').click(); check('duas etapas: dá para deixar para depois, e o sino guarda', /Ative a verificação/.test(await text(p, 'dialog[open]')) && /Ativar/.test(await text(p, 'dialog[open]'))); await p.locator('dialog[open] button', { hasText: 'Entendi' }).click(); check('duas etapas: o número continua no sino até ativar', (await text(p, '.bell i')) === '1');
      await p.reload(); await p.locator('.bell').waitFor(); await sleep(1500); check('duas etapas: no mesmo dia não aparece de novo', !(await p.locator('.bell-card').count())); await p.locator('.bell').click(); await p.locator('dialog[open] button', { hasText: 'Ativar' }).click(); await p.locator('dialog[open]', { hasText: /celular/i }).waitFor(); check('duas etapas: Ativar abre a janela do celular', true); await p.context().close();
      const v = await open('adm', { extra: { route: day(-9) } }); await v.locator('.bell-card').waitFor(); check('duas etapas: vencido só lembra, sem bloquear', /sem a verificação em duas etapas/.test(await text(v, '.bell-card')) && (await v.locator('.map-canvas').isVisible())); await v.context().close();
      const o = await open('operador', { phone: true });
      check('operador não recebe aviso de código', !(await o.locator('.bell-card').count()) && !o.db.calls.some((c) => c.at === 'rpc/codigo_prazo'));
    },
    cargos: async () => {
      const people = [['ADM', 'ADM', 'Ana Prado', id], ['ADM', 'DIRETOR', 'Rui Prado', uid(701)], ['EDITOR', 'EDITOR', 'Marcos Lima', uid(702)], ['EDITOR', 'EDITOR', 'Lia Sá', uid(703)], ['TECNICO', 'OPERADOR', 'João Reis', uid(704)], ['TECNICO', 'VISITANTE', 'Paulo Reis', uid(705)]].map(([papel, funcao, nome, i]) => ({ id: i, empresa: 'zz-mesa', login: nome.split(' ')[0].toLowerCase(), nome, papel, funcao, ativo: true, excluir_em: null, visto_em: null, versao: null, aplicativo: null, aceitou_em: null, vence_em: funcao === 'VISITANTE' ? new Date(Date.now() + 9e7).toISOString() : null, telefone: null, opera: false }));
      const route = (at) => (at === 'perfis' ? people : undefined);
      const p = await open('editor', { extra: { route, user: { id: uid(702) } } });
      await p.click('.burger');
      check('Escritório: Usuários, Auditoria e Custos no menu', /Usuários da empresa/.test(await text(p, '.side')) && /Auditoria/.test(await text(p, '.side')) && /Custos por talhão/.test(await text(p, '.side')), await text(p, '.side'));
      await p.locator('.side button', { hasText: 'Usuários da empresa' }).click();
      await p.locator('.users li').first().waitFor();
      const line = (q, n) => q.locator('.users li', { hasText: n }), can = async (q, n) => (await line(q, n).getByRole('button', { name: 'Abrir' }).count()) === 1;
      check('cargos com nome novo', /Diretoria, 1 de 2/.test(await text(p, '.users')) && /Coordenadoria, 1 de 2/.test(await text(p, '.users')) && !/dministrador/.test(await text(p, 'dialog[open]')), (await text(p, 'dialog[open]')).match(/.{30}dministrador.{30}/)?.[0]);
      await line(p, 'João Reis').getByRole('button', { name: 'Abrir' }).click();
      const j = await text(p, 'dialog[open]');
      check('Escritório cuida do operador e desliga o celular, sem mudar o cargo', /Nova senha/.test(j) && /Bloquear/.test(j) && /Desligar o celular/.test(j) && !(await p.locator('.person-role').count()), `[[${j}]]`);
      await p.foto('pessoa');
      await p.locator('.person-acts button', { hasText: 'Desligar o celular' }).click();
      await p.locator('dialog[open] button.danger', { hasText: 'Desligar' }).last().click(); await sleep(300);
      check('desligar manda para o servidor', p.db.calls.some((c) => c.at === 'rpc/pessoa_desligar' && c.body.p_pessoa === uid(704)));
      if (await can(p, 'Lia Sá')) { await line(p, 'Lia Sá').getByRole('button', { name: 'Abrir' }).click(); check('Escritório não mexe em outra pessoa do Escritório', !/Nova senha|Bloquear|Desligar o celular/.test(await text(p, '.person-acts')), await text(p, '.person-acts')); await p.locator('dialog[open]').last().locator('button', { hasText: /^Fechar$/ }).click(); }
      await p.locator('.users .create').click();
      const roles = await p.locator('dialog[open] select[aria-label="Função"]').last().innerText();
      check('Escritório cria só operador e visitante', /Operador/.test(roles) && /Visitante/.test(roles) && !/Escritório|Diretoria|Coordenadoria/.test(roles.replace(/organiza.*/g, '')), roles);
      const d = await open('diretor', { extra: { route, user: { id: uid(701) } } });
      await menu(d, 'Usuários da empresa');
      await line(d, 'Lia Sá').getByRole('button', { name: 'Abrir' }).click();
      check('Diretoria cuida do Escritório', /Nova senha/.test(await text(d, '.person-acts')) && (await d.locator('.person-role').count()) === 1);
      // cada Esc fecha uma janela: antes, fechar a pessoa levava junto a lista
      await d.keyboard.press('Escape'); await d.locator('.person-acts').waitFor({ state: 'detached' }).catch(() => {}); check('Esc na pessoa volta para a lista de usuários', /Usuários da empresa/.test(await text(d, 'dialog[open]')) && !(await d.locator('.person-acts').count())); await d.keyboard.press('Escape');
      await menu(d, 'Ordens de serviço').catch(() => {});
      check('Diretoria tem as telas da chefia', /Ordens de serviço/.test(await text(d, 'dialog[open]')));
    },
    funcoes: async () => {
      const p = await open('adm', { phone: true, extra: { user: { opera: true } } });
      await p.click('.op-who');
      await p.locator('dialog[open] .swap').click();
      await p.locator('.op-home .op-nav', { hasText: 'Conta' }).waitFor();
      check('vou trabalhar agora: tela do operador, sem menu da chefia', /Conta/.test(await text(p, '.op-nav')) && !/Mais/.test(await text(p, '.op-nav')), await text(p, '.op-nav'));
      await p.foto('duas-funcoes');
      await p.locator('.op-me').click();
      check('mostra o cargo de verdade', /Coordenadoria, trabalhando como operador/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]'));
      await p.locator('dialog[open] .swap', { hasText: 'Voltar para a Coordenadoria' }).click();
      await p.locator('.op-nav', { hasText: 'Mais' }).waitFor();
      check('e volta', true);
    },
    nomes: async () => {
      const p = await open('editor', { extra: { user: { principal: 'f1' } } });
      await menu(p, 'Propriedades');
      const li = (n) => p.locator('.registry li', { hasText: n });
      check('principal protegida, a outra muda o nome', !(await li('4 talhões').getByText('Mudar o nome').count()) && (await li('Sítio Novo').getByText('Mudar o nome').count()) === 1, await text(p, '.registry'));
      await li('4 talhões').getByRole('button', { name: 'Principal' }).click();
      check('principal: explica que é com o suporte', /mesma do contrato.*suporte/.test(await text(p, '.registry .warn')));
      await li('Sítio Novo').getByText('Mudar o nome').click();
      const box = p.locator('dialog[open]').last().locator('input');
      await box.fill('fazenda TESTE');
      check('nome repetido não', /Já existe uma propriedade/.test(await text(p, 'dialog[open]')));
      await box.fill('Sítio da Serra');
      await p.foto('mudar-nome');
      await p.locator('dialog[open] button.primary', { hasText: 'Mudar' }).click();
      const went = () => p.db.calls.some((c) => c.at === 'maps_items' && c.body?.data?.id === 'f2' && c.body.data.name === 'Sítio da Serra');
      for (let i = 0; i < 30 && !went(); i++) await sleep(250);
      check('nome novo vai para o servidor', went());
    },
    toneis: async () => {
      const hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), T = uid(500), F = uid(501), G = uid(502);
      const tank = { id: T, nome: 'Tanque de leite', tipo: 'leite', capacidade: 5000, origem: 'manual', ref: null, entrou: 6000, saiu: 3476.5, minimo: null, liberados: [], entram: [], cultura: null, criado_em: now, centro: 'f1' };
      const firms = [{ id: F, nome: 'Laticínio Bom Leite', cidade: 'Pirassununga', ativo: true, tipo: 'laticinio' }, { id: G, nome: 'Posto Velho', cidade: '', ativo: true, tipo: null }];
      const move = (k, x) => ({ id: uid(510 + k), tonel: T, tipo: 'saida', quantidade: 2039.4, data: hoje, observacao: '', colheita: null, por_nome: 'João Reis', criado_em: now, maquina_nome: '', destino: 'Laticínio Bom Leite', origem: '', fornecedor: '', nota: '', motivo: null, acerto: null, armazem: F, curral: null, campo: null, ordenhas: [], tonel_custos: null, tonel_vendas: null, toneis: { nome: 'Tanque de leite', tipo: 'leite' }, ...x });
      const moves = [move(0, {}), move(1, { tonel_vendas: { preco: 2.3, valor: 4554 } }), move(2, { motivo: 'Azedou', destino: '', armazem: null, quantidade: 515 }), move(3, { tipo: 'entrada', origem: 'Sítio do João', destino: '', armazem: null, quantidade: 1030 })];
      const lines = [['leite', 'Tanque de leite', 'Laticínio recusou', 800, 'L', 1840], ['leite', 'Ordenha', 'Remédio na vaca', 2900, 'L', 6670], ['beneficiamento', 'Silo de ração', 'Mofou', 1100, 'kg', 2310], ['colheita', 'Silo de café', 'Praga', 600, 'kg', null], ['estoque', 'Glifosato', 'Venceu', 20, 'L', 700]].map(([fonte, lugar, motivo, qtd, unidade, valor], k) => ({ id: uid(530 + k), fonte, lugar, motivo, qtd, unidade, valor, data: hoje, observacao: '', por_nome: 'João Reis', antiga: false }));
      const route = (at, q, u) => (at === 'toneis' ? [tank] : at === 'armazens' ? firms : at === 'armazens_fichas' ? [{ armazem: F, documento: '11222333000181', ie: '', contato: 'Marcos', telefone: '19900000000', email: '', endereco: 'Rua A', observacao: '' }] : at === 'tonel_movimentos' && q.method() === 'GET' ? (u.search.includes('exclusao') ? [] : moves) : at === 'rpc/tonel_origens' ? [{ tipo: 'empresa', id: F, nome: 'Laticínio Bom Leite', dica: 'Laticínio' }] : at === 'rpc/perdas' ? { linhas: lines, leite_medio: 2.3 } : undefined);
      const p = await open('editor', { extra: { route } });
      await menu(p, 'Silos e tonéis');
      await p.locator('.depots tbody tr').first().waitFor();
      check('empresa antiga avisa que falta o CNPJ', /Falta/.test(await p.locator('.depots tr', { hasText: 'Posto Velho' }).innerText()) && !/Falta/.test(await p.locator('.depots tr', { hasText: 'Bom Leite' }).innerText()), await text(p, '.depots'));
      await p.locator('.depots button', { hasText: 'Cadastrar empresa' }).click();
      const field = (n) => p.locator(`.firm-form [name=${n}]`);
      await field('nome').fill('Coop Nova');
      await field('tipo').selectOption('cooperativa');
      await p.fill('#firm-doc', '11222333000180'); await p.locator('.firm-form button.primary').click();
      check('empresa: CNPJ errado não salva', /CNPJ inválido/.test(await text(p, '.firm-form')) && !p.db.calls.some((c) => c.at === 'rpc/empresa_salvar'));
      await p.fill('#firm-doc', '11222333000181');
      check('empresa: número conferido', /válido/.test(await text(p, '.firm-form .good')));
      await p.foto('empresa-cadastro');
      await p.locator('.firm-form button.primary').click(); await sleep(400);
      check('empresa: salva a ficha inteira', p.db.calls.some((c) => c.at === 'rpc/empresa_salvar' && c.body.p.tipo === 'cooperativa' && c.body.p.documento === '11.222.333/0001-81'));
      await p.locator('.depots .fs-open', { hasText: 'Bom Leite' }).click(); await p.locator('.depots .fs-side button', { hasText: 'Tudo o que passou por ela' }).click();
      await p.locator('.firm-moves').waitFor();
      check('ficha mostra tudo o que passou por ela', /Este mês/.test(await text(p, 'dialog[open]')) && /4\.460 L de leite/.test(await text(p, 'dialog[open]')) && /R\$ ?4\.554,00/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]'));
      await p.foto('empresa-ficha');
      await p.keyboard.press('Escape');
      await p.locator('.silo', { hasText: 'Tanque de leite' }).click();
      check('tanque em litros', /2\.450 litros/.test(await text(p, '.tank-top')), await text(p, '.tank-top'));
      await p.locator('.price-miss', { hasText: '1.980' }).waitFor().catch(() => {});
      check('falta de preço em destaque', /Falta o preço de 1\.980 litros/.test(await text(p, '.price-miss')), await text(p, '.price-miss'));
      await p.locator('.tank-way button', { hasText: 'Descarte' }).click();
      await p.fill('#tank-kg', '800');
      await p.locator('form button.primary', { hasText: 'Registrar descarte' }).click();
      check('descarte sem motivo não vai', /Escolha o motivo/.test(await text(p, 'form')) && !p.db.calls.some((c) => c.at === 'rpc/tonel_descartar'));
      await p.locator('.reason-pick button', { hasText: 'Laticínio recusou' }).click();
      await p.foto('descarte');
      await p.locator('form button.primary', { hasText: 'Registrar descarte' }).click(); await sleep(400);
      const w = p.db.calls.find((c) => c.at === 'rpc/tonel_descartar')?.body;
      check('descarte: 800 litros viram 824 quilos, com o motivo', w?.p_quilos === 824 && w.p_motivo === 'Laticínio recusou', JSON.stringify(w));
      await p.locator('.tank-way button', { hasText: 'Saída' }).click();
      await p.fill('#tank-kg', '1980');
      await p.click('#out-to'); await p.locator('#out-to-list button', { hasText: 'Bom Leite' }).click();
      await p.fill('#milk-price', '2,30');
      check('litros vezes preço', /4\.554,00/.test(await text(p, 'form')), await text(p, 'form'));
      await p.locator('form button.primary', { hasText: 'Dar saída' }).click(); await sleep(400);
      check('a venda leva o preço', p.db.calls.some((c) => c.at === 'rpc/tonel_vender' && c.body.p_preco === 2.3));
      check('lançamentos do tonel em planilha', /Quantidade/i.test(await text(p, '.tank-sheet, .fs-list thead')) && (await p.locator('.fs-list tbody tr').count()) > 1); check('lançamentos: linha baixa, com os botões dentro da tela', await p.locator('.fs-list tbody tr').first().evaluate((r) => r.getBoundingClientRect().height < 50 && r.querySelector('.c-do').getBoundingClientRect().right <= innerWidth)); await p.locator('.fs-list').scrollIntoViewIfNeeded(); await p.foto('tonel-lancamentos'); await p.locator('.fs-list tbody tr', { hasText: 'Sítio do João' }).getByRole('button', { name: 'Corrigir de onde veio' }).click();
      await p.click('#fix-place'); await p.locator('#fix-place-list button').first().click();
      await p.locator('dialog[open] button.primary', { hasText: 'Corrigir' }).click(); await sleep(300);
      check('origem errada se corrige sem excluir', p.db.calls.some((c) => c.at === 'rpc/tonel_corrigir' && c.body.p_armazem === F));
      await p.locator('button', { hasText: 'Todos' }).first().click();
      await p.locator('button', { hasText: 'Perdas' }).first().click();
      await p.locator('.fs-list tbody tr').first().waitFor();
      const l = await text(p, '.solo-page');
      check('perdas: só a planilha, com o total no rodapé e o que está sem preço', /11\.520,00/.test(await text(p, '.fs-list tfoot')) && !/Por motivo|Mês a mês|Por tipo/.test(l) && (await p.locator('.fs-list').count()) === 1 && /600 kg/.test(l) && /sem preço/.test(l) && (await p.locator('.loss-year select').count()) === 1 && /Remédio na vaca/.test(l) && /Glifosato/.test(l), l.slice(0, 900));
      await p.foto('perdas');
      const a = await open('adm', { extra: { route } });
      await menu(a, 'Perdas'); await a.locator('.fs-list tfoot', { hasText: '11.520' }).waitFor().catch(() => {});
      check('a chefia abre Perdas pelo menu', /11\.520,00/.test(await text(a, '.fs-list tfoot')));
    },
    clara: async () => {
      const p = await open('editor'), lum = (q) => p.evaluate((q) => { const c = getComputedStyle(document.querySelector(q)).backgroundColor.match(/\d+/g).map(Number); return (c[0] + c[1] + c[2]) / 3; }, q);
      check('escura: barras escuras', (await lum('header')) < 80 && (await lum('.tools')) < 80);
      await menu(p, 'Tela clara');
      await sleep(200);
      check('clara: barra de cima, ferramentas e lado claros', (await lum('header')) > 200 && (await lum('.tools')) > 200 && (await lum('aside')) > 200, `${await lum('header')} ${await lum('.tools')}`);
      await p.foto('clara');
      await menu(p, 'Histórico de OS');
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click();
      await p.locator('.fs-grid tbody tr').nth(2).click();
      check('clara: planilha clara', (await lum('.fs-grid thead th')) > 200);
      await p.foto('clara-pasta');
    },
  };
  // seis telas de cada vez: com todas juntas a máquina atrasa, e o teste acusa o que não é erro
  tests.linhas = async () => {
    const p = await open('editor', { extra: { route: (at, q) => (at === 'maps_plugin_items' && q.method() === 'GET' ? [] : undefined) } });
    await p.locator('.tools button', { hasText: 'Linhas' }).click();
    await p.locator('.rt-list', { hasText: 'CA20' }).waitFor().catch(() => {}); const list = await text(p, '.rt-list'); check('linhas: só os perenes, com o que falta', /CA20/.test(list) && /Falta/.test(list) && !/Cana/.test(list) && /0 de 2 talhões prontos/.test(list), list);
    await p.locator('.rt-list li button', { hasText: 'CA20' }).click(); await p.foto('linhas-1-escolher');
    await p.locator('.rt-list .primary').click(); await p.locator('.rt-table tbody tr').first().waitFor(); await sleep(1300); await p.foto('linhas-2-gerar');
    const bar = await text(p, '.rt-bar'); for (const b of ['Gerar', 'Escolher', 'Várias', 'Mover ponto', 'Pôr ponto', 'Tirar ponto', 'Curvar o final', 'Desfazer', 'Refazer', 'Voltar ao original', 'Salvar linhas', 'Cancelar']) check(`linhas: botão ${b}`, bar.includes(b), bar);
    const many = await p.locator('.rt-table tbody tr').count(); check('linhas: gerou sozinho', many > 40, String(many));
    const field = (l) => p.locator('.rt-form label', { hasText: l }).locator('input, select');
    await field('Distância entre linhas').fill('4,00'); await field('Ângulo').fill('0'); await p.locator('.again').click(); await sleep(200);
    const sum = await text(p, '.rt-sum'); check('linhas: 4 m entre linhas em 325 m', /8[01] linhas/.test(sum) && /mudas/.test(sum), sum);
    await p.locator('.rt-table tbody tr[data-n="30"]').click(); check('linhas: clicar na tabela escolhe', /Linha 30 escolhida/.test(await text(p, '.rt-foot')), await text(p, '.rt-foot'));
    await p.locator('.rt-table tbody tr[data-n="34"]').click({ modifiers: ['Shift'] }); check('linhas: com Shift, várias', /5 linhas escolhidas \(30 a 34\)/.test(await text(p, '.rt-foot')), await text(p, '.rt-foot'));
    await p.locator('.rt-table tbody tr[data-n="30"]').click();
    await p.locator('.rt-bar button', { hasText: 'Mover ponto' }).click(); await sleep(200);
    // puxa um quadradinho: procura no mapa onde o cursor muda
    const box = await p.locator('.map-canvas canvas').first().boundingBox(), y = box.y + box.height / 2; let x0 = 0;
    await p.locator('.rt-bar button', { hasText: 'Escolher' }).click();
    for (let x = box.x + 100; x < box.x + box.width - 60 && !x0; x += 2) { await p.mouse.click(x, y); if (/Linha 30 escolhida/.test(await text(p, '.rt-foot'))) x0 = x; }
    check('linhas: clicar no mapa escolhe', x0 > 0);
    await p.locator('.rt-bar button', { hasText: 'Pôr ponto' }).click(); await p.mouse.click(x0, y); await sleep(100);
    await p.locator('.rt-bar button', { hasText: 'Mover ponto' }).click(); await p.mouse.move(x0, y); await p.mouse.down(); await p.mouse.move(x0 + 20, y, { steps: 4 }); await p.mouse.up(); await sleep(300);
    const foot = await text(p, '.rt-foot'); check('linhas: cruzou, avisa', /A linha 30 cruza a 31/.test(foot), foot); check('linhas: a tabela marca', /Cruza a 31/.test(await text(p, '.rt-table tr[data-n="30"]')), await text(p, '.rt-table tr[data-n="30"]'));
    await p.foto('linhas-3-cruzou');
    await p.locator('.rt-bar button', { hasText: 'Desfazer' }).click(); check('linhas: desfazer', !/cruza/.test(await text(p, '.rt-foot'))); await p.locator('.rt-bar button', { hasText: 'Refazer' }).click(); check('linhas: refazer', /cruza/.test(await text(p, '.rt-foot')));
    await p.locator('.rt-bar button', { hasText: 'Voltar ao original' }).click(); check('linhas: voltar ao original', !/cruza|Ajustada/.test(await text(p, '.rt-foot') + await text(p, '.rt-table')));
    await p.locator('.rt-table tbody tr[data-n="60"]').click(); await p.locator('.rt-table tbody tr[data-n="78"]').click({ modifiers: ['Shift'] }); await p.locator('.rt-bar button', { hasText: 'Curvar o final' }).click();
    await p.locator('.rt-bar button', { hasText: 'Salvar linhas' }).click(); await p.locator('.toast', { hasText: 'Linhas do CA20 salvas' }).waitFor();
    check('linhas: volta para a lista, com Pronto', /Pronto/.test(await text(p, '.rt-list')) && /1 de 2 talhões prontos/.test(await text(p, '.rt-list')));
    for (let i = 0; i < 40 && !p.db.calls.some((c) => c.at === 'maps_plugin_items'); i++) await sleep(250);
    const sent = p.db.calls.filter((c) => c.at === 'maps_plugin_items').flatMap((c) => [c.body].flat()).find((x) => x.kind === 'rows'); check('linhas: vão para o servidor, curtas', sent?.id === 't1' && sent.data.dist === 4 && sent.data.l.length > 70 && JSON.stringify(sent.data).length < 20000, JSON.stringify(sent ?? null).slice(0, 200));
    await p.locator('.rt-list button', { hasText: 'Fechar' }).click(); await sleep(600);
    check('linhas: legenda e mudas', /Café, com linhas/.test(await text(p, '.legend')) && /Mudas de café que cabem/.test(await text(p, '.rt-card')), await text(p, 'aside')); await p.foto('linhas-4-final');
    if (FOTOS) { const b = await p.locator('.map-canvas canvas').first().boundingBox(); await p.mouse.move(b.x + b.width * 0.42, b.y + b.height * 0.42); for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, -500); await sleep(200); } await sleep(900); await p.foto('linhas-6-perto'); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, 500); await sleep(150); } await sleep(700); await p.foto('numeros-1-sem-clicar'); await p.mouse.click(b.x + b.width * 0.42, b.y + b.height * 0.42); await sleep(900); await p.foto('numeros-2-clicado'); await p.keyboard.press('Escape'); await p.locator('.field-head button', { hasText: 'Voltar' }).click().catch(() => {}); await sleep(700); await p.foto('numeros-3-voltou'); for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, -500); await sleep(150); } for (let i = 0; i < 9; i++) { await p.mouse.wheel(0, 500); await sleep(150); } }
    await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await p.locator('.rt-info').waitFor();
    const info = await text(p, '.rt-info'); for (const w of ['Mudas que cabem', 'por hectare', 'Metros de linha', '4,00 m', 'Editar linhas', 'Abrir a pasta do talhão']) check(`ficha: ${w}`, info.includes(w), info);
    await p.foto('linhas-5-ficha'); await p.locator('.rt-info button', { hasText: 'Editar linhas' }).click(); await p.locator('.rt-table tbody tr').first().waitFor(); check('ficha: Editar linhas abre o desenho salvo', /8[01] linhas/.test(await text(p, '.rt-sum')));
    await p.locator('.rt-bar button', { hasText: 'Cancelar' }).click(); await p.locator('.rt-info').waitFor();
    const v = await open('visitante'); check('visitante não tem a ferramenta', !(await v.locator('.tools button', { hasText: 'Linhas' }).filter({ visible: true }).count())); await v.context().close();
    await p.context().close();
  };
  tests.ruas = async () => {
    // 81 linhas de norte a sul, a cada 4 m; a 41 cai no carreador: 78 ruas. O trator fez da 1 à 10, pulou a 6
    const o = [X, Y], put = (pts) => { let t = '', x = 0, y = 0; const one = (v) => { let k = v < 0 ? -v * 2 - 1 : v * 2; for (; k > 127; k = Math.floor(k / 128)) t += String.fromCharCode((k % 128) + 128); t += String.fromCharCode(k); }; one(pts.length); for (const [a, b] of pts) { const p = Math.round(a * 100), q = Math.round(b * 100); one(p - x); one(q - y); x = p; y = q; } return Buffer.from(t, 'latin1').toString('base64'); };
    const set = { id: 't1', o, em: '2026-01-01T00:00:00Z', dist: 4, pes: 0.7, angulo: 0, l: Array.from({ length: 81 }, (_, i) => ({ n: i + 1, p: put([[2 + i * 4, -H + 1], [2 + i * 4, -1]]) })) };
    const go = (ks) => { const bytes = [], push = (v) => { let k = v < 0 ? -v * 2 - 1 : v * 2; for (; k > 127; k = Math.floor(k / 128)) bytes.push((k % 128) + 128); bytes.push(k); }; const pts = ks.flatMap((k, i) => { const x = k * 4 + 0.7; return i % 2 ? [[x, H - 4], [x, 4]] : [[x, 4], [x, H - 4]]; }); push(pts.length); let a = 0, b = 0; for (const [x, y] of pts) { const p = Math.round(x * 10), q = Math.round(y * 10); push(p - a); push(q - b); a = p; b = q; } return `L|${Buffer.from(bytes).toString('base64')}|`; };
    const job = { ...services[2], id: uid(950), status: 'parado', nome: 'Pulverização', largura: 3, feito: 12, fim_em: null, terminou_em: null, inicio_em: now, criado_em: now, mudou_em: now, safra: 's1', ordem: null, contorno: box(0, 0) }, fixed = [];
    const route = (at, q, u) => (at === 'maps_plugin_items' && q.method() === 'GET' ? [{ kind: 'rows', id: 't1', data: set, deleted: false, created_at: now, updated_at: now }] : at === 'servicos' ? (/object\+json/.test(q.headers().accept ?? '') ? job : [job]) : at === 'servicos_pintura' ? [{ servico: job.id, por: id, pintura: go([1, 2, 3, 4, 5, 7, 8, 9, 10]) }] : at === 'servicos_ruas' ? fixed : undefined);
    const p = await open('editor', { extra: { route } });
    await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await p.locator('.sv-line').first().waitFor(); await sleep(400);
    const line = await text(p, '.sv-line'); check('ruas: conta por rua, e a pulada fica de fora', /9 de 78 ruas/.test(line) && /11%|11,/.test(line), line);
    await p.locator('.sv-line button', { hasText: 'Ver as ruas' }).click(); await p.locator('.rt-streets tbody tr').first().waitFor(); await sleep(900);
    const row = (k) => p.locator('.rt-streets tbody tr').nth(k - 1); check('ruas: a 6 aparece como não feita', /Não feita/.test(await row(6).innerText()) && /Feita/.test(await row(5).innerText()), await row(6).innerText()); await p.foto('ruas-1');
    await row(6).locator('button', { hasText: 'Foi feita' }).click(); await sleep(300);
    const c = p.db.calls.find((x) => x.at === 'rpc/ruas_corrigir'); check('ruas: corrigir manda só a rua, com a conta refeita', c?.body.p_marcas['6'] === true && c.body.p_feito === 12, JSON.stringify(c ?? null)); check('ruas: 10 de 78', /10 de 78 ruas/.test(await text(p, '.rt-head')), await text(p, '.rt-head'));
    await row(6).locator('button', { hasText: 'Desfazer' }).click(); await sleep(200); check('ruas: desfaz a correção', /9 de 78 ruas/.test(await text(p, '.rt-head')));
    await p.locator('.rt-streets .check input').check(); check('ruas: só as que faltam', (await p.locator('.rt-streets tbody tr').count()) === 69, String(await p.locator('.rt-streets tbody tr').count()));
    await p.locator('.rt-streets button', { hasText: 'Voltar' }).click(); check('ruas: volta ao painel', !(await p.locator('.rt-streets').count()));
    await p.context().close();
    // fechar o plantio pergunta as mudas, com a conta das linhas
    const plant = { ...orders.at(-1), id: uid(960), campo: 't1', tipo: 'Plantio', numero: '246299', aberta: true }, a = await open('editor', { extra: { route: (at, q, u) => (at === 'ordens' ? [plant] : at === 'servicos' || at === 'servicos_pintura' ? [] : route(at, q, u)) } });
    await menu(a, 'Registro de OS'); await a.foto('mudas-0'); await a.locator('.close-os').first().click();
    const m = a.locator('.os-close label', { hasText: 'Mudas plantadas' }); await m.waitFor(); check('mudas: já vem a conta das linhas', +(await m.locator('input').inputValue()) > 29000 && /cabem/.test(await m.innerText()), await m.locator('input').inputValue()); await a.foto('mudas');
    await a.context().close();
  };
  tests.falhas = async () => {
    const put = (pts) => { let t = '', x = 0, y = 0; const one = (v) => { let k = v < 0 ? -v * 2 - 1 : v * 2; for (; k > 127; k = Math.floor(k / 128)) t += String.fromCharCode((k % 128) + 128); t += String.fromCharCode(k); }; one(pts.length); for (const [a, b] of pts) { const p = Math.round(a * 100), q = Math.round(b * 100); one(p - x); one(q - y); x = p; y = q; } return Buffer.from(t, 'latin1').toString('base64'); };
    // seis linhas de sul a norte, a cada 4 m
    const set = { id: 't1', o: [X, Y], em: '2026-01-01T00:00:00Z', dist: 4, pes: 0.7, angulo: 0, l: Array.from({ length: 6 }, (_, i) => ({ n: i + 1, p: put([[2 + i * 4, -H + 1], [2 + i * 4, -1]]) })) };
    const job = (nome, k) => ({ ...services[2], id: uid(k), tipo: 'outro', status: 'programado', nome, bracal: true, largura: 3, feito: 0, fim_em: null, terminou_em: null, inicio_em: null, criado_em: now, mudou_em: now, safra: 's1', ordem: null, dia: new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), operador: id, equipe: [{ id, nome: 'João Reis' }], fazendo: null, contorno: box(0, 0) });
    const all = [], lines = [{ servico: uid(970), linha: 3, pessoa: uid(99), nome: 'Pedro Dias', feita: false }, { servico: uid(970), linha: 4, pessoa: uid(99), nome: 'Pedro Dias', feita: false }]; let jobs = [job('Contar falhas', 970)];
    const save = (b) => { for (const x of b.p_ops) { if (x.t === 'falha' && !all.some((g) => g.id === x.id)) all.push({ id: x.id, campo: 't1', linha: x.l, lng: x.lng, lat: x.lat, servico: b.p_servico, contada_nome: 'João Reis', contada_em: x.em, plantada_em: null, plantada_nome: null, plantio: null }); if (x.t === 'tira') all.splice(all.findIndex((g) => g.id === x.id), 1); if (x.t === 'planta') { const g = all.find((g) => g.id === x.id); if (g) Object.assign(g, { plantada_em: x.em, plantada_nome: 'João Reis', plantio: b.p_servico }); } if (x.t === 'linha') for (const l of x.ls) { const o = lines.find((y) => y.servico === b.p_servico && y.linha === l); if (o) o.feita ||= x.feita; else lines.push({ servico: b.p_servico, linha: l, pessoa: id, nome: 'João Reis', feita: x.feita }); } } return b.p_ops.length; };
    const route = (at, q) => (at === 'maps_plugin_items' && q.method() === 'GET' ? [{ kind: 'rows', id: 't1', data: set, deleted: false, created_at: now, updated_at: now }] : at === 'servicos' ? (/object\+json/.test(q.headers().accept ?? '') ? jobs[0] : jobs) : at === 'servicos_pintura' ? [] : at === 'falhas' ? all : at === 'falhas_linhas' ? lines : at === 'rpc/falhas_gravar' ? save(q.postDataJSON()) : undefined);
    const p = await open('operador', { phone: true, extra: { route } }), ctx = p.context(), at = (x, y) => ({ longitude: X + x / mx, latitude: Y + y / 110574, accuracy: 4 });
    await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation(at(4, -H + 8));
    const start = async () => { await p.locator('.op-ball, .op-nav .ball, .op-nav button', { hasText: /Próximo|Iniciar/ }).first().click(); await sleep(800); if (!(await p.locator('.gc').count())) { const b = p.locator('.op-nav button', { hasText: /Iniciar|Continuar/ }).first(); if (await b.count()) await b.click(); } await p.locator('.gc').waitFor(); };
    await start(); await sleep(600);
    check('falhas: sugere a dupla mais perto', /1 e 2/.test(await text(p, '.gc-pick')), await text(p, '.gc')); await p.foto('falhas-1');
    await p.locator('.gc-go').click(); await sleep(300); const big = () => p.locator('.gc-big button').allInnerTexts();
    check('falhas: subindo, a 1 fica na esquerda', /Linha 1/.test((await big())[0]) && /Linha 2/.test((await big())[1]), (await big()).join('|'));
    await ctx.setOffline(true);
    await p.locator('.gc-big button').first().click(); await ctx.setGeolocation(at(4, -H + 20)); await sleep(300); await p.locator('.gc-big button').first().click(); await p.locator('.gc-big button').last().click(); await p.locator('.gc-big button').last().click(); await p.locator('.gc-two button', { hasText: 'Desfazer' }).click(); await sleep(200);
    check('falhas: conta por linha, e desfaz', /2 falhas/.test((await big())[0]) && /1 falha$/.test((await big())[1].trim()), (await big()).join('|')); check('falhas: três ao todo', /3 falhas/.test(await text(p, '.gc header')), await text(p, '.gc header')); await p.foto('falhas-2');
    await p.locator('.gc-two button', { hasText: 'Terminei' }).click(); await sleep(200); check('falhas: pula a dupla do Pedro', /5 e 6/.test(await text(p, '.gc-pick')), await text(p, '.gc-pick'));
    await ctx.setGeolocation(at(20, -6)); await sleep(500); await p.locator('.gc-go').click(); await ctx.setGeolocation(at(20, -14)); await sleep(500);
    check('falhas: voltando, a 6 fica na esquerda', /Linha 6/.test((await big())[0]) && /Linha 5/.test((await big())[1]), (await big()).join('|')); await p.locator('.gc-big button').first().click(); await sleep(200); await p.foto('falhas-3');
    check('falhas: sem sinal, nada saiu', all.length === 0);
    // fecha e abre sem sinal: continua onde estava
    await ctx.setOffline(false); await p.route(/supabase\.co/, (r) => r.abort()); await p.reload(); await sleep(1500); check('falhas: sem internet, reabre com o que marcou', await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).queue.length, `syncronag-maps:falhas:${id}`) >= 7);
    await p.unroute(/supabase\.co/); await p.context().close();
    // o sinal voltou, e o Escritório vê
    all.length = 0; let n = 0; const g = (linha, y) => ({ id: uid(800 + n++), campo: 't1', linha, lng: X + (2 + (linha - 1) * 4) / mx, lat: Y - y / 110574, servico: uid(970), contada_nome: n % 2 ? 'João Reis' : 'Pedro Dias', contada_em: now, plantada_em: null, plantada_nome: null, plantio: null }); all.push(...[20, 40, 80].map((y) => g(2, y)), g(5, 60), g(5, 90));
    const e = await open('editor', { extra: { route } }); await e.locator('.search input').fill('CA20'); await e.keyboard.press('Enter'); await e.locator('.rt-info').waitFor(); check('ficha: mudas para repor', /5 em 2 linhas/.test(await text(e, '.rt-info')), await text(e, '.rt-info'));
    await e.locator('.rt-info button', { hasText: 'Ver falhas' }).click(); await e.locator('.rt-gaps').waitFor(); await sleep(1300); const gap = await text(e, '.rt-gaps'); for (const w of ['Mudas para repor 5', 'em 2 de 6 linhas', 'Linha 2 3 falhas', 'com 10% de sobra 6 mudas', 'Contado por João e Pedro', 'Mandar replantio', 'Baixar lista']) check(`falhas no computador: ${w}`, gap.includes(w), gap); await e.foto('falhas-4');
    const [file] = await Promise.all([e.waitForEvent('download'), e.locator('.rt-gaps button', { hasText: 'Baixar lista' }).click()]); check('falhas: lista para baixar', fs.readFileSync(await file.path(), 'utf8').trim().split('\r\n').length === 6);
    await e.locator('.rt-gaps button', { hasText: 'Mandar replantio' }).click(); await e.locator('.os-form').waitFor(); check('falhas: a OS de replantio vem preenchida', (await e.locator('.os-hand [aria-pressed=true]').innerText()) === 'Replantio', await text(e, '.os-hand')); check('os: Contar falhas aparece no talhão com linhas', /Contar falhas/.test(await text(e, '.os-hand'))); await e.context().close();
    // replantio: Plantei pega a falha mais perto da linha
    jobs = [job('Replantio', 971)]; const r = await open('operador', { phone: true, extra: { route } }); await r.context().grantPermissions(['geolocation']); await r.context().setGeolocation(at(8, -78)); const old = p; void old;
    await r.locator('.op-nav button', { hasText: /Próximo|Iniciar/ }).first().click(); await sleep(800); if (!(await r.locator('.gc').count())) await r.locator('.op-nav button', { hasText: 'Iniciar' }).first().click(); await r.locator('.gc').waitFor(); await sleep(500);
    check('replantio: começa onde falta', /1 e 2|2 e 3/.test(await text(r, '.gc-pick')) && /faltam 5/.test(await text(r, '.gc header')), await text(r, '.gc')); await r.locator('.gc-go').click(); await sleep(400); check('replantio: Plantei no lugar do +1', /Plantei/.test(await text(r, '.gc-big')) && !/\+1/.test(await text(r, '.gc-big'))); await r.foto('replantio');
    await r.locator('.gc-big button', { hasText: 'Linha 2' }).click(); for (let i = 0; i < 30 && !all.some((x) => x.plantada_em); i++) await sleep(250); check('replantio: a falha certa fica verde', all.filter((x) => x.plantada_em).map((x) => x.id).join() === all[2].id, JSON.stringify(all.filter((x) => x.plantada_em))); check('replantio: faltam 2 na linha 2', /faltam 2/.test(await text(r, '.gc-big')), await text(r, '.gc-big'));
    await r.context().close();
  };
  tests.semvideo = async () => {
    // o navegador sem aceleração de vídeo: o mapa explica, e o resto funciona
    const p = await open('editor', { map: false, extra: { before: () => { const old = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : old.call(this, k, ...a); }; } } });
    await p.locator('.no-map').waitFor(); check('sem vídeo: diz o que fazer', /aceleração/.test(await text(p, '.no-map')) && !(await p.locator('.login').count()), await text(p, 'body')); await p.foto('sem-video');
    await menu(p, 'Histórico de OS'); await p.locator('.blue-folders button').first().waitFor(); check('sem vídeo: as ordens abrem', (await p.locator('.blue-folders button').count()) >= 4); await p.locator('dialog[open] button', { hasText: 'Mapa' }).first().click();
    await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await sleep(400); check('sem vídeo: a ficha abre', /CA20/.test(await text(p, 'aside'))); await p.locator('.tools button', { hasText: 'Enquadrar' }).click(); await p.locator('.tools button', { hasText: 'Linhas' }).click(); await p.locator('.rt-list li button').first().click(); await p.locator('.rt-list .primary').click(); await sleep(500); check('sem vídeo: nenhuma tela cai', await p.locator('.rt-bar').isVisible() && !(await p.locator('.login').count()));
    await p.context().close();
  };
  tests.fechar = async () => {
    // a sessão acaba com um enquadramento agendado: o mapa sai sem erro na página
    let out = false; const p = await open('editor', { extra: { route: (at) => (out && at === 'rpc/meu_perfil' ? null : out && at === 'rpc/minha_etapa' ? { chefia: false, empresa: 'Fazenda Teste' } : out && at === 'rpc/falta_codigo' ? false : undefined) } });
    for (let i = 0; i < 6; i++) await p.locator('.tools button', { hasText: 'Enquadrar' }).click(); out = true;
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); const t = setInterval(() => document.querySelector('.tools button:last-child')?.click(), 5); setTimeout(() => clearInterval(t), 4000); });
    await p.locator('.map-canvas').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {}); await sleep(500); check('sessão encerrada: o mapa fecha limpo', !(await p.locator('.map-canvas').count()), (await text(p, 'body')).slice(0, 200)); await p.context().close();
  };
  tests.visual = async () => {
    // faixa antiga da rede de energia, uma linha nova, a divisa e a mata por cima do talhão
    const P = (id, type, coordinates) => ({ kind: 'places', id, data: { id, farmId: 'f1', type, name: '', phone: '', notes: '', geometry: { type: 'Polygon', coordinates: [coordinates] } }, deleted: false, created_at: now, updated_at: now }), up = Array.from({ length: 12 }, (_, i) => [X + 0.0002 + i * 0.0005, Y - 0.001 - (i % 3) * 0.0001]), strip = [...up, ...up.map(([x, y]) => [x, y - 0.00004]).reverse(), up[0]];
    const special = [P('w1', 'mata', [[X + 0.0005, Y - 0.0004], [X + 0.0025, Y - 0.0004], [X + 0.0025, Y - 0.002], [X + 0.0005, Y - 0.002], [X + 0.0005, Y - 0.0004]]), P('e1', 'energia', strip), P('d1', 'divisa', [[X - 0.0004, Y + 0.0004], [X + 0.0068, Y + 0.0004], [X + 0.0068, Y - 0.0056], [X - 0.0004, Y - 0.0056], [X - 0.0004, Y + 0.0004]])], notes = [];
    const route = (at, q) => (at === 'maps_plugin_items' && q.method() === 'GET' ? special : at === 'avisos' ? notes : at === 'avisos_lidos' ? [] : undefined), p = await open('editor', { extra: { route } }), side = () => text(p, 'aside'), box = (l) => p.locator('aside label.check', { hasText: l }).locator('input');
    await sleep(900); await p.foto('visual-1-mapa');
    check('mostrar: divisa separada das áreas especiais', (await box('Divisa da propriedade').isChecked()) && (await box('Áreas especiais').isChecked()) && (await box('Trajeto').first().isChecked()), await side());
    await box('Divisa da propriedade').uncheck(); await sleep(300); check('desligar a divisa não mexe no resto', (await box('Áreas especiais').isChecked()) && (await box('Trajeto').first().isChecked())); await p.foto('visual-2-sem-divisa'); await box('Divisa da propriedade').check();
    check('lado do computador sem as listas', !/Especiais|Talhões|Arquivados/.test((await p.locator('aside h2, aside h3').allInnerTexts()).join()), (await p.locator('aside h2, aside h3').allInnerTexts()).join()); await menu(p, 'Talhões e áreas'); await p.foto('visual-11-listas'); await p.locator('.spots button', { hasText: 'Energia' }).click(); await p.locator('.place-title').waitFor(); const head = await text(p, '.field-head'); check('rede: medida em metros, e não em hectares', /\d m\b|km/.test(head) && !/ ha\b/.test(head), head); check('rede: ajusta a linha', /Ajustar a linha/.test(await side()));
    await p.locator('aside button', { hasText: 'Ajustar a linha' }).click(); await p.locator('.help').waitFor(); check('rede: no ajuste, Salvar linha', /Salvar linha/.test(await text(p, '.help')), await text(p, '.help')); await sleep(600); await p.foto('visual-3-ajuste'); await p.locator('.help .primary').click(); await sleep(600);
    let sent = null; for (let i = 0; i < 30 && !sent; i++) { sent = p.db.calls.filter((c) => c.at === 'maps_plugin_items').flatMap((c) => [c.body].flat()).find((x) => x.id === 'e1'); await sleep(200); }
    const r = sent?.data.geometry.coordinates[0] ?? []; check('rede: fica guardada como linha que vai e volta', sent?.data.geometry.type === 'Polygon' && r.length % 2 === 1 && r.every((c, i) => c[0] === r[r.length - 1 - i][0] && c[1] === r[r.length - 1 - i][1]), JSON.stringify(sent?.data.geometry ?? null).slice(0, 200));
    // desenhar uma nova, de poste em poste
    await p.keyboard.press('Escape'); await p.locator('.tools button', { hasText: 'Especiais' }).click(); await p.locator('.picker button', { hasText: 'Energia' }).click(); check('energia: pergunta se é linha ou área', /Linha.*Área/.test(await text(p, '.power-pick'))); await p.foto('visual-12-escolha'); await p.locator('.power-pick button', { hasText: 'Linha' }).click(); const b = await p.locator('.map-canvas canvas').first().boundingBox();
    check('rede: explica o desenho', /poste em poste/.test(await text(p, '.help')) && (await p.locator('.help .primary').isDisabled())); for (const [x, y] of [[0.3, 0.75], [0.5, 0.6], [0.7, 0.72]]) { await p.mouse.click(b.x + b.width * x, b.y + b.height * y); await sleep(150); }
    await p.foto('visual-4-desenho'); await p.locator('.help .primary').click(); await sleep(700); check('rede: a nova entra na lista', (await p.locator('.place-title', { hasText: 'Energia' }).count()) > 0); await p.foto('visual-5-nova');
    // a área de um painel, estreita de propósito: continua área
    await p.keyboard.press('Escape'); await p.locator('.tools button', { hasText: 'Especiais' }).click(); await p.locator('.picker button', { hasText: 'Energia' }).click(); await p.locator('.power-pick button', { hasText: 'Área' }).click(); check('energia: em área, o botão é outro', /Salvar área/.test(await text(p, '.help')), await text(p, '.help'));
    for (const [x, y] of [[0.25, 0.3], [0.62, 0.3], [0.62, 0.35], [0.25, 0.35]]) { await p.mouse.click(b.x + b.width * x, b.y + b.height * y); await sleep(150); } await p.locator('.help .primary').click(); await sleep(700); check('energia: área tem hectares e contorno', / ha/.test(await text(p, '.field-head')) && /Ajustar contorno/.test(await side()), await text(p, '.field-head'));
    let area = null; for (let i = 0; i < 30 && !area; i++) { area = p.db.calls.filter((c) => c.at === 'maps_plugin_items').flatMap((c) => [c.body].flat()).find((x) => x.data?.forma === 'area'); await sleep(200); } check('energia: a área vai para o servidor como área', area?.data.type === 'energia' && area.data.geometry.coordinates[0].length === 5, JSON.stringify(area ?? null).slice(0, 200)); await p.foto('visual-13-area');
    // trajeto: vermelho só ao desenhar
    await p.locator('aside button', { hasText: 'Voltar' }).first().click().catch(() => {}); await p.locator('.tools button', { hasText: 'Trajeto' }).click(); await p.locator('dialog[open] button', { hasText: 'Desenhar mesmo assim' }).click(); await sleep(600); await p.foto('visual-6-trajeto'); await p.locator('.help button', { hasText: 'Cancelar' }).click();
    // aviso embaixo do sino, sem janela no meio
    notes.push({ id: uid(990), titulo: 'João terminou Pulverização', texto: 'Talhão CA20, 96% feito.', categoria: 'geral', em: now }, { id: uid(991), titulo: 'Tanque baixo', texto: 'Diesel com 10%.', categoria: 'geral', em: now });
    for (const role of ['editor', 'adm', 'diretor']) { const q = await open(role, { extra: { route } }); await q.locator('.bell-card').waitFor(); /* o aviso some sozinho: olhar e tocar em um passo só, senão máquina cheia perde a vez */ const at = await q.evaluate((tap) => { const c = document.querySelector('.bell-card'), b = c.getBoundingClientRect(), r = c.querySelector('.read'), k = r.getBoundingClientRect(), o = { x: b.x, y: b.y, t: c.innerText, meio: document.querySelectorAll('dialog[open]').length, livre: r.contains(document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2)) }; if (tap) r.click(); return o; }, role !== 'editor'); check(`${role}: aviso no canto, e nada no meio da tela`, !at.meio && at.livre && at.x > 1366 * 0.6 && at.y < 90 && /João terminou/.test(at.t) && /e mais 1/.test(at.t), JSON.stringify(at)); if (role === 'editor') { await q.foto('visual-7-aviso'); await q.locator('.bell-card').waitFor({ state: 'detached', timeout: 12000 }); check('aviso some sozinho e o sino guarda', (await text(q, '.bell i')) === '2'); await q.reload(); await sleep(1500); check('aviso já visto não volta', !(await q.locator('.bell-card').count()) && (await text(q, '.bell i')) === '2'); } else { await q.locator('dialog[open]').waitFor(); check(`${role}: tocou, abre a lista`, /Tanque baixo/.test(await text(q, 'dialog[open]'))); } await q.context().close(); }
    const o = await open('operador', { phone: true, extra: { route } }); await o.locator('dialog[open]', { hasText: 'Nova notificação' }).waitFor(); check('operador: continua abrindo, para ele não perder', true); await o.context().close();
    // cadastro: a mesma ficha de Usuários
    const w = { id: uid(980), nome: 'João Reis', cargo: 'Tratorista', usuario: id, ativo: true, tem_salario: false }, prof = { id, empresa: 'zz-mesa', login: 'joao', nome: 'João Reis', papel: 'TECNICO', funcao: 'OPERADOR', ativo: true, excluir_em: null, visto_em: now, versao: '1.75.0', aplicativo: true, aceitou_em: null, vence_em: null, telefone: '19911112222', opera: false, ve_valores: false, setor: 'lavoura' }, me = uid(981);
    const c = await open('editor', { extra: { user: { id: me }, route: (at, q) => (at === 'ordens_funcionarios' ? [w] : at === 'rpc/servico_operadores' ? [{ id, nome: 'João Reis' }] : at === 'perfis' ? (/object\+json/.test(q.headers().accept ?? '') ? prof : [prof]) : at === 'pessoas_fotos' ? null : route(at, q)) } }); await c.locator('.bell-card .shut').click().catch(() => {});
    await menu(c, 'Cadastros'); await c.locator('.fs-list td.c-do button', { hasText: 'Editar' }).first().click(); await c.locator('.photo-field').waitFor(); await sleep(400); const form = await text(c, 'dialog[open]'); check('cadastro: foto, telefone e acesso na mesma tela', /Escolher foto/.test(form) && /Telefone com DDD/.test(form) && /Setor, senha e celular de João/.test(form) && /Salário por mês/.test(form), form.slice(-500)); await c.foto('visual-8-funcionario');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAA8CAIAAACb22+3AAAAOklEQVR4nO3NMQEAMAgAoLmExjGYAe3g4wMFiK58F/7JKhaLxWKxWCwWi8VisVgsFovFYrFYLBaLlwbauAH0WhA0/wAAAABJRU5ErkJggg==', 'base64'); await c.setInputFiles('.photo-field input[type=file]', { name: 'joao.png', mimeType: 'image/png', buffer: png }); for (let i = 0; i < 20 && !c.db.calls.some((x) => x.at === 'rpc/foto_salvar'); i++) await sleep(200); const ph = c.db.calls.find((x) => x.at === 'rpc/foto_salvar')?.body; check('cadastro: a foto sobe dali mesmo', ph?.p_pessoa === id && /^data:image\/jpeg/.test(ph.p_foto ?? ''), JSON.stringify(ph ?? null).slice(0, 120));
    await c.locator('button', { hasText: 'Setor, senha e celular' }).click(); await c.locator('.person-acts').waitFor(); check('cadastro: abre a mesma ficha de Usuários', /Nova senha/.test(await text(c, 'dialog[open]')) && /Bloquear/.test(await text(c, 'dialog[open]'))); await c.foto('visual-9-ficha'); await c.locator('dialog[open] .row button', { hasText: 'Fechar' }).last().click(); await sleep(300); check('cadastro: fechou a ficha, volta ao funcionário', (await c.locator('.photo-field').count()) === 1 && !(await c.locator('.person-acts').count())); await c.context().close();
    await p.context().close();
  };
  tests.planta = async () => {
    const p = await open('editor'); await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await p.locator('.field-head').waitFor();
    const nav = await p.locator('.field-head button', { hasText: 'Navegar' }).boundingBox(), pr = await p.locator('.field-head button', { hasText: 'Imprimir' }).boundingBox(); check('planta: o botão fica ao lado de Navegar', Math.abs(nav.y - pr.y) < 3 && pr.x > nav.x, JSON.stringify([nav, pr])); await p.foto('planta-botao');
    await p.locator('.field-head button', { hasText: 'Imprimir' }).click(); const img = p.locator('.planta-view img'); await img.waitFor(); await sleep(400); { const im = await img.boundingBox(), im2 = await p.locator('.planta-acts button').first().boundingBox(), h = p.viewportSize().height; check('planta: folha e botões na tela sem rolar', im.y + im.height <= h && im2.y > 0 && im2.y + im2.height <= h, JSON.stringify([im, im2, h])); } check('planta: aparece inteira', await img.evaluate((i) => i.complete && i.naturalWidth > 500)); const svg = decodeURIComponent((await img.getAttribute('src')).split(',').slice(1).join(',')); check('planta: dados do talhão', /Café/.test(svg) && /\d,\d\d ha/.test(svg) && /Estrada e carreador/.test(svg) && /Talhões vizinhos/.test(svg), svg.slice(-600)); await p.foto('planta');
    await p.evaluate(() => { window.print = () => { window.__folha = [document.body.classList.contains('printing'), !!document.querySelector('.planta-print img'), document.querySelector('.planta-print style')?.textContent]; }; }); await p.locator('.planta-acts button', { hasText: 'Imprimir' }).click(); await p.waitForFunction(() => window.__folha); const f = await p.evaluate(() => window.__folha); check('planta: manda para a impressora em A4 deitado', f[0] && f[1] && /A4 landscape/.test(f[2]), JSON.stringify(f));
    const [file] = await Promise.all([p.waitForEvent('download'), p.locator('.planta-acts button', { hasText: 'Baixar PDF' }).click()]), pdf = fs.readFileSync(await file.path()); check('planta: baixa em PDF', pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length > 30000 && file.suggestedFilename() === 'planta-ca20.pdf', `${file.suggestedFilename()} ${pdf.length}`); await p.context().close();
    const v = await open('visitante'); await v.locator('.search input').fill('CA20').catch(() => {}); await v.keyboard.press('Enter'); await sleep(500); check('planta: visitante não leva', !(await v.locator('button', { hasText: 'Imprimir' }).filter({ visible: true }).count())); await v.context().close();
  };
  // o recado de que deu certo tem de estar à vista, por cima da tela que estiver aberta
  // quem está fora da janela aberta não recebe toque, então a prova é pela foto: sem o recado, a imagem naquele lugar muda
  const dito = async (p) => { const t = p.locator('.said'); await t.waitFor({ timeout: 6000 }).catch(() => {}); if (!(await t.count())) return 'nenhum recado'; await sleep(250); const b = await t.boundingBox(), v = p.viewportSize(); if (!b || b.x < 0 || b.y < 0 || b.x + b.width > v.width || b.y + b.height > v.height) return `fora da tela ${JSON.stringify(b)}`; const clip = { x: b.x + 6, y: b.y + 6, width: b.width - 12, height: b.height - 12 }, a = await p.screenshot({ clip }), said = (await t.innerText()).replace(/\s+/g, ' ').trim(); await t.evaluate((e) => { e.style.visibility = 'hidden'; }); const z = await p.screenshot({ clip }); await t.evaluate((e) => { e.style.visibility = ''; }).catch(() => {}); return a.equals(z) ? `escondido: ${said}` : said; };
  const kit = (over = {}) => { const gear = [], items = [], firms = []; return (at, q, u) => { const own = over[at]; if (own !== undefined) return typeof own === 'function' ? own(q, u) : own; const body = q.method() !== 'GET' ? [q.postDataJSON?.()].flat()[0] : null; for (const [t, l] of [['ordens_equipamentos', gear], ['estoque_itens', items]]) if (at === t) { if (q.method() === 'POST') l.push({ ativo: true, saldo: 0, custo: 0, minimo: null, consumo: null, horimetro: null, largura: null, ...body, id: body.id ?? uid(600 + l.length) }); return q.method() === 'GET' ? l : []; } if (at === 'rpc/empresa_salvar') { firms.push({ id: body.p_id, nome: body.p.nome, cidade: '', ativo: true, tipo: body.p.tipo }); return null; } if (at === 'armazens') return firms; if (at === 'ordens_funcionarios') return [{ id: uid(90), nome: 'João Reis', cargo: 'Tratorista', usuario: id, ativo: true, tem_salario: true }]; return q.method() !== 'GET' && /^rpc\/(conta|ordem_excluir|estoque)/.test(at) ? null : undefined; }; };
  tests.avisos = async () => {
    const said = {};
    const p = await open('editor', { extra: { route: kit() } }); await menu(p, 'Histórico de OS'); await p.locator('.blue-folders button', { hasText: 'CA20' }).click(); await p.locator('.fs-tabs button', { hasText: 'Contas' }).click(); const ins = p.locator('tr:has(button:has-text("Lançar")) input'), v = ['15/12/2026', 'Frete do adubo', 'Transportadora', '123', '250,00']; for (let i = 0; i < 5; i++) await ins.nth(i).fill(v[i]);
    await p.locator('button', { hasText: 'Lançar' }).last().click(); check('aviso: conta lançada aparece por cima da pasta', /^Conta lançada/.test(said.a = await dito(p)), said.a); await p.foto('aviso-conta'); await p.context().close();
    const c = await open('editor', { extra: { route: kit() } }); await menu(c, 'Cadastros'); await c.locator('[role=tab]', { hasText: 'Máquinas' }).click(); await c.locator('button.primary', { hasText: 'Cadastrar' }).click(); await c.locator('input[name=nome]').fill('John Deere 6125J'); await c.locator('dialog[open] form button.primary').click(); check('aviso: máquina cadastrada', /^John Deere 6125J cadastrado/.test(said.a = await dito(c)), said.a); await c.foto('aviso-maquina'); await c.context().close();
    const e = await open('editor', { extra: { route: kit() } }); await menu(e, 'Estoque'); await e.locator('button', { hasText: 'Cadastrar produto' }).click(); await e.locator('input[name=nome]').fill('Glifosato'); await e.locator('dialog[open] form button.primary').click(); check('aviso: produto cadastrado', /^Glifosato cadastrado no estoque/.test(said.a = await dito(e)), said.a); await e.context().close();
    const o = await open('editor', { extra: { route: kit() } }); await menu(o, 'Registro de OS'); const more = o.locator('td.do button', { hasText: /^Mais$/ }); check('OS: Mais cabe na tela do notebook', await more.evaluate((b) => { const r = b.getBoundingClientRect(), s = b.closest('.os-sheet').getBoundingClientRect(); return r.right <= Math.min(innerWidth, s.right) + 1; })); await o.foto('os-mais'); await more.click(); await o.locator('[role=menuitem]', { hasText: 'Excluir' }).click(); await o.locator('button', { hasText: 'Excluir OS' }).click(); check('aviso: OS excluída', /^OS 246230 excluída/.test(said.a = await dito(o)), said.a); await o.context().close();
    const f = await open('editor', { phone: true, extra: { route: kit() } }); await f.locator('.op-nav button', { hasText: 'Tonéis' }).last().click(); await f.locator('button', { hasText: 'Cadastrar empresa' }).click(); await f.locator('input[name=nome]').fill('Coop Nova'); await f.locator('dialog[open] select[name=tipo]').selectOption({ index: 1 }); await f.locator('label', { hasText: 'CNPJ' }).locator('input').fill('11222333000181'); await f.locator('dialog[open] form button.primary').click(); check('aviso: empresa cadastrada, no celular', /^Coop Nova cadastrada/.test(said.a = await dito(f)), said.a); await f.foto('aviso-celular'); await f.context().close();
  };
  tests.sair = async () => {
    const p = await open('editor', { extra: { route: kit() } }); await menu(p, 'Registro de OS'); await p.locator('button', { hasText: 'Nova OS' }).click(); await p.locator('.os-form').waitFor();
    await p.locator('.solo-page > header button').click(); check('OS vazia: sai sem perguntar', !(await p.locator('.os-form').count())); await p.locator('button', { hasText: 'Nova OS' }).click(); await p.locator('.os-form textarea').last().fill('Perto da represa');
    for (const how of ['voltar', 'esc', 'cancelar']) { if (how === 'voltar') await p.locator('.solo-page > header button').click(); else if (how === 'esc') await p.keyboard.press('Escape'); else await p.locator('.os-form button', { hasText: /^Cancelar$/ }).click(); await p.locator('dialog[open]', { hasText: 'Sair sem salvar?' }).last().waitFor({ timeout: 4000 }).catch(() => {}); check(`OS preenchida: ${how} pergunta antes`, await p.locator('button', { hasText: 'Continuar preenchendo' }).count() === 1); if (how === 'voltar') await p.foto('sair-os'); await p.locator('button', { hasText: 'Continuar preenchendo' }).click(); check(`OS preenchida: ${how}, continua como estava`, (await p.locator('.os-form textarea').last().inputValue()) === 'Perto da represa'); }
    await p.locator('.solo-page > header button').click(); await p.locator('button', { hasText: /^Sair sem salvar$/ }).click(); check('OS: sair sem salvar volta para a lista', !(await p.locator('.os-form').count()) && (await p.locator('.os-sheet').count()) === 1); await p.keyboard.press('Escape');
    await menu(p, 'Cadastros'); await p.locator('[role=tab]', { hasText: 'Máquinas' }).click(); const abre = () => p.locator('button.primary', { hasText: 'Cadastrar' }).click(), modal = p.locator('dialog[open]:has(input[name=nome])'); await abre(); check('janela: o cursor começa no primeiro campo, e não no X', await p.evaluate(() => document.activeElement?.tagName === 'SELECT' || document.activeElement?.tagName === 'INPUT')); await p.keyboard.press('Escape'); await sleep(200); check('cadastro vazio: Esc fecha direto', !(await modal.count()));
    await abre(); await p.locator('input[name=nome]').fill('Valtra'); await p.keyboard.press('Escape'); check('cadastro: Esc pergunta antes', await p.locator('button', { hasText: 'Continuar preenchendo' }).count() === 1); await p.locator('button', { hasText: 'Continuar preenchendo' }).click(); check('cadastro: não perdeu', (await p.locator('input[name=nome]').inputValue()) === 'Valtra'); await modal.locator('.modal-x').click(); check('cadastro: o X também pergunta', await p.locator('button', { hasText: 'Continuar preenchendo' }).count() === 1); await p.locator('button', { hasText: /^Sair sem salvar$/ }).click(); await sleep(200); check('cadastro: saiu', !(await modal.count())); await p.context().close();
  };
  tests.estreito = async () => {
    // nada encavalado: nenhum texto por baixo de botão, nada para fora, em três tamanhos de celular
    const limpo = (p, q) => p.evaluate((q) => { const out = []; for (const li of document.querySelectorAll(q)) { const b = [...li.querySelectorAll('button')].map((x) => x.getBoundingClientRect()), w = li.getBoundingClientRect(); for (const x of b) if (x.right > w.right + 1 || x.left < w.left - 1) out.push('botão para fora'); for (const e of li.querySelectorAll('span, small, b')) { if (e.closest('button') || e.querySelector('button') || !e.textContent.trim()) continue; const r = document.createRange(); r.selectNodeContents(e); for (const t of r.getClientRects()) if (b.some((x) => t.left < x.right - 1 && t.right > x.left + 1 && t.top < x.bottom - 1 && t.bottom > x.top + 1)) out.push(`"${e.textContent.slice(0, 20)}" sob botão`); if (e.getBoundingClientRect().height > 130) out.push(`"${e.textContent.slice(0, 20)}" espremido`); } } return [...new Set(out)].slice(0, 5); }, q);
    for (const width of [360, 393, 430]) for (const jeito of ['cronograma', 'lista']) { const p = await open('editor', { phone: true, extra: { route: kit(), user: { jeito } } }); await p.setViewportSize({ width, height: 800 }); const mais = async (l) => { await p.locator('.op-nav button', { hasText: 'Mais' }).last().click(); await p.locator('.more-grid button', { hasText: l }).first().click(); await sleep(350); }; await mais(jeito === 'lista' ? 'Novo serviço' : 'Registro de OS'); await p.locator('.job-cards li').first().waitFor(); const a = await limpo(p, '.job-cards li'); check(`celular ${width}, ${jeito}: OS legível`, !a.length, a.join('; ')); await p.locator('.job-card').first().click(); const two = await p.locator('.job-acts button:not(.close-os, .all)').evaluateAll((l) => l.slice(0, 2).map((b) => Math.round(b.getBoundingClientRect().top))); check(`celular ${width}, ${jeito}: botões de dois em dois`, two[0] === two[1], two.join()); if (width === 393) await p.foto(`celular-os-${jeito}`); await p.keyboard.press('Escape'); await p.locator('.job-sheet').waitFor({ state: 'detached' }); if (jeito === 'lista') { check('a tela da lista se chama Serviços', /^Serviços$/.test((await text(p, '.solo-page h1')).trim()), await text(p, '.solo-page h1')); await p.keyboard.press('Escape'); await mais('Propriedades'); const b = await limpo(p, '.registry li'); check(`celular ${width}: Propriedades legível`, !b.length, b.join('; ')); if (width === 393) await p.foto('celular-propriedades'); await p.keyboard.press('Escape'); await mais('Talhões e áreas'); const d = await p.evaluate(() => { const x = document.querySelector('dialog[open]'), r = x.getBoundingClientRect(); return [x.scrollWidth <= x.clientWidth + 1, r.width > innerWidth - 40, x.querySelectorAll('.list button').length]; }); check(`celular ${width}: Talhões e áreas inteira e já aberta`, d[0] && d[1] && d[2] === 4, JSON.stringify(d)); if (width === 393) await p.foto('celular-talhoes'); await p.keyboard.press('Escape'); await mais('Histórico de trabalho'); const w = (await p.locator('#os-search').boundingBox()).width; check(`celular ${width}: a busca usa a linha inteira`, w > width - 60, String(w)); if (width === 393) await p.foto('celular-busca'); } await p.context().close(); }
    const o = await open('operador', { phone: true }); const nav = await o.locator('.op-nav button').evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().width))); check('operador: botões de baixo do mesmo tamanho', nav.length === 4 && Math.max(...nav) - Math.min(...nav) < 4, nav.join()); await o.foto('celular-operador'); await o.context().close();
  };
  tests.detalhes = async () => {
    const p = await open('editor'); const aside = p.locator('aside'); check('culturas: só as que têm área', (await aside.locator('.legend li').count()) === 2, String(await aside.locator('.legend li').count())); await aside.locator('.idle-crops').click(); check('culturas: o botão mostra as outras', (await aside.locator('.legend li').count()) > 10); await aside.locator('.idle-crops').click(); await p.foto('detalhes-mapa');
    const cut = await p.evaluate(() => [...document.querySelectorAll('header .pick select')].map((s) => { const c = document.createElement('canvas').getContext('2d'), y = getComputedStyle(s); c.font = y.font; return Math.round(s.clientWidth - parseFloat(y.paddingLeft) - parseFloat(y.paddingRight) - c.measureText(s.selectedOptions[0].text).width); })); check('no notebook, fazenda e safra aparecem inteiras', cut.every((x) => x >= 14), cut.join());
    const hints = await p.evaluate(() => [...document.querySelectorAll('.maplibregl-ctrl button')].map((b) => b.title || b.getAttribute('aria-label') || '')); check('dicas do mapa em português', hints.includes('Mostrar onde eu estou') && hints.includes('Aproximar') && !hints.some((h) => /Zoom|Find|Toggle|Drag/.test(h)), hints.join(' | '));
    await p.click('.burger'); check('menu: pendência em bolinha', await p.locator('.side nav button i').first().evaluate((i) => { const s = getComputedStyle(i); return s.backgroundColor === 'rgb(210, 50, 31)' && s.fontStyle === 'normal'; })); await p.foto('detalhes-menu'); await p.keyboard.press('Escape');
    await p.locator('.search input').fill('CA20'); await p.keyboard.press('Enter'); await p.locator('.field-head').waitFor(); check('ficha: antes de mudar, só explica', /Salva sozinho/.test(await text(p, '.saved-mark'))); await p.locator('aside label', { hasText: 'Variedade' }).locator('input').fill('Catucaí'); await p.locator('.saved-mark.ok').waitFor({ timeout: 15000 }).catch(() => {}); check('ficha: depois de salvar, diz a hora', /^Salvo às \d\dh\d\d$/.test((await text(p, '.saved-mark')).trim()), await text(p, '.saved-mark')); await p.foto('detalhes-salvo'); await p.locator('aside button', { hasText: 'Voltar' }).first().click();
    await menu(p, 'Resumo da fazenda'); check('janela comum tem X', (await p.locator('dialog[open] > header > .modal-x').count()) === 1); await p.foto('detalhes-x'); await p.locator('dialog[open] .modal-x').click(); await sleep(200); check('o X fecha', !(await p.locator('dialog[open]').count())); await menu(p, 'Auditoria'); await p.locator('dialog[open]', { hasText: 'Escolha outras datas' }).waitFor({ timeout: 6000 }).catch(() => {}); check('auditoria vazia diz o que fazer', /Escolha outras datas/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]')); await p.context().close();
    const t = await open('editor', { extra: { route: (at, q) => (/^(toneis|armazens)/.test(at) ? 'CAIU' : undefined) } }); await menu(t, 'Silos e tonéis'); await t.locator('.retry').nth(1).waitFor({ timeout: 25000 }).catch(() => {}); const said = await text(t, '.solo-page'); check('silos sem internet: não diz que não há nenhum', /Não consegui carregar os silos/.test(said) && /Não consegui carregar as empresas/.test(said) && !/Nenhum ainda/.test(said) && !/Carregando\./.test(said), said); await t.foto('detalhes-silos'); await t.context().close();
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'pt-BR', serviceWorkers: 'block' }), g = await ctx.newPage(); await g.route(/supabase|arcgis|esri|versao/, (r) => r.abort()); await g.goto(url); await g.locator('input[name=senha]').fill('minhasenha1'); check('senha começa escondida', (await g.locator('input[name=senha]').getAttribute('type')) === 'password'); await g.locator('[aria-label="Mostrar a senha"]').click(); check('o olho mostra a senha', (await g.locator('input[name=senha]').getAttribute('type')) === 'text' && (await g.locator('input[name=senha]').inputValue()) === 'minhasenha1'); if (FOTOS) await g.screenshot({ path: path.join(FOTOS, 'detalhes-senha.png') }); await ctx.close();
  };
  // segunda revisão: o que perdia trabalho, escondia botão ou enganava
  tests.perder = async () => {
    const p = await open('editor'), m = await p.locator('.map-canvas').boundingBox(), draw = async (l) => { await p.locator('.tools button', { hasText: 'Desenhar' }).click(); await sleep(600); for (const [x, y] of l) { await p.mouse.click(m.x + m.width * x, m.y + m.height * y); await sleep(120); } };
    await draw([[0.75, 0.6], [0.85, 0.6], [0.85, 0.75]]); await p.locator('.help button', { hasText: 'Cancelar' }).click();
    check('cancelar o desenho pergunta antes', /Sair sem salvar/.test(await text(p, 'dialog[open]'))); await p.locator('dialog[open] button', { hasText: 'Continuar desenhando' }).click(); check('e continua com os pontos', await p.locator('.help button.primary').isEnabled());
    await p.locator('.help button', { hasText: 'Cancelar' }).click(); await p.locator('dialog[open] button', { hasText: 'Sair sem salvar' }).click(); await sleep(300); check('ou sai', !(await p.locator('.help').count()));
    const area = () => text(p, 'aside .total'), before = await area(); await draw([[0.4, 0.2], [0.62, 0.2], [0.62, 0.4], [0.4, 0.4]]); await p.locator('.help button.primary').click(); await sleep(300);
    check('talhão em cima de outro avisa', /passa por cima do CA20/.test(await text(p, 'dialog[open]')) && /ha repetidos/.test(await text(p, 'dialog[open]')), await text(p, 'dialog[open]')); await p.locator('dialog[open] button', { hasText: 'Tirar a parte repetida' }).click(); await sleep(500);
    check('talhão novo dá recado', /criado: \d/.test(await text(p, '.toast')), await text(p, '.toast')); await p.locator('aside button', { hasText: 'Voltar' }).first().click(); const n = (t) => +t.match(/([\d.,]+) ha/)[1].replace(',', '.'); check('a área não soma duas vezes', n(await area()) - n(before) < 1, `${before} ${await area()}`);
    await p.locator('aside button', { hasText: 'Nova cultura' }).click(); await p.locator('dialog[open] input').fill('CAFE'); check('cultura repetida avisa', /já existe/.test(await text(p, 'dialog[open]'))); await p.locator('dialog[open] input').fill('Mandioca'); await p.locator('dialog[open] button.primary').click(); await sleep(300); check('cultura nova fica à vista', /Mandioca/.test(await text(p, '.legend')) && /Mandioca criada/.test(await text(p, '.toast')));
    await menu(p, 'Propriedades'); await p.locator('dialog[open] [role=tab]', { hasText: 'Culturas' }).click(); const soja = p.locator('.registry li', { has: p.locator('input[value="Soja"]') }); await soja.locator('button', { hasText: 'Excluir' }).click(); check('excluir cultura diz e deixa desfazer', !(await soja.count()) && /Soja excluída/.test(await text(p, 'dialog[open] .done'))); await p.locator('dialog[open] button', { hasText: 'Desfazer' }).click(); await sleep(200); check('desfazer traz a cultura de volta', (await soja.count()) === 1);
    await p.locator('dialog[open] [role=tab]', { hasText: 'Safras' }).click(); const first = p.locator('.registry li input').first(), was = await first.inputValue(); await first.fill(''); check('safra sem nome avisa', /precisa de um nome/.test(await text(p, 'dialog[open]'))); await p.locator('dialog[open] button', { hasText: 'Concluir' }).click(); await sleep(300); check('e o nome antigo continua', (await p.locator('header .pick select').nth(1).locator('option').allInnerTexts()).includes(was)); await p.context().close();
  };
  tests.culpa = async () => {
    const p = await open('editor'); await sleep(300); await p.route(/supabase\.co/, (r) => r.fulfill({ status: r.request().method() === 'OPTIONS' ? 200 : 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '{}' }));
    for (const l of ['Cadastros', 'Estoque', 'Usuários da empresa', 'Perdas', 'Auditoria']) { await menu(p, l); await p.locator('dialog[open] .retry').first().waitFor({ timeout: 9000 }); const t = await text(p, 'dialog[open] .retry >> nth=0'); check(`${l}: culpa o servidor e deixa tentar de novo`, /defeito é no servidor/.test(t) && /Tentar de novo/.test(t) && !/Verifique/.test(t), t); for (let i = 0; i < 2; i++) { await p.keyboard.press('Escape'); await sleep(120); } }
    await p.context().setOffline(true); await sleep(200); check('sem internet, o topo diz na hora', /Sem conexão/.test(await text(p, 'header .status'))); await p.context().close();
  };
  tests.apertado = async () => {
    const small = (h) => ({ viewport: { width: 360, height: h }, screen: { width: 360, height: h } }), free = (p, sel) => p.evaluate((q) => { const e = document.querySelector(q); if (!e) return 'não achei'; const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (h === e || e.contains(h)) ? '' : `coberto por ${h?.className}`; }, sel);
    const o = await open('operador', { phone: true }); await o.setViewportSize(small(640).viewport); await o.locator('.op-nav button', { hasText: 'Próximo' }).click(); await sleep(500); check('"Mudaram o meu serviço" fica livre do botão redondo', !(await free(o, '.op-list .op-links button')), await free(o, '.op-list .op-links button')); await o.context().close();
    const e = await open('editor', { phone: true }); await e.setViewportSize(small(740).viewport); await sleep(300); const m = await e.locator('.map-canvas').boundingBox(); await e.touchscreen.tap(m.x + m.width * 0.2, m.y + m.height * 0.4); await sleep(800); const over = await e.evaluate(() => { const b = [...document.querySelectorAll('.field-head .row > *')].map((x) => [x.getBoundingClientRect(), x.scrollWidth - x.clientWidth]); return b.some(([, w]) => w > 1) || b.some(([a], i) => b.some(([c], j) => j > i && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1)); }); check('Imprimir cabe no botão, sem bater no vizinho', !over && (await e.locator('.field-head .row > *').count()) >= 2); await e.context().close();
  };

  tests.calendario = async () => {
    const day = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), base = orders.at(-1), at = (n) => new Date(Date.parse(`${day}T12:00Z`) + n * 864e5).toISOString().slice(0, 10), jobs = ['Pulverização', 'Roçada', 'Plantio', 'Adubação de cobertura', 'Gradagem'], who = ['João Reis', 'Ana Souza', 'Pedro Lima', 'Carlos Dias'];
    const mk = (k, data, x = {}) => ({ ...base, id: uid(7000 + k), numero: String(500100 + k), tipo: jobs[k % 5], campo: `t${(k % 3) + 1}`, data, prioridade: (k % 3) + 1, funcionario_nome: who[k % 4], aberta: true, observacao: '', mudancas: null, ...x });
    const list = [...Array.from({ length: 50 }, (_, k) => mk(k, day)), mk(60, at(1)), mk(61, at(1)), mk(62, at(-1), { aberta: false }), mk(63, at(2), { missao: { recado: 'x' }, enviada_em: null })];
    list[0] = mk(0, day, { observacao: 'Cuidado com a divisa', ordens_produtos: [{ item: 'x', nome: 'Glifosato', unidade: 'L', quantidade: 24 }], mudancas: [{ de: at(-1), para: day, motivo: 'Chuva', por: 'Maria', em: now }], transferencias: [{ de: 'Kaio', para: 'João Reis', por: 'Maria', em: now, motivo: 'Acidente', feito: 12 }] });
    const work = [{ ...services[0], id: uid(7900), campo: 't1', nome: 'Pulverização', status: 'parado', feito: 40, ordem: list[0].id, operador: id, fim_em: null, recado: 'Começar pela beira da estrada' }], moved = [];
    const route = (a, q, u) => { if (a === 'ordens') return list; if (a === 'servicos' && !/contorno/.test(u.search)) return work; if (a === 'ocorrencias') return [{ id: uid(7950), motivo: 'acidente', gravidade: 'acidente', texto: null, parado: true, servico: null, ordem: list[0].id, maquina: null, maquina_nome: 'Cg150', campo: 't1', local: null, pessoa: id, pessoa_nome: 'Kaio', inicio_em: now, fim_em: now, fim_por: 'Maria', conferida_em: null, conferida_por: null, notas: [{ em: now, por: 'Maria', texto: 'Já foi socorrido' }] }]; if (a === 'rpc/servico_operadores') return [{ id, nome: 'João Reis' }, { id: uid(77), nome: 'Ana Souza' }]; if (a === 'rpc/pessoas_setor') return []; if (a === 'servicos_tempos' || a === 'pinturas_originais') return []; if (a === 'servicos' && /object\+json/.test(q.headers().accept ?? '')) return { contorno: box(0, 0) }; if (a === 'rpc/ordem_transferir') { moved.push(q.postDataJSON()); return work[0].id; } return undefined; };
    const p = await open('editor', { extra: { route } }); await p.setViewportSize({ width: 1366, height: 607 });
    await p.click('.burger'); await p.locator('.side button', { hasText: 'Registro de OS' }).first().click(); await p.locator('.cal').waitFor(); await sleep(400);
    const cell = (d) => p.locator(`.cal-day[data-day="${d}"]`);
    check('calendário: abre primeiro, com o mês inteiro', (await p.locator('.tabs [aria-selected=true]').innerText()) === 'Calendário' && [35, 42, 28].includes(await p.locator('.cal-day').count())); check('calendário: o dia diz quantos', (await cell(day).locator('.n').innerText()) === '50');
    const fits = await p.evaluate(() => { const b = document.querySelector('.solo-page .solo-body'), c = document.querySelector('.cal').getBoundingClientRect(); return [b.scrollHeight - b.clientHeight, innerHeight - c.bottom, c.width, b.scrollWidth - b.clientWidth].map(Math.round); }); check('calendário: ocupa a tela toda, sem rolar', fits[0] <= 1 && fits[1] >= 0 && fits[1] < 30 && fits[2] > 1300 && fits[3] <= 0, fits.join()); await p.foto('cal-1-mes');
    await p.locator('#cal-find').fill('ana'); check('calendário: a busca do mês refaz a conta', +(await cell(day).locator('.n').innerText()) < 20); await p.locator('#cal-find').fill('');
    await cell(day).click(); await p.locator('.day-cards li').first().waitFor(); check('dia: todos os 50 aparecem', (await p.locator('.day-cards li').count()) === 50); await p.foto('cal-2-dia');
    await p.locator('#day-find').fill('500107'); check('dia: acha pelo número', (await p.locator('.day-cards li').count()) === 1); await p.locator('#day-find').fill('pedro plantio'); const few = await p.locator('.day-cards li').allInnerTexts(); check('dia: acha por nome e serviço juntos', few.length > 0 && few.every((t) => /Pedro Lima/.test(t) && /Plantio/.test(t)), few.join('|').slice(0, 200)); await p.foto('cal-3-busca'); await p.locator('#day-find').fill('zzz'); check('dia: busca sem resultado explica', /Nenhum serviço com esta busca/.test(await text(p, '.day-win'))); await p.locator('#day-find').fill('');
    await p.locator('.day-cards button', { hasText: '500100' }).click(); await p.locator('.paper').waitFor(); await sleep(600); const sheet = await text(p, '.paper'); check('folha: tudo o que está no serviço', ['500100', 'Pulverização', 'João Reis', 'Glifosato: 24 L', 'Cuidado com a divisa', 'Começar pela beira da estrada', 'Passou para João Reis', 'Operador anterior', 'Kaio', 'com 12% feito', 'Ocorrência neste serviço', 'Acidente', 'Já foi socorrido', 'chuva', '40%'].every((x) => sheet.includes(x)), sheet); const acts = await p.locator('.paper-acts button').allInnerTexts(); check('folha: todos os botões', ['Finalizar', 'Transferir', 'Passar de data', 'Corrigir', 'Excluir', 'Voltar para o dia'].every((x) => acts.some((t) => t.includes(x))), acts.join()); await p.foto('cal-4-folha'); await p.locator('.paper-past').scrollIntoViewIfNeeded(); await p.foto('cal-4b-ocorrencia');
    await p.locator('.paper-acts button', { hasText: 'Transferir' }).click(); await p.locator('#hand-to').selectOption({ label: 'Ana Souza' }); await p.locator('dialog[open] .chips button', { hasText: 'Acidente' }).click(); await p.foto('cal-5-transferir'); check('transferir: quem já está não aparece', !/João Reis/.test(await p.locator('#hand-to').innerText())); await p.locator('dialog[open] button.primary', { hasText: 'Continuar' }).click(); check('transferir: confirma o nome antes, e nada foi ainda', /Transferir para Ana Souza\?/.test(await p.locator('dialog[open]').last().innerText()) && !moved.length); await p.foto('cal-6-confirma'); await p.locator('dialog[open] button', { hasText: 'Sim, transferir' }).click(); await sleep(500); check('transferir: vai com a pessoa e o motivo', moved[0]?.p_para === uid(77) && moved[0].p_motivo === 'Acidente' && moved[0].p_id === list[0].id, JSON.stringify(moved));
    await p.locator('.paper-acts button', { hasText: 'Imprimir ou PDF' }).click(); await p.locator('.rep-order').waitFor().catch(async () => check('imprimir: abriu', false, (await p.locator('dialog[open]').last().innerText()).slice(0, 300))); const rep = await text(p, '.rep-order'); check('imprimir: a ordem sai com o anterior, a ocorrência e o recado', ['Operador anterior', 'Kaio', 'Acidente', 'Já foi socorrido', 'Começar pela beira da estrada', 'Glifosato: 24 L'].every((x) => rep.includes(x)), rep); await p.foto('cal-8-imprimir'); await p.locator('dialog[open]:has(.rep-sheets) .rep-row button', { hasText: /^Fechar$/ }).click();
    await p.locator('.paper-acts button', { hasText: 'Voltar para o dia' }).click(); await p.locator('.day-cards button', { hasText: '500103' }).click(); await p.locator('.paper-acts button', { hasText: 'Imprimir ou PDF' }).click(); await sleep(700); await p.foto('cal-9-sem-pintura'); check('imprimir: janela larga, com os botões à vista', await p.locator('.print-win').evaluate((e) => { const b = e.querySelector('.primary').getBoundingClientRect(); return e.getBoundingClientRect().width > 700 && b.bottom < innerHeight; })); { const got = p.waitForEvent('download').catch(() => null); await p.locator('dialog[open] button', { hasText: 'Baixar PDF' }).click(); const f = await got, b = f && fs.readFileSync(await f.path()); check('imprimir: OS sem pintura sai inteira, com a planta do talhão', !!b && b.length > 5000 && b.length < 1.5e6 && (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 2, String(b?.length)); if (FOTOS && b) fs.writeFileSync(path.join(FOTOS, 'os-sem-pintura.pdf'), b); } await p.locator('dialog[open] .row button', { hasText: /^Fechar$/ }).last().click(); await p.locator('.paper-acts button', { hasText: 'Voltar para o dia' }).click(); await p.locator('.day-cards button', { hasText: '500100' }).click(); await p.locator('.paper-acts button', { hasText: 'Excluir' }).click(); check('folha: Excluir pergunta antes', /Excluir a OS 500100\?/.test(await p.locator('dialog[open]').last().innerText())); await p.locator('dialog[open] button', { hasText: 'Cancelar' }).last().click();
    await p.locator('.paper-acts button', { hasText: 'Voltar para o dia' }).click(); check('folha: volta para o dia', (await p.locator('.day-cards li').count()) === 50); await p.locator('.day-bar button', { hasText: 'Próximo dia' }).click(); check('dia: vai para o próximo', (await p.locator('.day-cards li').count()) === 2); await p.keyboard.press('Escape'); await p.locator('.day-win').waitFor({ state: 'detached' }).catch(() => {}); check('dia: Esc volta ao calendário', !(await p.locator('.day-win').count()) && (await p.locator('.cal').isVisible()));
    await p.locator('.cal-note button.primary').click(); check('enviar ao celular pergunta antes', /Enviar a OS 500163\?/.test(await p.locator('dialog[open]').last().innerText()) && !p.db.calls.some((c) => c.at === 'rpc/ordens_enviar')); await p.locator('dialog[open] button', { hasText: 'Cancelar' }).last().click();
    await p.locator('.cal-bar button[aria-label="Próximo mês"]').click(); await p.locator('.cal-bar button', { hasText: 'Hoje' }).click(); await p.locator('.tabs button', { hasText: 'Ordens em aberto' }).click(); check('em aberto continua do lado', (await p.locator('.os-sheet tbody tr').count()) === 53, String(await p.locator('.os-sheet tbody tr').count())); await p.foto('cal-7-aberto'); await p.context().close();
    const c = await open('editor', { extra: { route } }); await c.setViewportSize({ width: 1366, height: 607 }); await c.locator('aside label', { hasText: 'Tela clara' }).click(); await c.click('.burger'); await c.locator('.side button', { hasText: 'Registro de OS' }).first().click(); await c.locator('.cal').waitFor(); await sleep(400); await c.foto('cal-claro-mes'); await c.locator(`.cal-day[data-day="${day}"]`).click(); await sleep(300); await c.foto('cal-claro-dia'); await c.context().close();
    const f = await open('editor', { phone: true, extra: { route } }); check('celular: sem calendário', await (async () => { await menu(f, 'Registro de OS').catch(() => {}); return !(await f.locator('.cal').count()); })()); await f.context().close();
  };
  // celular: cada botão da ficha existe, dá para tocar, não encosta em outro e faz o que diz, em cada situação e nas duas fazendas
  tests.fichas = async () => {
    const day = (n) => new Date(Date.now() + n * 864e5 - 3 * 36e5).toISOString().slice(0, 10), base = orders.at(-1), other = uid(77);
    for (const jeito of ['cronograma', 'lista']) for (const width of [360, 393, 430]) {
      const lista = jeito === 'lista', mk = (k, tipo, data, x = {}) => ({ ...base, id: uid(8000 + k), numero: String(600100 + k), tipo, campo: 't1', data, prioridade: (k % 3) + 1, funcionario_nome: 'João Reis', aberta: true, mudancas: null, observacao: k ? '' : 'Levar a chave do portão', por_dia: lista, ...x });
      const list = [mk(0, 'Conserto e manutenção', day(-1), { bracal: true, campo: 'local', local: 'Curral' }), mk(1, 'Pulverização', day(0)), mk(2, 'Roçada', day(0)), mk(3, 'Capina', day(1), { bracal: true, missao: { recado: 'x' }, enviada_em: null }), mk(4, 'Gradagem', day(1)), ...Array.from({ length: 5 }, (_, i) => mk(5 + i, 'Capina', day(2)))];
      const sv = (k, x) => ({ ...services[0], id: uid(8100 + k), campo: 't1', nome: list[k].tipo, ordem: list[k].id, operador: id, fim_em: null, terminou_em: null, terminou_por: null, parou_motivo: null, ...x }), work = [sv(0, { status: 'parado', bracal: true, feito: 100, terminou_em: now, terminou_por: 'João Reis', campo: 'local', local: 'Curral' }), sv(1, { status: 'andando', feito: 20, mudou_em: now }), sv(2, { status: 'parado', feito: 40, parou_motivo: 'Chuva' }), sv(4, { status: 'programado', feito: 0, inicio_em: null })];
      const route = (a, q, u) => { if (a === 'ordens') return /id=eq/.test(u.search) ? list[0] : list; if (a === 'servicos' && !/contorno/.test(u.search)) return work; if (a === 'rpc/servico_operadores') return [{ id, nome: 'João Reis' }, { id: other, nome: 'Ana Souza' }]; if (a === 'rpc/pessoas_setor') return []; if (a === 'rpc/ordens_enviar') return [uid(1)]; return undefined; };
      const p = await open('editor', { phone: true, extra: { route, user: { jeito } } }); await p.setViewportSize({ width, height: 740 }); const at = `ficha ${jeito} ${width}`;
      await p.locator('.op-nav button', { hasText: 'Mais' }).last().click(); await p.locator('.more-grid button', { hasText: lista ? 'Novo serviço' : 'Registro de OS' }).first().click(); await p.locator('.job-card').first().waitFor(); await sleep(300);
      const cards = await p.locator('.job-card').allInnerTexts(); check(`${at}: cada serviço uma vez só, e conferir vem primeiro`, cards.length === 10 && new Set(cards).size >= 5 && /Conferir$/.test(cards[0].trim()) && !(await p.locator('.os-asked.ready').count()) && !(await p.locator('.solo-page .close-os').count()), cards[0]);
      await p.locator('.job-card').first().hover(); const look = await p.locator('.job-card').evaluateAll((l) => l.slice(0, 3).map((b) => { const r = b.getBoundingClientRect(), i = b.querySelector('.level').getBoundingClientRect(); return [getComputedStyle(b).borderLeftColor, Math.round(r.right - i.right)]; })); check(`${at}: cada situação com a sua cor, e a prioridade no canto`, look[0][0] === 'rgb(167, 123, 224)' && look[1][0] === 'rgb(47, 143, 224)' && look[2][0] === 'rgb(240, 138, 26)' && look.every((x) => x[1] < 16), JSON.stringify(look));
      if (width === 393) await p.foto(`fichas-${jeito}-1-lista`);
      // o último cartão não fica escondido atrás do menu de baixo
      const last = p.locator('.job-card').last(); await last.scrollIntoViewIfNeeded(); await p.locator('.solo-body').evaluate((e) => { e.scrollTop = e.scrollHeight; }); await sleep(150); check(`${at}: o último cartão se toca inteiro`, await last.evaluate((b) => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.bottom - 14); return b.contains(x); }));
      const want = { 600100: ['Finalizar', 'Devolver', 'Transferir', 'Corrigir', 'Imprimir ou PDF', 'Excluir'], 600101: ['Finalizar', 'Transferir', 'Corrigir', 'Imprimir ou PDF', 'Excluir'], 600102: ['Finalizar', 'Transferir', 'Corrigir', 'Imprimir ou PDF', 'Excluir'], 600103: ['Finalizar', 'Enviar ao celular', 'Transferir', 'Corrigir', 'Imprimir ou PDF', 'Excluir'], 600104: ['Finalizar', 'Transferir', 'Corrigir', 'Imprimir ou PDF', 'Excluir'] };
      const goTo = async (n) => { if (await p.locator('.job-sheet').count()) return; await p.locator('#os-find').fill(String(n)); await p.locator('.job-card').first().click(); await p.locator('.job-sheet').waitFor(); /* a ficha sobe: mede só depois que ela parou */ await p.evaluate(() => Promise.all(document.querySelector('.job-sheet').closest('dialog').getAnimations().map((a) => a.finished.catch(() => {})))); };
      for (const [n, base] of Object.entries(want)) {
        await goTo(n); const need = lista ? base : [...base, 'Passar de data'], got = await p.locator('.job-acts button').allInnerTexts(); check(`${at}, OS ${n}: nenhum botão falta nem sobra`, need.length === got.length && need.every((x) => got.some((t) => t.trim() === x)), got.join());
        const bad = await p.locator('.job-acts button').evaluateAll((l) => { const R = l.map((b) => b.getBoundingClientRect()), out = []; l.forEach((b, i) => { const r = R[i]; if (r.height < 44 || r.left < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || r.top < 0) out.push(`fora: ${b.innerText}`); for (const [x, y] of [[0.5, 0.5], [0.06, 0.2], [0.94, 0.8]]) if (!b.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))) out.push(`coberto: ${b.innerText}`); if (b.scrollWidth > b.clientWidth + 1) out.push(`cortado: ${b.innerText}`); R.forEach((q, k) => { if (k > i && r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) out.push(`sobrepõe: ${b.innerText} e ${l[k].innerText}`); }); }); return out; }); check(`${at}, OS ${n}: botões inteiros, sem um por cima do outro`, !bad.length, bad.join('; '));
        if (n === '600100') { const back = await p.evaluate(() => { const s = document.querySelector('dialog.solo-page').getBoundingClientRect(), f = document.querySelector('.job-sheet').closest('dialog').getBoundingClientRect(), g = document.querySelector('.job-acts .close-os'); return [Math.round(s.top), Math.round(innerHeight - s.height), Math.round(innerHeight - f.bottom), Math.round(f.width - innerWidth), getComputedStyle(g).backgroundColor, Math.round(g.getBoundingClientRect().width / f.width * 100)]; }); check(`${at}: a ficha sobe por cima e a tela de trás não muda`, back[0] === 0 && back[1] === 0 && back[2] === 0 && back[3] === 0 && back[4] === 'rgb(31, 138, 60)' && back[5] > 85, JSON.stringify(back)); }
        // a última linha dos dados aparece inteira acima dos botões
        check(`${at}, OS ${n}: dá para ler tudo`, await p.locator('.job-sheet').evaluate((e) => { const d = e.closest('dialog'); d.scrollTop = d.scrollHeight; const l = e.querySelector('dl > div:last-child').getBoundingClientRect(), a = e.querySelector('.job-acts').getBoundingClientRect(); const ok = l.bottom <= a.top + 1 && d.scrollWidth <= d.clientWidth + 1; d.scrollTop = 0; return ok; }));
        if (width === 393 && (n === '600100' || n === '600103')) await p.foto(`fichas-${jeito}-2-${n}`); await p.keyboard.press('Escape'); await p.locator('.job-sheet').waitFor({ state: 'detached' });
      }
      if (width === 393) {
        if (!lista) { await p.locator('#os-find').fill(''); await p.locator('.tabs button', { hasText: 'Semana' }).click(); await p.locator('.week .job', { hasText: 'Pulverização' }).first().click(); await p.locator('.job-sheet').waitFor(); check(`${at}: a Semana abre a mesma ficha, com todos os botões`, /600101/.test(await p.locator('.job-sheet').innerText()) && (await p.locator('.job-acts button').count()) === 6); await p.keyboard.press('Escape'); await p.locator('.job-sheet').waitFor({ state: 'detached' }); await p.locator('.tabs button', { hasText: 'Em aberto' }).click(); await p.locator('.job-card').first().waitFor(); }
        // cada botão abre o que diz, e cancelar volta para a mesma ficha sem ter feito nada
        const top = () => p.locator('dialog[open]').evaluateAll((l) => { const h = l.map((d) => { const r = d.getBoundingClientRect(); return d.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 30)) ? d.innerText : ''; }); return h.filter(Boolean).at(-1) ?? ''; }), calls = () => p.db.calls.filter((c) => /^rpc\/(ordem|servico)/.test(c.at) && !/operadores/.test(c.at)).length, was = calls();
        for (const [n, name, sign] of [['600100', 'Finalizar', /Finalizar|Fechar/], ['600100', 'Devolver', /Devolver para/], ['600102', 'Transferir', /Transferir a OS 600102/], ['600102', 'Excluir', /Excluir a OS 600102\?/], ['600103', 'Enviar ao celular', /Enviar a OS 600103\?/], ...(lista ? [] : [['600102', 'Passar de data', /Passar a OS 600102/]])]) { await goTo(n); await p.locator('.job-acts button', { hasText: new RegExp(`^${name}$`) }).click(); await sleep(350); const t = await top(); check(`${at}: ${name} abre o que diz`, sign.test(t), t.slice(0, 160)); await p.keyboard.press('Escape'); await sleep(250); if (await p.locator('.job-sheet').count()) { check(`${at}: cancelar ${name} volta para a ficha`, new RegExp(`${n}`).test(await p.locator('.job-sheet').innerText())); await p.keyboard.press('Escape'); await p.locator('.job-sheet').waitFor({ state: 'detached' }).catch(() => {}); } }
        check(`${at}: abrir e cancelar não mandou nada`, calls() === was, String(calls() - was));
        await goTo('600103'); await p.locator('.job-acts button', { hasText: 'Imprimir ou PDF' }).click(); await p.locator('.print-win').waitFor(); check(`${at}: imprimir abre a ordem`, /600103/.test(await p.locator('.print-win').innerText())); await p.locator('.print-win button', { hasText: /^Fechar$/ }).click(); await sleep(250);
        await goTo('600102'); await p.locator('.job-acts button', { hasText: 'Corrigir' }).click(); await p.locator('.os-form').waitFor(); check(`${at}: corrigir abre o formulário`, true);
      }
      await p.context().close();
    }
  };
  // o operador vê só o histórico dele, imprime tudo, e nenhum custo aparece
  tests.meuhistorico = async () => {
    const own = [orders[2], orders[4]], strange = orders.filter((o) => !own.includes(o)).slice(0, 4), trechos = [[Date.parse(orders[2].data + 'T11:00Z') / 1000, Date.parse(orders[2].data + 'T12:00Z') / 1000, 900, 4, 0]];
    for (const jeito of ['cronograma', 'lista']) for (const width of jeito === 'lista' ? [393] : [360, 393]) {
      const route = (a, q) => (a === 'rpc/minhas_ordens' ? own.map((o) => o.id) : a === 'ordens' ? orders.map((o) => ({ ...o, ordens_custos: null })) : a === 'ocorrencias' || a === 'pinturas_originais' ? [] : a === 'servicos_tempos' ? [{ folha: id, trechos, minutos: 60 }] : a === 'rpc/relatorio_emitir' ? { codigo: 'ABCD-EFGH-JKLM', conteudo: 'x', gerado_em: now } : a === 'rpc/relatorio_selar' ? true : undefined), at = `meu histórico ${jeito} ${width}`;
      const p = await open('operador', { phone: true, extra: { route, user: { jeito } } }); await p.setViewportSize({ width, height: 760 });
      await p.locator('.op-home').first().waitFor(); await sleep(500); if (!(await p.locator('.op-links').count())) await p.locator('.op-tools button, .op-float button, button').filter({ has: p.locator('svg') }).and(p.getByRole('button', { name: /serviços/i })).first().click(); const go = p.locator('.op-links .mine-log'); await go.waitFor(); await go.scrollIntoViewIfNeeded(); await sleep(300); check(`${at}: o botão se toca`, await go.evaluate((b) => { const r = b.getBoundingClientRect(); return r.height >= 40 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })); if (width === 393) await p.foto(`meu-${jeito}-1-botao`);
      await go.click(); await p.locator('.solo-page h1', { hasText: 'Meu histórico' }).waitFor(); await sleep(250); const page = await text(p, '.solo-page'); check(`${at}: só pasta com serviço dele`, (await p.locator('.blue-folders button').count()) >= 1 && !(await p.locator('.blue-folders button', { hasText: 'Vazia' }).count()) && !/Contas|Custo|R\$/.test(page), page.slice(0, 300)); if (width === 393) await p.foto(`meu-${jeito}-2-pastas`);
      await p.locator('#os-search').fill(strange[0].numero); await sleep(200); check(`${at}: não acha a OS de outra pessoa`, /Nada encontrado/.test(await text(p, '.solo-page'))); await p.locator('#os-search').fill('');
      await p.locator('.blue-folders button').first().click(); await p.locator('.fs-grid tbody tr').first().waitFor(); const sheet = await text(p, '.solo-page'); check(`${at}: na pasta, só as dele, e sem custo`, own.filter((o) => !o.local).every((o) => sheet.includes(o.numero)) && !strange.some((o) => sheet.includes(o.numero)) && !/R\$|Custo/.test(sheet), sheet.slice(0, 500));
      await p.locator('.fs-grid tbody tr', { hasText: '246212' }).first().click(); await p.locator('button', { hasText: 'Imprimir ou PDF' }).last().waitFor(); const card = await p.locator('dialog[open]').last().innerText(); check(`${at}: na ficha não há o que é do Escritório`, !/Pedir para apagar|Apagar|Ver no mapa grande|R\$|Custo/.test(card), card.slice(0, 500));
      await p.locator('button', { hasText: 'Imprimir ou PDF' }).last().click(); await p.locator('.rep-sheets').waitFor(); await sleep(300); const rep = await p.locator('dialog[open]:has(.rep-sheets)').innerText(); check(`${at}: o relatório sai inteiro, sem custo`, /Ordem de serviço/.test(rep) && /Mapa pintado/.test(rep) && /Planta do talhão/.test(rep) && !/R\$|Mão de obra|Custo|suporte|risco/i.test(rep), rep.slice(0, 700)); if (width === 393) await p.foto(`meu-${jeito}-3-relatorio`);
      const got = p.waitForEvent('download').catch(() => null); await p.locator('.rep-row button', { hasText: 'Baixar PDF' }).click(); const f = await got, b = f && fs.readFileSync(await f.path()); check(`${at}: PDF com a ordem, o mapa e a planta`, !!b && (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 3, String(b?.length)); if (FOTOS && b && width === 393) fs.writeFileSync(path.join(FOTOS, `meu-${jeito}.pdf`), b); const sent = p.db.calls.find((c) => c.at === 'rpc/relatorio_emitir')?.body; check(`${at}: pede a chave só da ordem dele, sem custo`, sent?.p_ids.join() === orders[2].id && sent.p_custos === false, JSON.stringify(sent ?? null));
      await p.locator('.rep-row button', { hasText: /^Fechar$/ }).click(); await sleep(200); await p.context().close();
    }
    // a conta do operador também leva ao histórico; sem nenhuma, explica
    const e = await open('operador', { phone: true, extra: { route: (a) => (a === 'rpc/minhas_ordens' ? [] : undefined) } }); await e.locator('.op-nav button', { hasText: 'Conta' }).click(); await e.locator('.op-account button', { hasText: 'Meu histórico' }).click(); await e.locator('.solo-page .empty').waitFor(); check('meu histórico vazio explica', /Nenhuma ordem finalizada ainda/.test(await text(e, '.solo-page')) && !(await e.locator('.blue-folders button').count()), await text(e, '.solo-page')); await e.context().close();
  };
  // finalizou: a confirmação aparece na frente de tudo, no celular e no computador
  tests.finalizou = async () => {
    const o = { ...orders.at(-1), id: uid(8600), numero: '600900', tipo: 'Conserto e manutenção', campo: 'local', local: 'Curral', bracal: true, por_dia: true, aberta: true, funcionario_nome: 'João Reis', maquina: null, maquina_nome: '', hor_inicial: null, hor_final: null };
    for (const phone of [true, false]) for (const role of ['editor', 'adm']) { let shut = false; const route = (a, q, u) => (a === 'ordens' ? [{ ...o, aberta: !shut, ...(shut && { conferida_por: 'Marcos', conferida_em: now, data_final: o.data }) }] : a === 'servicos' && !/contorno/.test(u.search) ? [{ ...services[0], id: uid(8601), campo: 'local', local: 'Curral', nome: o.tipo, tipo: 'outro', bracal: true, status: shut ? 'feito' : 'parado', feito: 100, terminou_em: now, terminou_por: 'João Reis', ordem: o.id, fim_em: shut ? now : null }] : a === 'rpc/ordem_fechar' ? ((shut = true), null) : undefined);
      const p = await open(role, { phone, extra: { route, user: { jeito: 'lista' } } }), at = `finalizou, ${role}, ${phone ? 'celular' : 'computador'}`;
      if (phone) { await p.locator('.op-nav button', { hasText: 'Mais' }).last().click(); await p.locator('.more-grid button', { hasText: 'Novo serviço' }).first().click(); await p.locator('.job-card').first().click(); await p.locator('.job-acts .close-os').click(); } else { await menu(p, 'Novo serviço'); await p.locator('.os-asked.ready button', { hasText: 'Finalizar' }).click(); }
      await p.locator('.os-close, dialog[open] form').last().waitFor(); await p.locator('dialog[open]', { hasText: 'Finalizar a OS 600900' }).last().locator('button.primary', { hasText: 'Finalizar' }).click(); await p.locator('.os-done').waitFor(); await sleep(500);
      const seen = await p.locator('.os-done').evaluate((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + 60); return [e.contains(x), e.closest('dialog').innerText]; }); check(`${at}: diz que deu certo, na frente de tudo`, seen[0] && /Serviço finalizado/.test(seen[1]) && /600900/.test(seen[1]) && /Histórico/.test(seen[1]), JSON.stringify(seen)); await p.foto(`finalizou-${role}-${phone ? 'celular' : 'mesa'}`);
      await p.locator('.os-done button', { hasText: 'Ver ou imprimir' }).click(); await p.locator('.print-win').waitFor(); check(`${at}: dali já imprime`, /600900/.test(await p.locator('.print-win').innerText())); await p.locator('.print-win button', { hasText: /^Fechar$/ }).click(); await sleep(250); check(`${at}: sobra só a tela de Serviços, sem a ficha velha`, (await p.locator('dialog[open]').count()) === 1 && !(await p.locator('.job-sheet').count()), String(await p.locator('dialog[open]').count())); await p.context().close(); }
  };
  // operador: menu de baixo sem um nome por cima do outro, e Abrir serviço sem nada que abra sozinho nem encoste
  tests.abrir = async () => {
    const T = { id: uid(8700), nome: 'Tanque', tipo: 'combustivel', capacidade: 5000, inicial: 900, entrou: 0, saiu: 0, cultura: null, produto: null, centro: null, proprio: true, armazem: null, liberados: [id], entram: [id], criado_em: now }, L = { ...orders.at(-1), por_dia: true, bracal: true };
    const list = [{ ...L, id: uid(8710), numero: '700001', tipo: 'Conserto e manutenção', campo: 't2', aberta: true }, { ...L, id: uid(8711), numero: '700002', tipo: 'Conserto e manutenção', campo: 'local', local: 'Curral', aberta: true }], work = list.map((o, k) => ({ ...services[0], id: uid(8720 + k), campo: o.campo, local: o.local, nome: o.tipo, tipo: 'outro', bracal: true, status: 'parado', feito: 100, terminou_em: now, terminou_por: 'João Reis', operador: id, ordem: o.id, fim_em: null }));
    const route = (a, q, u) => (a === 'toneis' ? [T] : a === 'ordens' ? list : a === 'servicos' && !/contorno/.test(u.search) ? work : undefined);
    // o texto de verdade, e não a caixa: é ele que invade o vizinho
    const crash = (p, q) => p.evaluate((q) => { const l = [...document.querySelectorAll(q)].filter((b) => b.offsetParent).map((b) => { const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), out = []; for (let n; (n = w.nextNode());) if (n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); out.push(r.getBoundingClientRect()); } return { t: b.innerText.trim(), r: out }; }); const bad = []; l.forEach((a, i) => { for (const r of a.r) { if (r.left < 0 || r.right > innerWidth) bad.push(`fora: ${a.t}`); l.forEach((b, k) => { if (k > i) for (const x of b.r) if (r.left < x.right + 3 && x.left < r.right + 3 && r.top < x.bottom && x.top < r.bottom) bad.push(`${a.t} em cima de ${b.t}`); }); } }); return bad; }, q);
    for (const width of [320, 360, 393, 430]) {
      const p = await open('operador', { phone: true, extra: { route, user: { jeito: 'lista' } } }); await p.setViewportSize({ width, height: 780 }); await p.locator('.op-nav .op-tanks').waitFor(); const at = `operador ${width}`;
      await p.addStyleTag({ content: '.op-nav button { font-family: Verdana, "DejaVu Sans", sans-serif; }' }); let bad = await crash(p, '.op-nav button'); check(`${at}: menu de baixo sem nome por cima de nome, nem com letra larga`, !bad.length, bad.join('; ')); const names = await p.locator('.op-nav button').allInnerTexts(); check(`${at}: o menu tem os cinco`, ['Mapa', 'Ocorrência', 'Abrir', 'Tonéis', 'Conta'].every((x) => names.some((t) => t.trim() === x)), names.join()); await p.reload(); await p.locator('.op-nav .op-tanks').waitFor(); await sleep(400);
      if (width >= 393) { await p.evaluate(() => { document.documentElement.removeAttribute('data-sun'); }); } await p.locator('.tasks').click(); await p.locator('.op-days .job').first().waitFor(); await sleep(350); bad = await crash(p, '.op-days .job .what > *, .op-title > *'); const l = await p.evaluate(() => { const b = document.querySelector('.open-own'), c = getComputedStyle(b), t = getComputedStyle(document.querySelector('.op-days .given .what b')).color.match(/\d+/g).map(Number); return [c.backgroundColor, c.borderTopStyle, Math.max(...t) - Math.min(...t)]; }); check(`${at}: lista sem texto cortado, e sem título vermelho`, !bad.length && l[2] < 40, bad.join('; ') + l.join()); check(`${at}: Abrir serviço é botão branco e sólido`, l[0] === 'rgb(255, 255, 255)' && l[1] === 'solid', l.join()); if (width === 393) await p.foto('abrir-1-lista');
      await p.locator('.open-own').click(); await p.locator('.open-os').waitFor(); await sleep(400); check(`${at}: nada abre sozinho`, !(await p.locator('.where ul').count()) && !(await p.locator('.open-os select').count()) && !(await p.evaluate(() => /INPUT|SELECT/.test(document.activeElement?.tagName ?? '')))); if (width === 393) await p.foto('abrir-2-vazio');
      const gaps = () => p.evaluate(() => { const v = [...document.querySelectorAll('.open-os :is(input, button, .where-on), .open-os label, .open-os .os-label')].filter((e) => e.offsetParent && !e.closest('.where-on') || e.classList.contains('where-on')).filter((e) => !e.querySelector('input')).map((e) => [e.innerText || e.placeholder || e.id, e.getBoundingClientRect()]), bad = []; v.forEach(([n, r], i) => { if (r.right > innerWidth || r.left < 0) bad.push(`fora: ${n}`); v.forEach(([m, x], k) => { if (k > i && r.left < x.right - 0.5 && x.left < r.right - 0.5 && r.top < x.bottom + 3 && x.top < r.bottom + 3 && !(r.top >= x.bottom + 3 || x.top >= r.bottom + 3) && !(document.querySelector('.open-os .switch')?.contains(document.elementFromPoint(r.left + 5, r.top + 5)))) bad.push(`${n} encosta em ${m}`); }); }); return bad; });
      bad = await gaps(); check(`${at}: Abrir serviço, nada encosta em nada`, !bad.length, bad.join('; '));
      await p.locator('#open-where').fill('2'); await p.locator('.where li').first().waitFor(); const first = (await p.locator('.where li').first().innerText()).replace(/\s+/g, ' '); check(`${at}: escreveu 2, o Talhão 2 vem primeiro, sem oferecer outro lugar com o mesmo nome`, /^Talhão 2\b/.test(first) && !(await p.locator('.where .free').count()), first); bad = await gaps(); check(`${at}: a busca aberta não cobre nada`, !bad.length, bad.join('; ')); if (width === 393) await p.foto('abrir-3-busca');
      await p.locator('.where li button').first().click(); check(`${at}: o talhão fica preso, à vista`, /Talhão 2/.test(await text(p, '.where-on')) && !(await p.locator('.where ul').count())); await p.locator('.open-os .chips button', { hasText: 'Roçada' }).click(); await sleep(150); if (width === 393) await p.foto('abrir-4-preso');
      await p.locator('.where-on button').click(); await p.locator('#open-where').fill('Ponte do rio'); await p.locator('.where li .free').click(); check(`${at}: lugar que não é talhão também vale`, /Ponte do rio/.test(await text(p, '.where-on'))); await p.locator('.where-on button').click(); await p.locator('#open-where').fill('ca'); await p.locator('.where li button').first().click();
      await p.locator('.open-os button.primary').click(); await p.locator('.open-os').waitFor({ state: 'detached' }); await sleep(500); const sent = p.db.calls.find((c) => c.at === 'rpc/ordem_minha')?.body; check(`${at}: registra no talhão escolhido`, sent?.p.campo === 't1' && sent.p.oque === 'Roçada' && !sent.p.local, JSON.stringify(sent ?? null)); await p.context().close();
    }
    for (const role of ['editor', 'adm']) { const p = await open(role, { phone: true, extra: { route } }); await p.setViewportSize({ width: 360, height: 780 }); await p.locator('.op-nav').first().waitFor(); await sleep(400); const bad = await crash(p, '.op-nav button'); check(`menu do ${role}: sem nome por cima de nome`, !bad.length, bad.join('; ')); await p.context().close(); }
  };
  // serviço que não gravou nada: o talhão vazio não sai repetido, sai a planta uma vez
  tests.semcaminho = async () => {
    const own = orders[2], blank = { ...services[2], id: uid(8800), ordem: own.id, campo: 't1', status: 'feito', feito: 0, operador: id };
    for (const role of ['operador', 'editor']) { const phone = role === 'operador', route = (a, q, u) => (a === 'rpc/minhas_ordens' ? [own.id] : a === 'ordens' ? [{ ...own, ordens_custos: null }] : a === 'servicos' ? (/object\+json/.test(q.headers().accept ?? '') ? { contorno: box(0, 0) } : !/contorno/.test(u.search) ? [blank] : undefined) : a === 'servicos_pintura' || a === 'servicos_tempos' || a === 'pinturas_originais' || a === 'ocorrencias' ? [] : a === 'rpc/relatorio_emitir' ? { codigo: 'ABCD-EFGH-JKLM', conteudo: 'x', gerado_em: now } : a === 'rpc/relatorio_selar' ? true : undefined);
      const p = await open(role, { phone, extra: { route } }); if (phone) { await p.locator('.op-nav button', { hasText: 'Conta' }).click(); await p.locator('.op-account button', { hasText: 'Meu histórico' }).click(); } else await menu(p, 'Histórico de OS');
      await p.locator('.blue-folders button', { hasText: 'CA20' }).click(); await p.locator('.fs-grid tbody tr', { hasText: own.numero }).first().click(); await p.locator('button', { hasText: 'Imprimir ou PDF' }).last().click(); await p.locator('.rep-planta img').waitFor(); await sleep(300);
      const t = await p.locator('dialog[open]:has(.rep-sheets)').innerText(); check(`sem caminho, ${role}: nenhum mapa vazio, só a planta, e explica`, !(await p.locator('.rep-sheets .work-plan').count()) && (await p.locator('.rep-planta img').count()) === 1 && /não gravou pintura nem caminho/.test(t) && !/0,0 ha|0 m\b/.test(t), t.slice(0, 500)); await p.foto(`semcaminho-${role}`);
      const got = p.waitForEvent('download').catch(() => null); await p.locator('.rep-row button', { hasText: 'Baixar PDF' }).click(); const f = await got, b = f && fs.readFileSync(await f.path()); check(`sem caminho, ${role}: PDF com a ordem e a planta deitada`, !!b && (b.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length === 2 && /MediaBox \[0 0 841/.test(b.toString('latin1')), String(b?.length)); if (FOTOS && b) fs.writeFileSync(path.join(FOTOS, `semcaminho-${role}.pdf`), b); await p.context().close(); }
  };
  // defensivos: ficha oficial, lote, aviso antes de enviar, talhão fechado
  const LOTE = { lote: 'A-1207', nota: '1482', fornecedor: 'Agro Exemplo', receita: 'RA 55821', agronomo: 'Paula Reis', receita_em: '2026-12-20', criado_em: now }, DEF = [[700, 'Glifosato Exemplo', 'Herbicida', 'glifosato 480 g/L', 40], [701, 'Clorotalonil Exemplo', 'Fungicida', 'clorotalonil 720 g/L', 20], [702, 'Veneno antigo', 'Inseticida', null, 5]].map(([k, nome, categoria, ing, saldo]) => ({ id: uid(k), nome, categoria, unidade: 'L', minimo: null, saldo, custo: 20, ativo: true, criado_em: now, ficha: ing && { registro: String(k), ingrediente: ing, classe: categoria, toxicidade: 'Categoria 5', fecha: 48 } }));
  const BATCH = [{ id: uid(710), item: uid(700), ...LOTE, validade: '2099-10-31', quantidade: 30, saldo: 25 }, { id: uid(711), item: uid(700), ...LOTE, lote: 'B-2000', validade: '2099-12-31', quantidade: 15, saldo: 15 }, { id: uid(712), item: uid(701), ...LOTE, lote: 'C-10', receita: '', validade: '2026-01-31', quantidade: 20, saldo: 20 }];
  const spray = (sent = []) => (at, q, u) => { if (q.method() !== 'GET' && !/^rpc\/(defensivo|estoque_ultimas)/.test(at)) sent.push([at, q.postDataJSON?.()]); return at === 'estoque_itens' ? (q.method() === 'GET' ? DEF : []) : at === 'estoque_lotes' ? BATCH.filter((b) => { const i = u.searchParams.get('item'); return !i || i === `eq.${b.item}`; }) : at === 'rpc/defensivo_buscar' ? [{ registro: '5712', marca: 'Outro Nome; Glifosato Norte', ingrediente: 'glifosato 480 g/L', classe: 'Herbicida', toxicidade: 'Categoria 5' }] : at === 'ordens_funcionarios' ? [{ id: uid(90), nome: 'João Reis', cargo: 'Tratorista', usuario: id, ativo: true, tem_salario: true }] : /^rpc\/(estoque_entrada|estoque_lote_editar|estoque_mover)/.test(at) ? null : at === 'rpc/ordem_programar' ? '246999' : at === 'rpc/servico_operadores' || at === 'perfis' ? [{ id, nome: 'João Reis' }] : undefined; };
  tests.defensivo = async () => {
    const sent = [], p = await open('editor', { extra: { route: spray(sent) } }); await menu(p, 'Estoque'); await p.locator('.fs-list tbody tr').first().waitFor();
    const top = await text(p, '.solo-page'); check('estoque: avisa lote vencido e ficha faltando', /Vencido: Clorotalonil Exemplo, lote C-10, em 01\/2026/.test(top) && /Falta completar a ficha: Veneno antigo/.test(top), top.slice(0, 400)); await p.foto('def-estoque');
    await p.locator('button', { hasText: 'Cadastrar produto' }).click(); const d = p.locator('dialog[open]').last(); await p.locator('input[name=nome]').pressSequentially('glifosato no'); await d.locator('.official li').first().waitFor(); check('cadastro: acha pela marca que a pessoa escreveu', /Glifosato Norte/.test(await text(p, '.official')) && /Não achei, quero escrever/.test(await text(p, '.official')), await text(p, '.official')); await p.foto('def-busca');
    await d.locator('.official li button').first().click(); check('cadastro: a ficha vem pronta', (await p.locator('input[name=nome]').inputValue()) === 'Glifosato Norte' && /Registro 5712/.test(await text(p, 'dialog[open] .os-facts')), await text(p, 'dialog[open]')); await d.locator('input[name=quantidade]').fill('10'); await d.locator('input[name=valor]').fill('20'); await p.foto('def-ficha');
    await d.locator('button.primary').click(); check('cadastro: pede o lote do que já tem', /Informe o lote/.test(await text(p, 'dialog[open] .warn'))); await d.locator('input[name=lote]').fill('X1'); await d.locator('input[name=validade]').pressSequentially('102099'); check('validade: a barra entra sozinha', (await d.locator('input[name=validade]').inputValue()) === '10/2099'); await d.locator('button.primary').click(); await sleep(500);
    const item = sent.find(([a]) => a === 'estoque_itens')?.[1], inn = sent.find(([a]) => a === 'rpc/estoque_entrada')?.[1], row = [item].flat()[0]; check('cadastro: grava ficha e lote', row?.ficha?.registro === '5712' && row.ficha.fecha === 48 && row.categoria === 'Herbicida' && inn?.p_lote?.lote === 'X1' && inn.p_lote.validade === '2099-10-31', JSON.stringify([row, inn]));
    await p.locator('.fs-list tbody tr', { hasText: 'Glifosato Exemplo' }).locator('button', { hasText: 'Entrada' }).click(); const e = p.locator('dialog[open]').last(); await e.locator('input[name=quantidade]').fill('5'); await e.locator('input[name=lote]').fill('D1'); await e.locator('input[name=validade]').fill('10/2099'); await e.locator('button.primary').click(); check('entrada: pede a nota', /número da nota/.test(await text(p, 'dialog[open] .warn')), await text(p, 'dialog[open]')); await p.foto('def-entrada'); await e.locator('input[name=nota]').fill('99'); await e.locator('button.primary').click(); await sleep(400); check('entrada: abre o lote', sent.filter(([a]) => a === 'rpc/estoque_entrada').at(-1)?.[1]?.p_lote?.nota === '99');
    await p.locator('.fs-list tbody tr', { hasText: 'Glifosato Exemplo' }).locator('.fs-open').first().click(); await p.locator('.fs-side button', { hasText: 'Lotes e notas' }).click(); await p.locator('dialog[open] td', { hasText: 'B-2000' }).first().waitFor(); check('lotes: uma linha por compra', /A-1207/.test(await text(p, 'dialog[open]')) && /RA 55821/.test(await text(p, 'dialog[open]'))); await p.foto('def-lotes'); await p.context().close();
    const f = await open('editor', { phone: true, extra: { route: spray() } }); await f.locator('nav button', { hasText: 'Mais' }).click(); await f.locator('button', { hasText: 'Estoque' }).first().click(); await f.locator('button', { hasText: 'Cadastrar produto' }).click(); await f.locator('input[name=nome]').pressSequentially('glifosato no'); await f.locator('.official li button').first().waitFor(); await f.foto('def-busca-cel'); await f.locator('.official li button').first().click(); await f.locator('input[name=quantidade]').fill('10'); await f.foto('def-ficha-cel'); check('celular: a ficha cabe na largura', await f.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')].at(-1); return d.scrollWidth <= d.clientWidth + 1; })); await f.context().close();
  };
  tests.avisoOS = async () => {
    const sent = [], shut = [{ campo: 't3', desde: now, ate: new Date(Date.now() + 41 * 36e5).toISOString() }], base = spray(sent), route = (at, q, u) => (at === 'talhoes_fechados' ? shut : base(at, q, u));
    for (const phone of [false, true]) {
      const p = await open('editor', { phone, extra: { route } }), k = phone ? '-cel' : ''; if (phone) { await p.locator('nav button', { hasText: 'Mais' }).click(); await p.locator('.more-page button', { hasText: 'Registro de OS' }).click(); const t = p.locator('.solo-page .tabs button', { hasText: 'Ordens em aberto' }); if (await t.count()) await t.click(); } else await menu(p, 'Registro de OS');
      await p.locator('button', { hasText: 'Nova OS' }).first().click(); await p.locator('.os-form').waitFor(); const talhao = p.locator('.os-form select').first(); await talhao.selectOption('t1'); await p.locator('.os-kinds button', { hasText: 'Pulveriza' }).click(); await p.locator('.os-form input[type=date]').first().fill(new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10));
      const op = p.locator('.os-form label', { hasText: /^(Operador|Funcionário)/ }).locator('select'); await op.selectOption({ label: 'João Reis' }); await p.locator('button', { hasText: 'Adicionar produto' }).click(); const pick = async (n) => { await p.locator('#os-item-0').fill(n); await p.locator('#os-item-0-list button').first().click(); }; await pick('Glifosato'); await p.locator('.os-product input').nth(2).fill('8'); const say = () => text(p, '.os-review');
      check('OS: tudo certo em uma linha', /^Tudo certo para enviar Lote A-1207, receita RA 55821/.test(await say()) && !(await p.locator('.os-review .para, .os-review .falta').count()), await say()); await p.locator('.os-review').scrollIntoViewIfNeeded(); await p.foto(`def-os-certo${k}`);
      await p.locator('.os-batch select').selectOption({ index: 2 }); check('OS: o lote escolhido vale', /B-2000/.test(await say()), await say());
      await p.locator('.os-product button[aria-label="Limpar"]').click(); await pick('Clorotalonil'); await p.locator('.os-product input').nth(2).fill('5'); const bad = await say(); check('OS: restrito, vencido e sem receita, só o que falta', /Restrito no protocolo do café/.test(bad) && /Lote vencido/.test(bad) && /Falta a receita/.test(bad) && /Motivo/.test(bad), bad);
      const go = p.locator('.os-form .row button', { hasText: 'Enviar mesmo assim' }); await go.click(); check('OS: pede o motivo', /Escreva o motivo/.test(await text(p, '.os-form .warn'))); await p.locator('.os-review').scrollIntoViewIfNeeded(); await p.foto(`def-os-aviso${k}`); await p.locator('.os-review input').fill('Última aplicação do que sobrou'); await go.click(); await sleep(700);
      const os = sent.filter(([a]) => a === 'rpc/ordem_programar').at(-1)?.[1]; check('OS: não trava, e grava o motivo', os?.p?.ciente?.motivo === 'Última aplicação do que sobrou' && os.p.ciente.avisos.length === 3, JSON.stringify(os?.p?.ciente ?? sent.map((x) => x[0]))); await p.context().close();
    }
    const m = await open('editor', { extra: { route } }); await sleep(2200); await m.foto('def-mapa'); const box = await m.locator('.map-canvas canvas').first().boundingBox(); await m.mouse.click(box.x + box.width * 0.36, box.y + box.height * 0.72); await m.locator('.shut-card').waitFor({ timeout: 5000 }).catch(() => {}); check('mapa: a ficha diz até quando está fechado', /Talhão fechado até \d\d\/\d\d, \d\d:\d\d/.test(await text(m, '.shut-card')) && /Faltam 41 horas/.test(await text(m, '.shut-card')), await text(m, 'aside')); await m.foto('def-fechado');
    if (await m.locator('.shut-card button').count()) { const [f] = await Promise.all([m.waitForEvent('download'), m.locator('.shut-card button').click()]), pdf = fs.readFileSync(await f.path()); check('placa: sai em PDF, sem a marca', pdf.subarray(0, 4).toString() === '%PDF' && !/Syncronag/i.test(pdf.toString('latin1'))); if (FOTOS) fs.writeFileSync(path.join(FOTOS, 'placa.pdf'), pdf); } await m.context().close();
  };
  // a vida do animal: pais, avó, filhos, de onde veio e a linha do tempo
  tests.vida = async () => {
    const PEN = 'cur1', L = [uid(820), uid(821)], T = (k) => uid(811 + k), cow = (k, numero, nome, o = {}) => ({ id: T(k), curral: PEN, area: null, lote: L[0], numero, nome, especie: 'bovino', raca: 'Girolando', sexo: 'F', nascimento: '2021-10-02', mae: null, pai: null, pai_nome: '', peso: 512, saude: 'saudavel', prenhe: false, parto_previsto: null, leite: true, carencia_ate: null, carne_ate: null, observacao: '', situacao: 'ativo', baixa_em: null, oficial: '', ...o });
    const live = [cow(0, '214', 'Estrela', { mae: T(1), pai_nome: 'Trovão (sêmen)' }), cow(3, '318', 'Lua', { mae: T(0), nascimento: '2026-12-05', leite: false }), cow(4, '90', 'Barão', { sexo: 'M', leite: false })], gone = [cow(1, '087', 'Mimosa', { mae: T(2), situacao: 'vendido', baixa_em: '2026-03-01' })], gran = cow(2, '031', 'Pérola', { situacao: 'morto', baixa_em: '2024-01-01' });
    const ev = (k, tipo, data, texto, o = {}) => ({ id: uid(900 + k), animal: T(0), lote: null, tipo, data, texto, quantidade: null, unidade: '', item: null, carencia_ate: null, carne_ate: null, proxima: null, veterinario: '', crmv: '', ate: null, por_nome: 'Marcos Lima', criado_em: `${data}T12:00:00Z`, ...o }), evs = [ev(1, 'cobertura', '2026-02-25', 'Touro Trovão'), ev(2, 'chegada', '2023-05-14', 'Sítio Exemplo', { pecuaria_custos: { valor: null, venda: null, compra: 6500 } })], sent = [];
    const route = (at, q, u) => { if (q.method() !== 'GET' && /^(animais|rpc\/pecuaria_evento)$/.test(at)) { sent.push([at, q.postDataJSON?.()]); return at === 'animais' ? [] : null; } const s = decodeURIComponent(u.search); return at === 'animais' ? (/situacao=eq\.ativo/.test(s) ? live : /or=/.test(s) ? gone : [gran]) : at === 'rpc/pecuaria_historia' ? evs : at === 'animais_passagens' ? [{ curral: PEN, lote: L[1], desde: '2023-05-14' }, { curral: PEN, lote: L[0], desde: '2026-12-12' }] : at === 'lotes' ? [['Ordenha', 0], ['Novilhas', 1]].map(([nome, i]) => ({ id: L[i], curral: PEN, area: null, nome, especie: 'bovino', cabecas: 0, fora: {}, carencia_ate: null, carne_ate: null, ativo: true })) : at === 'rpc/medicacoes' || at === 'rpc/pecuaria_toneis' ? [] : undefined; };
    const all = [...items(), { kind: 'farms', id: PEN, data: { id: PEN, name: 'Retiro', tipo: 'curral' }, deleted: false, created_at: now, updated_at: now }];
    for (const phone of [false, true]) {
      const p = await open('editor', { phone, map: false, extra: { items: all, user: { setor: 'completo', meuSetor: 'pecuaria' }, route } }); if (phone) await p.setViewportSize({ width: 393, height: 851 }); await p.locator('.herd-links button', { hasText: 'Animais' }).click(); await p.locator('.herd-list button', { hasText: '214' }).first().click(); await p.locator('.beast').waitFor(); await p.locator('.beast-body dd', { hasText: 'Pérola' }).waitFor();
      const t = await text(p, '.beast-body'); check('animal: pais, avó, filhos e de onde veio', /Mãe 087, Mimosa/.test(t) && /Pai Trovão \(sêmen\)/.test(t) && /Avó materna 031, Pérola/.test(t) && /Filhos 318, Lua/.test(t) && /Veio de Sítio Exemplo, em 14\/05\/2023/.test(t), t);
      const log = (await p.locator('.beast-log b').allInnerTexts()).join('|'); check('animal: uma linha só, do mais novo ao nascimento', log === 'Mudou de lote|Pariu uma fêmea|Inseminação ou cobertura|De onde veio|Nasceu', log); check('animal: a compra aparece', /Compra R\$.6\.500/.test(t), t); await p.foto(phone ? 'vaca-cel' : 'vaca');
      check('animal: os botões cabem com o texto dentro', await p.evaluate(() => [...document.querySelectorAll('.beast-acts button')].every((b) => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), x = b.getBoundingClientRect(); return t.left - x.left >= 5 && x.right - t.right >= 5 && x.right <= innerWidth; })));
      await p.locator('.beast-body dd button', { hasText: 'Mimosa' }).click(); await p.locator('.herd-stop', { hasText: 'Vendido em 01/03/2026' }).waitFor(); check('animal: abre a mãe que já foi vendida', true);
      if (!phone) { await p.locator('.solo-page > header button').first().click(); await p.locator('.solo-page > header button').first().click(); await p.locator('button', { hasText: /^Cadastrar/ }).first().click(); const d = p.locator('dialog[open]').last(); await d.locator('#herd-number').fill('400'); await d.locator('#herd-dad').fill('90'); await p.locator('#herd-dad-list button').first().click(); await d.locator('label', { hasText: 'Veio de fora' }).click(); await d.locator('button.primary').click(); check('animal: pede de quem veio', /de quem ou de onde/.test(await text(p, 'dialog[open] .warn'))); await d.locator('#herd-from').fill('Sítio Novo'); await d.locator('label', { hasText: 'Quanto custou' }).locator('input').fill('5000'); await p.foto('vaca-nova'); await d.locator('button.primary').click(); await sleep(600);
        const a = [sent.find(([x]) => x === 'animais')?.[1]].flat()[0], e = sent.find(([x]) => x === 'rpc/pecuaria_evento')?.[1]; check('animal: grava o pai do rebanho e a compra', a?.pai === T(4) && a.pai_nome === '' && e?.p?.tipo === 'chegada' && e.p.animal === a.id && e.p.compra === 5000 && e.p.texto === 'Sítio Novo', JSON.stringify([a, e])); }
      await p.context().close();
    }
  };
  const queue = Object.entries(tests).filter(([k]) => !SO || SO.split(',').includes(k)), next = async () => { for (let t; (t = queue.shift());) await t[1]().catch((e) => check(t[0], false, e.message.split('\n').slice(0, 9).join(' ').slice(0, 700))); };
  await Promise.all(Array.from({ length: 6 }, next));
  await browser.close();
  server.close();
  console.log(bad ? `mesa: ${bad} de ${n} falharam` : `mesa: ${n} verificações, tudo certo`);
  process.exit(bad ? 1 : 0);
})();
