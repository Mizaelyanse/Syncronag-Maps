// O celular do Escritório, da chefia e do visitante: nada do menu do computador pode sumir, e cada um só vê o que é dele.
// O servidor é de mentira. node testes/celular.cjs [pasta do site]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../dist'));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[path.extname(f)] ?? 'application/octet-stream' }); r.end(e ? '' : d); }); });
const REF = fs.readFileSync(path.join(__dirname, '../.env.production'), 'utf8').match(/https:\/\/([^.]+)\.supabase/)[1];
let bad = 0, n = 0;
const check = (name, ok, extra = '') => { n++; if (!ok) { bad++; console.log('FALHOU celular:', name, extra); } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const PLUGINS = ['trajeto', 'locais', 'solo', 'tv', 'ordens', 'estoque', 'servico', 'toneis', 'pecuaria'];
const ROLES = {
  editor: { nome: 'Marcos Lima', papel: 'EDITOR', funcao: 'EDITOR', editaMapa: true },
  adm: { nome: 'Ana Prado', papel: 'ADM', funcao: 'ADM', editaMapa: false },
  dono: { nome: 'Rui Alves', papel: 'ADM', funcao: 'ADM', editaMapa: true },
  visitante: { nome: 'Paulo Reis', papel: 'TECNICO', funcao: 'VISITANTE', editaMapa: false, venceEm: new Date(Date.now() + 9e7).toISOString() },
};

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const id = '11111111-1111-4111-8111-111111111111', now = new Date().toISOString(), exp = Math.floor(Date.now() / 1000) + 3600;
  const X = -55.73, Y = -12.65, area = { type: 'Polygon', coordinates: [[[X, Y], [X + 0.004, Y], [X + 0.004, Y - 0.004], [X, Y - 0.004], [X, Y]]] };
  const rows = [['farms', 'f1', { id: 'f1', name: 'Fazenda Teste' }], ['farms', 'f2', { id: 'f2', name: 'Sítio Novo' }], ['seasons', 's1', { id: 's1', name: 'Safra 1' }], ['crops', 'c1', { id: 'c1', name: 'Soja', color: '#7a9a3a', unit: 'sc/ha' }], ['fields', 't1', { id: 't1', farmId: 'f1', number: '1', name: '', soil: '', geometry: area }]].map(([kind, i, data]) => ({ kind, id: i, data, deleted: false, created_at: now, updated_at: now }));
  const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', aal: 'aal1', session_id: id })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id, aud: 'authenticated', email: 'teste@zz', app_metadata: {}, user_metadata: {}, created_at: now } };

  const open = async (role, big, plugins = PLUGINS, more = {}) => {
    const user = { ...more, id, empresa: 'zz-celular', empresaNome: 'Fazenda Teste', login: role, trocarSenha: false, aceitarTermos: false, plugins, ...ROLES[role] };
    const ctx = await browser.newContext({ ...(big ? { viewport: { width: 1366, height: 768 } } : { ...devices['Pixel 7'], deviceScaleFactor: 1 }), locale: 'pt-BR', serviceWorkers: 'block' }), p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => check(`${role} sem erro na página`, false, e.message));
    await p.routeWebSocket(/realtime/, (w) => w.close());
    await p.route(/supabase\.co/, (r) => {
      const u = new URL(r.request().url()), head = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: head });
      const say = (v) => r.fulfill({ status: 200, headers: { ...head, 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(v) });
      return say(u.pathname.endsWith('/rpc/meu_perfil') ? user : u.pathname.endsWith('/auth/v1/user') ? session.user : u.pathname.endsWith('/maps_items') ? rows : []);
    });
    await p.route(/arcgis|esri|versao\.json/i, (r) => r.abort());
    await p.addInitScript(({ ref, session, user }) => { localStorage.setItem('syncronag-maps:user', JSON.stringify(user)); localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)); localStorage.setItem('syncronag-maps:avisos-depois', String(Date.now() + 9e9)); if (!user.novato) localStorage.setItem(`syncronag-maps:tutorial:${user.id}`, 'true'); }, { ref: REF, session, user });
    await p.goto(url);
    await p.locator('.map-canvas canvas').first().waitFor();
    return p;
  };
  const names = async (p, q) => (await p.locator(q).allInnerTexts()).map((x) => x.split('\n')[0].trim()).filter(Boolean);
  const text = async (p, q) => (await p.locator(q).allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  const tab = (p, name) => p.locator('.op-nav button', { hasText: name }).last().click();

  /** O que há no menu do computador tem de estar no Mais do celular. */
  const same = async (role, plugins, what) => {
    const [big, p] = await Promise.all([open(role, true, plugins), open(role, false, plugins)]);
    await big.click('.burger');
    await big.locator('.side button').first().waitFor();
    const all = await names(big, '.side button:not(.side-name)');
    await tab(p, 'Mais');
    await p.locator('.more-page').waitFor();
    const got = await names(p, '.more-page button'), lost = all.filter((x) => !got.includes(x) && !/^(Tela clara|Tela escura|Minha conta)$/.test(x));
    check(`${what}: nada do menu some no celular`, all.length > 6 && !lost.length, lost.join(', ') || `${all.length} no computador`);
    check(`${what}: cinco botões embaixo`, (await p.locator('.op-nav button').count()) === 5);
    await big.context().close();
    return p;
  };

  const tests = {
    editor: async () => {
      const p = await same('editor', PLUGINS, 'Escritório');
      await p.locator('.more-grid button', { hasText: 'TV da fazenda' }).click();
      check('TV avisa que é melhor no computador', /computador/.test(await text(p, 'dialog[open]')));
      await p.locator('dialog[open] button', { hasText: 'Abrir assim mesmo' }).click();
      check('e deixa abrir assim mesmo', /TV/.test(await text(p, 'dialog[open]')));
      await p.keyboard.press('Escape');
      await tab(p, 'Mapa');
      check('Escritório abre só com o mapa', !(await p.locator('.folha').count()));
      for (const [q, what] of [['.op-go', '.sheet-over'], ['.op-who', 'dialog[open]'], ['.op-nav > button:last-child', '.more-page']]) {
        await p.click(q);
        await p.locator(what).waitFor();
        await p.keyboard.press('Escape');
        await p.waitForTimeout(150);
        check(`voltar fecha ${what} (${q})`, !(await p.locator(what).count()));
      }
      const ground = () => p.evaluate(() => JSON.parse(localStorage['syncronag-maps:fundo'] ?? '"satelite"'));
      await p.click('.layers');
      const white = await ground();
      await p.click('.layers');
      check('camadas: um toque muda o fundo, outro volta', white === 'branco' && (await ground()) === 'satelite', white);
      await p.click('.op-go');
      const tools = await text(p, '.sheet-over');
      for (const x of ['Desenhar talhão', 'Desenhar trajeto', 'Apagar trajeto', 'Especiais', 'Fazendas, safras', 'Importar arquivo', 'Desfazer', 'Refazer', 'Últimas 7']) check(`ferramenta ${x}`, tools.includes(x));
      await p.locator('.sheet-over button', { hasText: 'Desenhar talhão' }).click();
      check('desenhando o menu sai da frente', !(await p.locator('.op-nav').count()) && (await p.locator('.help button', { hasText: 'Salvar talhão' }).isVisible()));
      await p.locator('.help button', { hasText: 'Cancelar' }).click();
      await tab(p, 'Ordens');
      check('ordens abre o registro', /Registro de OS/.test(await text(p, 'dialog[open] h1')));
      await tab(p, 'Tonéis');
      check('de uma tela vai para a outra', /Silos e tonéis/.test(await text(p, 'dialog[open] h1')) && (await p.locator('dialog[open]').count()) === 1);
      await tab(p, 'Mapa');
      await p.click('.op-who');
      await p.locator('dialog[open] .where').click();
      await p.locator('dialog[open] button', { hasText: 'Sítio Novo' }).click();
      check('troca de fazenda pelo nome', /Sítio Novo/.test(await text(p, '.op-who')));
    },
    bare: async () => { await same('editor', [], 'Escritório sem plugins'); },
    adm: async () => {
      const p = await same('adm', PLUGINS, 'Coordenadoria');
      await tab(p, 'Mapa');
      check('chefia fica no fundo branco, sem camadas', !(await p.locator('.layers').count()));
      check('chefia não desenha', !(await p.locator('.op-go.edit').count()));
      check('chefia abre só com o mapa', !(await p.locator('.folha').count()));
      await p.click('.tasks');
      check('ícone abre os números da fazenda', /Ordens em aberto/.test(await text(p, '.folha')));
      await p.keyboard.press('Escape');
      await p.click('.op-go');
      check('bolinha abre o ao vivo', /Nenhuma operação ao vivo no momento/.test(await text(p, '.folha')) && /Sair do ao vivo/.test(await text(p, '.folha')));
      await p.click('.op-go');
      check('e sai dele', !(await p.locator('.folha').count()));
      await tab(p, 'Auditoria');
      check('auditoria abre pela aba do olho', /Auditoria/.test(await text(p, 'dialog[open]')));
    },
    dono: async () => { const p = await same('dono', PLUGINS, 'Chefia sem Escritório'); check('sem Escritório, a chefia desenha', (await p.locator('.op-go.edit').count()) === 1); },
    tutorial: async () => {
      const shot = async (p, n) => { if (process.env.FOTOS) { await p.waitForTimeout(450); await p.screenshot({ path: path.join(process.env.FOTOS, `${n}.png`) }); } }, p = await open('visitante', false, PLUGINS, { novato: true }), say = () => text(p, '.tour-say'), next = async () => { await p.locator('.tour-say .primary').click(); await p.waitForTimeout(600); };
      await p.locator('dialog[open]', { hasText: 'Quer um tutorial rápido?' }).waitFor(); await shot(p, 'tour-0'); await p.locator('dialog[open] button', { hasText: 'Sim, quero ver' }).click(); await p.waitForTimeout(400);
      const near = (q) => p.evaluate((sel) => { const h = document.querySelector('.tour-hole')?.getBoundingClientRect(), b = [...document.querySelectorAll(sel)].map((x) => x.getBoundingClientRect())[0], s = document.querySelector('.tour-say').getBoundingClientRect(); return !!h && !!b && Math.abs(h.x + h.width / 2 - b.x - b.width / 2) < 3 && Math.abs(h.y + h.height / 2 - b.y - b.height / 2) < 3 && (s.bottom <= h.top + 1 || s.top >= h.bottom - 1) && s.top >= 0 && s.bottom <= innerHeight; }, q);
      check('tutorial: aponta a localização', /Onde você está/.test(await say()) && (await near('.maplibregl-ctrl-geolocate')), await say()); await shot(p, 'tour-1'); await next();
      check('tutorial: abre um talhão e aponta o caminho', /Ir até um talhão/.test(await say()) && (await near('.visit-go')), await say()); await shot(p, 'tour-2'); await next();
      check('tutorial: aponta a anotação', /Anotar o que você viu/.test(await say()) && (await near('.op-nav .op-go')), await say()); await shot(p, 'tour-3'); await next();
      check('tutorial: termina no mapa limpo', !(await p.locator('.tour, dialog[open], .sheet.open').count()) && (await p.locator('.op-go[aria-label="Escrever anotação"]').isVisible()));
      await p.reload(); await p.locator('.map-canvas canvas').first().waitFor(); await p.waitForTimeout(700); check('tutorial: pergunta uma vez só', !(await p.locator('.tour-ask').count()));
      await tab(p, 'Fazenda'); await p.locator('dialog[open] button', { hasText: 'Ver o tutorial' }).click(); await p.locator('.tour-say').waitFor(); check('tutorial: dá para ver de novo', /1 de 3/.test(await say())); await p.locator('.tour-say .quit').click(); check('tutorial: sai quando quiser', !(await p.locator('.tour').count()));
      const no = await open('visitante', false, PLUGINS, { novato: true }); await no.locator('button', { hasText: 'Não, obrigado' }).click(); await no.waitForTimeout(300); check('tutorial: quem não quer segue direto', !(await no.locator('.tour, .tour-ask').count())); await no.context().close(); await p.context().close();
    },
    visitante: async () => {
      const p = await open('visitante');
      await p.locator('.opbar.visit').waitFor();
      check('visitante: só o mapa e a anotação', !(await p.locator('.folha, .tasks, .bell:visible').count()) && (await p.locator('.op-nav button').count()) === 5 && (await p.locator('.op-go[aria-label="Escrever anotação"]').isVisible()));
      check('visitante: prazo e saída', /Visita liberada até/.test(await text(p, '.visit')) && (await p.locator('.op-nav button', { hasText: 'Sair' }).isVisible()));
      await p.click('.find');
      await p.keyboard.type('1');
      check('visitante: lupa acha o talhão', (await p.locator('#search-list li').count()) > 0);
      await p.keyboard.press('Escape');
      await p.click('.op-who');
      check('visitante: não cria nada', !/Nova/.test(await text(p, '.sheet-over')));
    },
  };
  await Promise.all(Object.entries(tests).map(([k, f]) => f().catch((e) => check(k, false, e.message.split('\n').slice(0, 3).join(' ')))));
  await browser.close();
  server.close();
  console.log(bad ? `celular: ${bad} de ${n} falharam` : `celular: ${n} verificações, tudo certo`);
  process.exit(bad ? 1 : 0);
})();
