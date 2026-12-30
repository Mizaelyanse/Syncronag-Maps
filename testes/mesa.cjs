// O computador do Escritório e do administrador: pasta em planilha, busca, conta, especiais, arquivar e desfazer.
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
  editor: { nome: 'Marcos Lima', papel: 'EDITOR', funcao: 'EDITOR', editaMapa: true }, adm: { nome: 'Ana Prado', papel: 'ADM', funcao: 'ADM', editaMapa: false },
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

  const open = async (role, { phone = false, extra = {} } = {}) => {
    const user = { id, empresa: 'zz-mesa', empresaNome: 'Fazenda Teste', login: role, trocarSenha: false, aceitarTermos: false, plugins: PLUGINS, ...ROLES[role] }, db = { items: items(), calls: [], ...extra };
    const ctx = await browser.newContext({ ...(phone ? { ...devices['Pixel 7'], deviceScaleFactor: FOTOS ? 2 : 1 } : { viewport: { width: 1366, height: 768 } }), locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block', acceptDownloads: true }), p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => check(`${role} sem erro na página`, false, e.message));
    await p.routeWebSocket(/realtime/, (w) => w.close());
    await p.route(/supabase\.co/, (r) => {
      const q = r.request(), u = new URL(q.url()), head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
      const say = (v, status = 200) => r.fulfill({ status, headers: { ...head, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(v) }), at = u.pathname.replace(/.*\/v1\//, ''), one = /object\+json/.test(q.headers().accept ?? '');
      if (q.method() !== 'GET') db.calls.push({ at, body: q.postDataJSON?.() });
      const answer = extra.route?.(at, q, u);
      if (answer !== undefined) return say(answer);
      if (at === 'rpc/meu_perfil') return say(user);
      if (at === 'auth/v1/user' || at === 'user') return say(session.user);
      if (at === 'maps_items' && q.method() !== 'GET') { for (const b of [q.postDataJSON()].flat()) { db.items = db.items.filter((i) => !(i.kind === b.kind && i.id === b.id)); db.items.push({ ...b, deleted: !!b.deleted, created_at: now, updated_at: new Date().toISOString() }); } return say([]); }
      if (at === 'maps_items') return say(db.items);
      if (at === 'ordens') return say(orders);
      if (at === 'servicos') { const l = /contorno/.test(u.search) ? services.map((s) => ({ id: s.id, contorno: box(0, 0) })) : services, of = (u.searchParams.get('id') ?? '').replace('eq.', ''); return say(one ? l.find((s) => s.id === of) : l); }
      if (at === 'servicos_pintura') return say(services.map((s, k) => ({ servico: s.id, por: id, pintura: paint(W, H, JOBS[k][2], JOBS[k][3]) })).filter((x) => u.search.includes(x.servico)));
      if (at === 'solo_amostras') return say(soil);
      return say(one ? null : []);
    });
    await p.route(/arcgis|esri|versao\.json/i, (r) => r.abort());
    await p.addInitScript(({ ref, session, user }) => { if (localStorage.getItem('syncronag-maps:user')) return; localStorage.setItem('syncronag-maps:user', JSON.stringify(user)); localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)); localStorage.setItem('syncronag-maps:avisos-depois', String(Date.now() + 9e9)); localStorage.setItem('syncronag-maps:fundo', '"branco"'); }, { ref: REF, session, user });
    await p.goto(url);
    await p.locator('.map-canvas canvas').first().waitFor();
    await sleep(500);
    p.db = db;
    p.foto = async (nome) => { if (FOTOS) { await sleep(350); await p.screenshot({ path: path.join(FOTOS, `${nome}.png`) }); } };
    return p;
  };
  const text = async (p, q) => (await p.locator(q).allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  const menu = async (p, name) => { await p.click('.burger'); await p.locator('.side button', { hasText: name }).first().click(); };

  const tests = {
    pasta: async () => {
      const p = await open('adm');
      await menu(p, 'Ordens de serviço');
      const page = p.locator('dialog[open]');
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
      check('Escritório não vê custo na pasta', !/Custo/.test(await text(p, '.fs-grid thead')));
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
  };
  await Promise.all(Object.entries(tests).filter(([k]) => !SO || SO.split(',').includes(k)).map(([k, f]) => f().catch((e) => check(k, false, e.message.split('\n').slice(0, 4).join(' ')))));
  await browser.close();
  server.close();
  console.log(bad ? `mesa: ${bad} de ${n} falharam` : `mesa: ${n} verificações, tudo certo`);
  process.exit(bad ? 1 : 0);
})();
