// Usa o app como uma pessoa usaria, no modo demonstração. Não toca o servidor.
// node testes/telas.cjs [pasta do site]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../dist'));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const EDITION = fs.readFileSync(path.join(__dirname, '../src/Terms.tsx'), 'utf8').match(/EDITION = '([^']+)'/)[1];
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
  const open = async (options, terms = true) => {
    const page = await (await browser.newContext(options)).newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    await page.addInitScript((t) => { if (t) localStorage['syncronag-maps:termos'] = JSON.stringify(t); window.print = () => { window.printed = document.querySelector('.print-sheet').innerText; }; }, terms && EDITION);
    await page.goto(url);
    return page;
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
    for (const [x, y] of [[130, 440], [210, 440], [210, 510], [130, 510]]) { await at(x, y); await p.waitForTimeout(380); }
    await p.click('text=Salvar polígono');
    await p.waitForTimeout(300);
    const make = p.locator('dialog button.primary');
    if (await make.count()) await make.click();
    await p.click('.field-head button').catch(() => {});
    check('desenhar um talhão', (await rows.count()) === 18, `${await rows.count()} talhões`);
    await p.click('[title^="Desfazer"]');
    check('desfazer o desenho', (await rows.count()) === 17);

    await p.click('.tools >> text=Trajeto');
    await p.click('text=Desenhar mesmo assim');
    check('ferramenta de trajeto', await p.locator('.help >> text=Salvar trajeto').isVisible());
    await p.click('.help >> text=Cancelar');
    await p.click('.tools >> text=Locais');
    check('escolher local', (await p.locator('dialog button').count()) > 8);
    await p.keyboard.press('Escape');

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

    await p.check('text=Modo sol, para ler');
    check('modo sol', await p.evaluate(() => document.documentElement.hasAttribute('data-sun')));
    await p.uncheck('text=Modo sol, para ler');
    await p.click('.fold');
    check('recolher painel', await p.locator('.app.folded').count() === 1);
    await p.reload();
    await p.click('text=Ver demonstração');
    check('lembrar painel recolhido', await p.locator('.app.folded').count() === 1);
    check('lembrar alterações', (await p.evaluate(() => JSON.parse(localStorage['syncronag-maps:v1']).fields.filter((f) => f.name === 'Teste').length)) === 1);
  };

  const others = async () => {
    const t = await open({ viewport: { width: 1324, height: 700 } }, false);
    check('termos antes do login', await t.locator('.terms').isVisible() && !(await t.locator('[name=senha]').count()));
    const m = await open({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
    await m.locator('[name=senha]').waitFor();
    check('celular sem demonstração', (await m.locator('text=Ver demonstração').count()) === 0);
    check('celular oferece o aplicativo', (await m.locator('text=Baixar o aplicativo Android').count()) === 1);
    await m.fill('[name=empresa]', 'Fazenda Teste');
    await m.click('text=Esqueci a senha ou o usuário');
    check('recuperar acesso leva a empresa digitada', (await m.inputValue('[name=empresa]')) === 'Fazenda Teste' && (await m.locator('.login input').count()) === 6);
    await m.click('.login >> text=Voltar');
    check('voltar para a entrada', (await m.locator('[name=senha]').count()) === 1);
    check('celular sem rolagem lateral', await m.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth));
    // sem satélite, o fundo clareia para os talhões continuarem legíveis
    const c = await browser.newContext({ viewport: { width: 1000, height: 600 } });
    await c.route('https://server.arcgisonline.com/**', (r) => r.abort());
    const off = await c.newPage();
    await off.addInitScript((t) => { localStorage['syncronag-maps:termos'] = JSON.stringify(t); }, EDITION);
    await off.goto(url);
    await off.click('text=Ver demonstração');
    await off.waitForTimeout(4500);
    const { data } = await off.evaluate(async (b64) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()); const g = new OffscreenCanvas(1, 1).getContext('2d'); g.drawImage(i, 0, 0); return { data: [...g.getImageData(0, 0, 1, 1).data] }; }, (await off.screenshot({ clip: { x: 640, y: 80, width: 1, height: 1 } })).toString('base64'));
    check('fundo claro sem satélite', data[0] > 180, data.join());
    const s = await open({ viewport: { width: 1324, height: 700 } });
    await s.goto(url + '?selo=');
    check('conferir selo sem login', await s.locator('text=Conferir selo').isVisible());
  };

  for (const r of await Promise.allSettled([desktop(), others()])) if (r.status === 'rejected') { bad++; console.log('FALHOU', r.reason.message.slice(0, 400)); }
  check('nenhum erro de página', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(bad ? `telas: ${bad} problema(s)` : 'telas: tudo certo');
  process.exit(bad ? 1 : 0);
})();
