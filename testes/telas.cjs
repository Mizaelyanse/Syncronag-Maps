// Usa o app como uma pessoa usaria, no modo demonstração. Não toca o servidor.
// node testes/telas.cjs [pasta do site]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../dist'));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[path.extname(f)] ?? 'application/octet-stream' }); r.end(e ? '' : d); });
});
let bad = 0;
const check = (name, ok, extra = '') => { if (!ok) { bad++; console.log('FALHOU', name, extra); } };

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const open = async (options) => {
    const page = await (await browser.newContext(options)).newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    await page.addInitScript(() => { window.print = () => { window.printed = document.querySelector('.print-sheet').innerText; }; });
    await page.goto(url);
    return page;
  };

  /** Sem internet, o site abre inteiro: também as telas que ninguém abriu ainda, que agora ficam em arquivos próprios. */
  const offline = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1324, height: 700 } }), p = await ctx.newPage(); p.setDefaultTimeout(20000); await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready);
    const parts = await p.evaluate(() => fetch('./telas.json').then((r) => r.json())); check('a lista de telas saiu', parts.length > 15 && parts.some((x) => /MapView/.test(x)), String(parts.length));
    let kept = 0; for (let i = 0; i < 40 && kept < parts.length; i++) { await new Promise((ok) => setTimeout(ok, 500)); kept = await p.evaluate(async (l) => { const c = await caches.open('app-v2'); let n = 0; for (const x of l) if (await c.match(new URL(x, location.href).href, { ignoreVary: true })) n++; return n; }, parts); }
    check('todas as telas guardadas para usar sem internet', kept === parts.length, `${kept} de ${parts.length}`);
    await ctx.setOffline(true); await p.reload(); await p.click('text=Ver demonstração'); await p.locator('.list:not(.spots) button').first().waitFor(); await p.locator('canvas.maplibregl-canvas').waitFor(); check('sem internet: o mapa abre', true); await ctx.close();
  };
  const desktop = async () => {
    const p = await open({ viewport: { width: 1324, height: 700 }, acceptDownloads: true });
    await p.click('text=Ver demonstração');
    const rows = p.locator('.list:not(.spots) button');
    await rows.first().waitFor();
    check('17 talhões na demonstração', (await rows.count()) === 17);
    check('área total', (await p.textContent('.total')).includes('2.441,8 ha'));

    await rows.nth(2).click();
    const name = p.locator('.field input >> nth=1');
    const before = await name.inputValue();
    await name.fill('Teste');
    await p.click('[title^="Desfazer"]');
    check('desfazer', (await name.inputValue()) === before);
    await p.click('[title^="Refazer"]');
    check('refazer', (await name.inputValue()) === 'Teste');
    await p.keyboard.press('Escape');
    await p.click('.field-head button').catch(() => {});

    const box = await p.locator('.map-canvas').boundingBox();
    const at = (x, y) => p.mouse.click(box.x + x, box.y + y);
    await p.click('.tools >> text=Enquadrar');
    await p.waitForTimeout(1300);
    await p.click('.tools >> text=Desenhar');
    for (const [x, y] of [[130, 390], [210, 390], [210, 460], [130, 460], [170, 425]]) { await at(x, y); await p.waitForTimeout(380); }
    await p.mouse.click(box.x + 170, box.y + 425, { button: 'right' });
    await p.click('text=Salvar talhão');
    await p.waitForTimeout(300);
    const make = p.locator('dialog button.primary');
    if (await make.count()) await make.click();
    await p.click('.field-head button').catch(() => {});
    check('botão direito apaga o ponto', (await p.evaluate(() => JSON.parse(localStorage['syncronag-maps:v1']).fields.at(-1).geometry.coordinates[0].length)) === 5);
    check('desenhar um talhão', (await rows.count()) === 18, `${await rows.count()} talhões`);
    await p.click('[title^="Desfazer"]');
    check('desfazer o desenho', (await rows.count()) === 17);

    await p.click('.tools >> text=Trajeto');
    await p.click('text=Desenhar mesmo assim');
    check('ferramenta de trajeto', await p.locator('.help >> text=Salvar trajeto').isVisible());
    await p.click('.help >> text=Cancelar');
    await p.click('.tools >> text=Especiais');
    check('escolher local', (await p.locator('dialog button').count()) > 8);
    await p.click('dialog >> text=Uma área especial');
    check('áreas especiais', (await p.locator('.picker li').allInnerTexts()).join() === 'Divisa da propriedade,Mata e floresta,Represa e lago,Curral,Área de risco,Energia elétrica');
    await p.keyboard.press('Escape');

    // fundo liso: nenhuma imagem de satélite é pedida, menos ao desenhar
    let asked = 0;
    p.on('request', (r) => { if (r.url().includes('World_Imagery')) asked++; });
    const pixel = async () => { const b64 = (await p.screenshot({ clip: { x: box.x + 115, y: box.y + box.height - 90, width: 1, height: 1 } })).toString('base64'); return p.evaluate(async (d) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${d}`)).blob()); const g = new OffscreenCanvas(1, 1).getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join(); }, b64); };
    await p.click('.ground >> text=Branco');
    await p.waitForTimeout(900);
    asked = 0;
    await p.mouse.move(box.x + 400, box.y + 300);
    await p.mouse.wheel(0, 500);
    await p.waitForTimeout(1200);
    check('fundo branco', (await pixel()) === '255,255,255', await pixel());
    check('fundo branco não baixa satélite', asked === 0, `${asked} imagens`);
    await p.click('.tools >> text=Desenhar');
    await p.waitForTimeout(1200);
    check('ao desenhar o satélite volta', (await pixel()) !== '255,255,255' && asked > 0);
    await p.click('.help >> text=Cancelar');
    await p.click('.ground >> text=Satélite');

    await p.click('text=Ver resumo');
    check('resumo', (await p.locator('dialog .tiles').innerText()).includes('2.441,8 ha'));
    await p.click('dialog >> text=Fechar');
    await p.click('text=Comparar duas safras');
    await p.locator('.map-other canvas').waitFor();
    check('comparar safras', (await p.locator('.cut-name').count()) === 2);
    await p.click('.versus >> text=Fechar');
    check('fechar comparação', (await p.locator('.map-other').count()) === 0);

    await p.click('text=Arquivo');
    const [kml] = await Promise.all([p.waitForEvent('download'), p.locator('.menu-list button', { hasText: 'Google Earth' }).or(p.locator('.menu-list button', { hasText: 'KML' })).first().click()]);
    check('exportar KML', fs.readFileSync(await kml.path(), 'utf8').includes('<Placemark'));
    if (!(await p.locator('.menu-list').count())) await p.click('text=Arquivo');
    await p.click('text=Imprimir mapa ou salvar');
    await p.click('dialog .primary');
    await p.waitForFunction(() => window.printed, null, { timeout: 60000 });
    check('imprimir mapa', /Fazenda Exemplo[\s\S]*2\.441,8 ha/.test(await p.evaluate(() => window.printed)));

    await p.check('aside >> text=Tela clara');
    check('tela clara', await p.evaluate(() => document.documentElement.hasAttribute('data-sun')));
    await p.uncheck('aside >> text=Tela clara');
    await p.click('.fold');
    check('recolher painel', await p.locator('.app.folded').count() === 1);
    await p.reload();
    await p.click('text=Ver demonstração');
    check('lembrar painel recolhido', await p.locator('.app.folded').count() === 1);
    check('lembrar alterações', (await p.evaluate(() => JSON.parse(localStorage['syncronag-maps:v1']).fields.filter((f) => f.name === 'Teste').length)) === 1);
  };

  const others = async () => {
    const t = await open({ viewport: { width: 1324, height: 700 } });
    check('login sem pedir aceite', await t.locator('[name=senha]').isVisible() && !(await t.locator('.terms').count()));
    await t.click('.login >> text=Termos e privacidade');
    check('termos para ler na entrada', await t.locator('dialog .terms').isVisible());
    const m = await open({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
    await m.locator('[name=senha]').waitFor();
    check('celular sem demonstração', (await m.locator('text=Ver demonstração').count()) === 0);
    check('celular oferece o aplicativo', (await m.locator('text=Baixar o aplicativo Android').count()) === 1);
    await m.fill('[name=empresa]', 'Fazenda Teste');
    await m.click('text=Esqueci a senha ou o usuário');
    check('recuperar acesso leva a empresa digitada', (await m.inputValue('[name=empresa]')) === 'Fazenda Teste' && (await m.locator('.login input').count()) === 6);
    await m.click('.login >> text=Voltar');
    check('voltar para a entrada', (await m.locator('[name=senha]').count()) === 1);
    await m.goto(url + '?visita=Fazenda+Teste');
    check('link do visitante leva a empresa e pede só o número', (await m.locator('.login input').first().inputValue()) === 'Fazenda Teste' && (await m.locator('.login input').count()) === 2);
    await m.click('text=Tenho usuário e senha');
    check('celular sem rolagem lateral', await m.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));
    // sem satélite, o fundo clareia para os talhões continuarem legíveis
    const c = await browser.newContext({ viewport: { width: 1000, height: 600 } });
    await c.route('https://*.arcgis.com/**', (r) => r.abort());
    const off = await c.newPage();
    await off.goto(url);
    await off.click('text=Ver demonstração');
    await off.waitForTimeout(4500);
    const { data } = await off.evaluate(async (b64) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()); const g = new OffscreenCanvas(1, 1).getContext('2d'); g.drawImage(i, 0, 0); return { data: [...g.getImageData(0, 0, 1, 1).data] }; }, (await off.screenshot({ clip: { x: 640, y: 80, width: 1, height: 1 } })).toString('base64'));
    check('fundo claro sem satélite', data[0] > 180, data.join());
    const s = await open({ viewport: { width: 1324, height: 700 } });
    await s.goto(url + '?selo=');
    check('conferir documento sem login', await s.locator('h1', { hasText: 'Conferir documento' }).isVisible());
    await s.goto(url);
    check('conferir documento está na tela de entrada', await s.locator('.login a', { hasText: 'Conferir documento' }).waitFor({ timeout: 9000 }).then(() => true, () => false));
  };

  // o Escritório no celular: a demonstração abre no tamanho do computador e a tela encolhe depois
  const touch = async () => {
    const p = await open({ viewport: { width: 1324, height: 800 } });
    await p.click('text=Ver demonstração');
    await p.locator('.list button').first().waitFor();
    const c = await p.context().newCDPSession(p);
    await c.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await p.setViewportSize({ width: 412, height: 800 });
    const fields = () => p.evaluate(() => JSON.parse(localStorage['syncronag-maps:v1'] ?? '{"fields":[]}').fields);
    const send = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y, id: 1 }] : [] });
    const tap = async (x, y) => { await send('touchStart', x, y); await send('touchEnd'); await p.waitForTimeout(420); };
    await p.waitForTimeout(1200);
    await p.click('.edit-map');
    check('ferramentas do Escritório no celular', (await p.locator('.edit-tools button').count()) >= 6);
    await p.click('.edit-tools >> text=Desenhar talhão');
    for (const [x, y] of [[100, 200], [300, 200], [300, 400], [100, 400]]) await tap(x, y);
    await send('touchStart', 300, 400);
    for (let i = 1; i <= 6; i++) { await send('touchMove', 300 + 5 * i, 400 + 10 * i); await p.waitForTimeout(30); }
    await send('touchEnd');
    await tap(100, 400);
    check('tocar num ponto oferece apagar', await p.locator('text=Apagar ponto').isVisible());
    await p.click('text=Apagar ponto');
    await p.click('text=Salvar talhão');
    await p.waitForTimeout(400);
    const over = p.locator('dialog[open]', { hasText: 'passa por cima' });
    check('desenho em cima de outro talhão pergunta antes', (await over.count()) === 1);
    if (await over.count()) await over.getByRole('button', { name: 'Salvar assim mesmo' }).click();
    await p.locator('.sheet-bar').waitFor();
    check('talhão novo abre para preencher', (await p.locator('.field input').count()) > 3);
    await p.waitForTimeout(700);
    check('desenhar com o dedo', (await fields()).at(-1).geometry.coordinates[0].length === 4);
    check('sem rolagem lateral ao editar', await p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));
  };

  for (const r of await Promise.allSettled([desktop(), others(), touch(), offline()])) if (r.status === 'rejected') { bad++; console.log('FALHOU', r.reason.message.slice(0, 400)); }
  check('nenhum erro de página', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(bad ? `telas: ${bad} problema(s)` : 'telas: tudo certo');
  process.exit(bad ? 1 : 0);
})();
