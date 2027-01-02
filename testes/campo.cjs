// O ao vivo do operador no Android: tela apagada, sem internet, sinal lento e aplicativo fechado no meio.
// O lado Android e o servidor são de mentira. O que depende do aparelho de verdade é conferido no campo.
// node testes/campo.cjs [pasta do site]
const { chromium, devices } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] ?? path.join(__dirname, '../dist'));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPE[path.extname(f)] ?? 'application/octet-stream' }); r.end(e ? '' : d); }); });
const env = fs.readFileSync(path.join(__dirname, '../.env.production'), 'utf8'), REF = env.match(/https:\/\/([^.]+)\.supabase/)[1];
let bad = 0, n = 0;
const check = (name, ok, extra = '') => { n++; if (!ok) { bad++; console.log('FALHOU campo:', name, extra); } };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Metros pintados: o texto encolhe quando um trecho reto é simplificado, então o tamanho dele não serve. */
const meters = (text) => {
  const s = Buffer.from((text || 'L||').split('|')[1] ?? '', 'base64');
  let i = 0, x = 0, y = 0, sum = 0;
  const take = () => { let v = 0, k = 1, b; do { b = s[i++] ?? 0; v += (b & 127) * k; k *= 128; } while (b & 128 && i < s.length); return v % 2 ? -(v + 1) / 2 : v / 2; };
  while (i < s.length) { const size = take(); for (let k = 0; k < size && i < s.length; k++) { const dx = take(), dy = take(); x += dx; y += dy; if (k) sum += Math.hypot(dx, dy) / 10; } }
  return Math.round(sum);
};
/** Roda na página, antes de tudo. */
function android({ ref, session, user }) {
  if (!localStorage.getItem('syncronag-maps:user')) { localStorage.setItem('syncronag-maps:user', JSON.stringify(user)); localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)); }
  localStorage.setItem('syncronag-maps:avisos-depois', String(Date.now() + 9e9));
  let hidden = false, n = 0, rec = null, ear = null;
  const held = [], watch = new Map(), real = window.fetch.bind(window), log = (window.__log = { held: 0, app: 0, awake: null, battery: 0 });
  Object.defineProperty(Document.prototype, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
  window.__net = sessionStorage.getItem('net') || 'ok';
  const go = async (url, o) => { if (window.__net === 'off') throw new TypeError('Failed to fetch'); if (window.__net === 'slow' && /servico_enviar/.test(url)) await new Promise((ok) => setTimeout(ok, 4000)); return real(url, o); };
  // tela apagada: o Android segura o que a página pede
  window.fetch = (i, o) => (hidden ? (log.held++, new Promise((ok, no) => held.push(() => go(String(i.url ?? i), o).then(ok, no)))) : go(String(i.url ?? i), o));
  const every = window.setInterval.bind(window);
  window.setInterval = (f, ms, ...a) => { let last = 0; return every(() => { if (hidden && Date.now() - last < 60000) return; last = Date.now(); f(...a); }, ms); };
  const open = (t) => { const s = t.trim(); if (/^".*"$/.test(s)) return s.slice(1, -1); try { return JSON.parse(s); } catch { return t; } };
  window.androidBridge = { postMessage() {} };
  const m = (name, rtype = 'promise') => ({ name, rtype });
  window.Capacitor = {
    PluginHeaders: [{ name: 'BackgroundGeolocation', methods: [m('addWatcher', 'callback'), m('removeWatcher')] }, { name: 'CapacitorHttp', methods: [m('request')] }, { name: 'Arquivo', methods: [m('compartilhar'), m('salvar')] }, { name: 'Campo', methods: [m('acordado'), m('bateria'), m('liberarBateria'), m('pronto'), m('resolver'), m('gravar'), m('pararGravacao'), m('pintou'), m('pontos'), m('guardar'), m('guardado'), m('addListener', 'callback'), m('removeListener')] }],
    nativeCallback: (p, name, o, cb) => { if (p === 'Campo') { if (name === 'addListener') ear = cb; else ear = null; return String(++n); } watch.set(String(++n), cb); return String(n); },
    nativePromise: async (p, name, o) => {
      if (name === 'removeWatcher') watch.delete(o.id);
      if (p === 'Campo') {
        // o arquivo do Android sobrevive a recarregar a página
        const file = (k, v) => (v === undefined ? sessionStorage.getItem('arq:' + k) : sessionStorage.setItem('arq:' + k, v));
        if (name === 'pronto') return { exata: true, gps: true, avisos: true, bateria: true, economia: !!window.__economia, ligado: !!rec };
        if (name === 'resolver') { log.fixed = o.item; window.__economia = false; }
        if (name === 'gravar') { if (window.__semGravador) throw Object.assign(new Error('gravador')); rec = o; log.job = o; if (!o.continua) file('pontos', '[]'); }
        if (name === 'pararGravacao') rec = null;
        if (name === 'pintou') log.painted = o.ate;
        if (name === 'pontos') return { pontos: JSON.parse(file('pontos') ?? '[]').filter((x) => x[0] > o.desde) };
        if (name === 'guardar') file(o.nome, o.texto ?? '');
        if (name === 'guardado') return { texto: file(o.nome) || undefined };
      }
      if (p === 'Arquivo') { (window.__papeis ??= []).push({ name, nome: o.nome, pdf: atob(o.dados.slice(0, 8)).startsWith('%PDF'), fim: atob(o.dados.slice(-12)).includes('EOF'), n: o.dados.length }); if (window.__semPasta) throw new Error('salvar'); return name === 'salvar' ? { onde: 'Downloads' } : {}; }
      if (name === 'acordado') log.awake = o.ligar;
      if (name === 'bateria') return { livre: false };
      if (name === 'liberarBateria') log.battery++;
      if (p !== 'CapacitorHttp') return {};
      log.app++;
      if (o.data !== undefined && typeof o.data !== 'string') throw new Error('corpo');
      const r = await go(o.url, { method: o.method, headers: o.headers, body: o.data }), t = await r.text(), headers = { null: `HTTP/1.1 ${r.status}` };
      r.headers.forEach((v, k) => { headers[k] = v; });
      return { status: r.status, headers, url: o.url, data: open(t) };
    },
  };
  window.__gps = (longitude, latitude) => {
    if (rec) {
      const f = { longitude, latitude, accuracy: 5, time: Date.now() }, l = JSON.parse(sessionStorage.getItem('arq:pontos') ?? '[]');
      l.push([f.time, longitude, latitude, 5]); sessionStorage.setItem('arq:pontos', JSON.stringify(l));
      if (ear && !window.__asleep) ear(f); // dormindo de verdade, nem o aviso do ponto chega à página
      return 1;
    }
    for (const cb of watch.values()) cb({ longitude, latitude, accuracy: 5, time: Date.now() }); return watch.size; };
  window.__screen = (on) => { hidden = !on; document.dispatchEvent(new Event('visibilitychange')); if (on) held.splice(0).forEach((f) => f()); };
}

(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const id = '11111111-1111-4111-8111-111111111111', now = new Date().toISOString(), exp = Math.floor(Date.now() / 1000) + 3600;
  const user = { id, empresa: 'zz-campo', empresaNome: 'Fazenda Teste', login: 'joao', nome: 'João', papel: 'TECNICO', funcao: 'OPERADOR', trocarSenha: false, aceitarTermos: false, plugins: ['servico'] };
  const session = { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', aal: 'aal1', session_id: id })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id, aud: 'authenticated', email: 'joao@zz', app_metadata: {}, user_metadata: {}, created_at: now } };
  const X = -55.73, Y = -12.65, area = { type: 'Polygon', coordinates: [[[X, Y], [X + 0.004, Y], [X + 0.004, Y - 0.004], [X, Y - 0.004], [X, Y]]] };
  const rows = [['farms', 'f1', { id: 'f1', name: 'Fazenda Teste' }], ['seasons', 's1', { id: 's1', name: 'Safra 1' }], ['crops', 'c1', { id: 'c1', name: 'Soja', color: '#7a9a3a', unit: 'sc/ha' }], ['fields', 't1', { id: 't1', farmId: 'f1', number: '1', name: '', soil: '', geometry: area }]].map(([kind, i, data]) => ({ kind, id: i, data, deleted: false, created_at: now, updated_at: now }));
  const sv = '22222222-2222-4222-8222-222222222222', job = { id: sv, campo: 't1', safra: 's1', tipo: 'pulverizacao', cultura: null, largura: 20, dia: new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), status: 'programado', feito: 0, operador: id, ordem: null, nome: 'Pulverização', recado: null, bracal: null, prioridade: 1, equipe: null, local: null, pediu: null, devolvido: null, criado_em: now, inicio_em: null, fim_em: null, mudou_em: now };

  /** Um operador com o seu próprio servidor de mentira. */
  const phone = async (over = {}, ordens = [], rotinas = []) => {
    const db = { got: [], sheets: {}, key: [], job: { ...job }, get total() { return Object.values(this.sheets).reduce((n, t) => n + meters(t), 0); } }, ctx = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' }), p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => check('sem erro na página', false, e.message));
    await p.routeWebSocket(/realtime/, (w) => w.close());
    await p.route(/supabase\.co/, async (r) => {
      const q = r.request(), u = new URL(q.url()), say = (v) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(v) });
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (u.pathname.endsWith('/rpc/meu_perfil')) return say({ ...user, ...over });
      if (/rpc\/(ordem_minha|rotina_marcar|ordem_produtos_usados|ocorrencia_abrir|ocorrencia_fechar|servico_trocar_maquina)$/.test(u.pathname)) { (db.calls ??= []).push({ at: u.pathname.split('/').pop(), ...q.postDataJSON() }); return say('246400'); }
      if (u.pathname.endsWith('/rpc/lista_apoio')) return say({ produtos: [{ id: 'pp', nome: 'Glifosato', unidade: 'L' }], implementos: [], maquinas: [{ id: 'm1', nome: 'Trator azul' }, { id: 'm2', nome: 'Trator verde' }] });
      if (u.pathname.endsWith('/ocorrencias')) return say((Date.now() < (db.slow ?? 0) ? [] : db.calls ?? []).filter((c) => c.at === 'ocorrencia_abrir').map((c) => ({ id: c.p_id, motivo: c.p.motivo, gravidade: c.p.motivo === 'acidente' ? 'acidente' : 'simples', texto: null, parado: c.p.parado, servico: c.p.servico, ordem: null, maquina: c.p.maquina, maquina_nome: 'Trator azul', campo: 't1', local: null, pessoa: id, pessoa_nome: 'João', inicio_em: c.p.em, fim_em: db.calls.find((x) => x.at === 'ocorrencia_fechar' && x.p_id === c.p_id)?.p_em ?? null, fim_por: null, conferida_em: null, conferida_por: null, notas: [] })));
      if (u.pathname.endsWith('/rpc/telefones_da_chefia')) return say([{ nome: 'Ana Prado', funcao: 'ADM', telefone: '19900000000' }]);
      if (u.pathname.endsWith('/rpc/minhas_ordens')) return say(ordens.filter((o) => !o.aberta).map((o) => o.id));
      if (u.pathname.endsWith('/ordens')) return say(ordens);
      if (u.pathname.endsWith('/rotinas')) return say(rotinas);
      if (u.pathname.endsWith('/auth/v1/user')) return say(session.user);
      if (u.pathname.endsWith('/rpc/servico_enviar')) { const b = q.postDataJSON(); db.got.push({ ...b, at: Date.now() }); db.sheets[b.p_folha ?? id] = b.p_pintura; for (const t of b.p_troca ?? []) delete db.sheets[t]; db.job = { ...db.job, status: b.p_estado, feito: b.p_feito, inicio_em: now }; return say('ok'); }
      if (u.pathname.endsWith('/servicos')) return say([/contorno/.test(u.search) ? { id: sv, contorno: area } : db.job]);
      if (u.pathname.endsWith('/servicos_pintura')) return say(Object.entries(db.sheets).map(([por, pintura]) => ({ servico: sv, por, pintura })));
      if (u.pathname.endsWith('/rpc/servico_dizer')) { const b = q.postDataJSON(); (db.said ??= []).push({ ...b, at: Date.now() }); db.job = { ...db.job, ...(b.p_terminou ? { terminou_em: b.p_em, terminou_por: 'João' } : { parou_motivo: b.p_motivo, terminou_em: null, paradas: [{ em: b.p_em, motivo: b.p_motivo, por: 'João' }] }) }; return say('ok'); }
      if (u.pathname.endsWith('/rpc/servico_epi')) { (db.epi ??= []).push(q.postDataJSON()); return say('ok'); }
      if (u.pathname.endsWith('/rpc/servico_chave')) { db.key.push(q.postDataJSON().p_chave); return say(null); }
      if (u.pathname.endsWith('/rpc/servico_entregar')) { const b = q.postDataJSON(); db.handed = b; db.sheets[b.p_folha] = b.p_pintura; return say('ok'); }
      if (over.meuSetor && u.pathname.endsWith('/pecuaria_equipe')) return say([{ usuario: id }]);
      if (u.pathname.endsWith('/maps_plugin_items')) return say(over.linhas ?? []);
      if (u.pathname.endsWith('/rpc/ruas_corrigir')) { (db.ruas ??= []).push(q.postDataJSON()); return say(null); }
      if (u.pathname.endsWith('/maps_items')) return say(rows);
      return say([]);
    });
    await p.route(/arcgis|esri|versao\.json/i, (r) => r.abort());
    // o EPI tem a prova dele: nas outras, já foi confirmado hoje
    if (!over.epi) await p.addInitScript((k) => localStorage.setItem('syncronag-maps:epi', JSON.stringify([k])), `${sv}:${new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10)}`);
    await p.addInitScript(android, { ref: REF, session, user: { ...user, ...over } });
    await p.goto(url);
    await p.waitForSelector('.go.start');
    /** Abre o serviço em andamento e para: continua depois, com o motivo, ou terminou. */
    const halt = async (done = false) => { await p.locator('.op-going').click(); if (done) return p.locator('.op-acts .done').click(); await p.locator('.halt').click(); await p.locator('.reasons button', { hasText: 'Chuva' }).click(); };
    let i = 0;
    /** Anda pelo tempo pedido, com o mesmo número de passos em qualquer máquina: cheia, ela só demora mais. */
    const walk = async (ms) => { const end = Date.now() + ms, last = i + Math.floor(ms / 310); while (Date.now() < end || i < last) { const l = Math.floor(i / 20), k = i % 20; await p.evaluate(([a, b]) => window.__gps(a, b), [X + 0.0008 + (l % 2 ? 19 - k : k) * 0.00006, Y - 0.0006 - l * 0.00018]); i++; await sleep(300); } };
    const bar = async () => (await p.locator('.folha').innerText()).replace(/\s+/g, ' '), start = async () => { await p.locator('.go.start').first().click(); await p.waitForSelector('.op-going'); };
    const net = (v) => p.evaluate((x) => { window.__net = x; sessionStorage.setItem('net', x); if (x === 'ok') dispatchEvent(new Event('online')); }, v);
    return { p, db, walk, bar, start, net, halt };
  };

  /** Antes de pulverizar, o EPI: falta avisa e não começa; completo começa, mesmo sem internet. */
  const gear = async () => {
    const { p, db, net, halt } = await phone({ epi: true }), shot = async (n) => { if (process.env.FOTOS) { await sleep(300); await p.screenshot({ path: path.join(process.env.FOTOS, `${n}.png`) }); } }, box = p.locator('dialog[open]', { hasText: 'Você está com o EPI?' }), ok = box.locator('button', { hasText: 'Estou com tudo' });
    await p.locator('.go.start').first().click(); await box.waitFor(); await sleep(1200);
    check('EPI: pergunta antes de pulverizar, sem nada marcado', (await box.locator('input:checked').count()) === 0 && (await box.locator('input').count()) === 6 && (await ok.isDisabled()) && !(await p.locator('.op-going').count())); await shot('epi');
    await box.locator('label', { hasText: 'Luvas' }).click(); await box.locator('button', { hasText: 'Falta alguma coisa' }).click(); for (let i = 0; i < 40 && !db.epi; i++) await sleep(150);
    check('EPI: faltou, o Escritório sabe o quê e o serviço não começa', /Macacão e avental, Botas/.test(db.epi?.[0].p_falta) && !/Luvas/.test(db.epi[0].p_falta) && db.epi[0].p_itens.join() === 'Luvas' && !(await p.locator('.op-going').count()), JSON.stringify(db.epi)); await shot('epi-falta');
    await net('off'); await p.locator('.go.start').first().click(); for (const l of await box.locator('label').all()) await l.click(); await ok.click(); await p.waitForSelector('.op-going'); check('EPI: sem internet, começa do mesmo jeito', db.epi.length === 1);
    await net('ok'); for (let i = 0; i < 60 && db.epi.length < 2; i++) await sleep(200); check('EPI: a confirmação chega quando o sinal volta', db.epi[1]?.p_itens.length === 6 && !db.epi[1].p_falta, JSON.stringify(db.epi));
    await sleep(800); await halt(); await p.locator('.go.start').first().click(); await p.waitForSelector('.op-going'); check('EPI: no mesmo dia não pergunta de novo', !(await box.count()));
    await p.context().close();
  };

  const dark = async () => {
    const { p, db, walk, start, bar, halt } = await phone();
    check('pede para funcionar em segundo plano', await p.locator('.ask-alerts', { hasText: 'tela apagada' }).isVisible());
    await p.locator('.ask-alerts button', { hasText: 'Permitir' }).click();
    check('abre a permissão do Android', (await p.evaluate(() => window.__log.battery)) === 1);
    // a tela do operador: menu, folha e o talhão no mapa
    check('menu do operador', (await p.locator('.op-nav button').allInnerTexts()).map((x) => x.trim()).filter(Boolean).join() === 'Mapa,Ocorrência,Iniciar,Conta');
    await p.locator('.op-nav button', { hasText: 'Mapa' }).click();
    check('o mapa fica limpo, sem folha', !(await p.locator('.folha').count()));
    check('ícone mostra quantas missões', (await p.locator('.tasks').innerText()).trim() === '1');
    await p.locator('.tasks').click();
    check('ícone abre a lista por dia', /Hoje|Ficou para trás/.test(await p.locator('.folha').innerText()));
    check('a tarefa mostra o dia', /Hoje|\d\d\/\d\d/.test(await p.locator('.op-days .when').first().innerText()));
    await p.locator('.op-days .os-folder').first().click();
    check('a pasta abre o que o Escritório preencheu', /Largura de trabalho/.test(await p.locator('dialog[open]').innerText()));
    await p.locator('dialog[open] .primary').click();
    await p.locator('.op-days .job').first().click();
    await p.locator('.op-links .back').click();
    check('lista de serviços', /Seus serviços[\s\S]*Pulverização/.test(await p.locator('.folha').innerText()));
    await p.locator('.op-nav button', { hasText: 'Mapa' }).click();
    await p.evaluate(async () => { const b = document.querySelector('.op-go'); b.click(); await new Promise((ok) => setTimeout(ok, 150)); b.click(); });
    await p.waitForSelector('.folha.one');
    check('dois toques seguidos não iniciam', !(await p.locator('.op-going').count()));
    await p.waitForTimeout(800);
    check('botão do meio abre o próximo serviço, sem iniciar', (await p.locator('.go.start').count()) === 1 && (await p.locator('.op-going').count()) === 0);
    await start();
    await walk(3000);
    await p.locator('.op-going').click();
    { const a = await p.locator('.op-acts .done').boundingBox(), b = await p.locator('.op-acts .halt').boundingBox(); check('Terminei e Continuo depois ficam lado a lado', Math.abs(a.y - b.y) < 3 && Math.abs(a.width - b.width) < 6 && b.x > a.x, JSON.stringify([a, b])); }
    check('um toque no serviço em andamento não para', (await p.locator('.halt').isVisible()) && (await p.evaluate(() => window.__gps(0, 0))) === 1);
    await p.locator('.op-links button').click();
    check('mantém o celular acordado', (await p.evaluate(() => window.__log.awake)) === true);
    await p.evaluate(() => window.__screen(false));
    const off = Date.now();
    await walk(24000);
    const sent = db.got.filter((g) => g.at > off + 1500);
    check('tela apagada: continua enviando', sent.length >= 2, `${sent.length} envios`);
    check('tela apagada: a pintura cresce', sent.length > 1 && meters(sent.at(-1).p_pintura) > meters(sent[0].p_pintura) + 40 && (sent.at(-1).p_lng !== sent[0].p_lng || sent.at(-1).p_lat !== sent[0].p_lat), sent.map((g) => `${meters(g.p_pintura)} em ${g.p_lng},${g.p_lat}`).join(' | '));
    check('tela apagada: sai pelo lado do aplicativo', (await p.evaluate(() => window.__log.app)) >= 2);
    await p.evaluate(() => window.__screen(true));
    await sleep(800);
    check('tela acesa: mostra que trabalha', /Trabalhando/.test(await bar()), await bar());
    await halt();
    await sleep(1500);
    check('parar chega ao servidor', db.got.at(-1).p_estado === 'parado');
    check('continua depois: o motivo chega depois da pintura', db.said?.length === 1 && !db.said[0].p_terminou && db.said[0].p_motivo === 'Chuva' && db.said[0].at >= db.got.at(-1).at, JSON.stringify(db.said));
    check('parar desliga o GPS e solta o celular', (await p.evaluate(() => window.__gps(0, 0))) === 0 && (await p.evaluate(() => window.__log.awake)) === false);
  };
  const offline = async () => {
    const { p, db, walk, start, bar, net, halt } = await phone();
    await start();
    await walk(4000);
    await net('off');
    await walk(4000);
    const pct = async () => +((await bar()).match(/([\d,]+)%/)?.[1] ?? '0').replace(',', '.'), before = await pct();
    await p.reload();
    await p.waitForSelector('.op-going');
    await sleep(500);
    check('aplicativo fechado no meio: volta trabalhando', (await pct()) > before * 0.6, `${before} para ${await pct()}`);
    await walk(2000);
    await halt();
    const n0 = db.got.length, size = db.total;
    await net('ok');
    await sleep(2500);
    check('internet voltou: parado, com tudo o que pintou', db.got.length > n0 && db.got.at(-1).p_estado === 'parado' && db.total > size + 40, `${size} para ${db.total} m`);
    // celular trocado, sem internet na hora de iniciar: não pode apagar o que já estava feito
    const full = db.total;
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('executando')) localStorage.removeItem(k); for (const k of Object.keys(sessionStorage)) if (k.startsWith('arq:')) sessionStorage.removeItem(k); });
    await net('off');
    await p.reload();
    await p.waitForSelector('.go.start');
    await start();
    await walk(2500);
    await net('ok');
    await walk(1500);
    await sleep(1500);
    check('a pintura que estava no servidor não se perde', db.total > full + 20 && Object.keys(db.sheets).length === 2, `${full} para ${db.total} m, ${Object.keys(db.sheets).length} folhas`);
    // sinal lento: um "andando" atrasado não pode chegar depois do "parou"
    await net('slow');
    await walk(10500);
    await halt(true);
    await sleep(9500);
    check('terminei: chega por último, e o serviço espera conferência', db.said?.at(-1).p_terminou === true && db.said.at(-1).at >= db.got.at(-1).at, JSON.stringify(db.said));
    check('na lista aparece aguardando conferência', /Aguardando conferência/.test(await p.locator('body').innerText()));
    check('sinal lento: termina parado', db.got.at(-1).p_estado === 'parado', JSON.stringify(db.got.slice(-3).map((g) => g.p_estado)));
  };
  /** A página dorme de verdade: nem relógio, nem ponto. O Android guarda, e ela pinta tudo ao acordar. */
  const asleep = async () => {
    const { p, db, walk, start, net, halt } = await phone();
    await p.evaluate(() => { window.__economia = true; });
    await p.locator('.go.start').first().click();
    check('avisa da economia de bateria antes de iniciar', /economia de bateria/.test(await p.locator('dialog[open]').innerText()));
    await p.locator('dialog[open] button', { hasText: 'Arrumar' }).click();
    await p.locator('dialog[open] .primary', { hasText: 'Iniciar' }).click();
    await p.waitForSelector('.op-going');
    const job = await p.evaluate(() => window.__log.job);
    check('o Android recebe o que precisa para pintar sozinho', job.chave.length === 64 && job.servico === sv && job.mx > 1e5 && job.leste > job.oeste && job.sul < job.norte && /^https/.test(job.url), JSON.stringify(job).slice(0, 200));
    await walk(4000);
    await p.evaluate(() => { window.__asleep = true; window.__screen(false); });
    const before = db.total;
    db.sheets[job.folha] = 'L|AgAAAAA=|'; // o que o Android mandou enquanto isso
    await walk(12000);
    await p.evaluate(() => { window.__asleep = false; window.__screen(true); });
    // o vaivém do teste pula de linha, e cada pulo espera 10 segundos: só acordado, daria no máximo 230 m
    await walk(8500);
    // parado a partir daqui: esperar mais não cria pintura nova, só dá tempo de a máquina ocupada enviar a que já existe
    for (let k = 0; k < 60 && !(db.total > before + 260 && !(job.folha in db.sheets)); k++) await sleep(250);
    check('acordou: pinta tudo o que o Android guardou', db.total > before + 260, `${before} para ${db.total} m`);
    check('a folha do Android sai quando a página já cobriu', !(job.folha in db.sheets), Object.keys(db.sheets).join());
    check('a chave do aparelho foi registrada', db.key.length === 1 && db.key[0] === job.chave);
    check('diz ao Android até onde pintou', (await p.evaluate(() => window.__log.painted)) > 0);
    // sai da conta sem internet, com pintura por enviar: ela segue pela chave, com ninguém na conta
    await net('off');
    await walk(3000);
    await halt();
    const had = db.total;
    await p.evaluate((ref) => { localStorage.removeItem('syncronag-maps:user'); localStorage.removeItem(`sb-${ref}-auth-token`); localStorage.setItem('syncronag-maps:user', 'null'); }, REF);
    // a internet só volta com o aplicativo aberto de novo, já sem ninguém na conta
    await p.evaluate(() => sessionStorage.setItem('net', 'ok'));
    await p.reload();
    for (let k = 0; k < 30 && !db.handed; k++) await sleep(500);
    await sleep(1000);
    check('fora da conta: a pintura chega pela chave do aparelho', db.handed?.p_chave === job.chave && db.total > had + 20, `${had} para ${db.total} m`);
    check('entregue: nada fica no celular', await p.evaluate(() => !Object.keys(localStorage).some((k) => /executando|entrega/.test(k))));
  };
  /** O serviço do Android não ligou: vai pelo caminho de antes. */
  const plain = async () => {
    const { p, db, walk, start, halt } = await phone();
    await p.evaluate(() => { window.__semGravador = true; });
    await start();
    await walk(5000);
    await halt();
    await sleep(1500);
    check('sem o serviço do Android, grava como antes', db.total > 60 && db.got.at(-1).p_estado === 'parado', `${db.total} m`);
  };
  const yesterday = async () => {
    const { p, db } = await phone(), old = new Date(Date.now() - 864e5).toISOString();
    db.job = { ...db.job, status: 'parado', feito: 40, inicio_em: old, mudou_em: old, dia: new Date(Date.now() - 864e5 - 3 * 36e5).toISOString().slice(0, 10) };
    await p.reload();
    await p.locator('dialog[open]', { hasText: 'Terminou?' }).waitFor();
    check('no outro dia pergunta se terminou', /você começou Pulverização, talhão 1, com 40% feito/.test((await p.locator('dialog[open]').innerText()).replace(/\s+/g, ' ')), await p.locator('dialog[open]').innerText());
    await p.locator('dialog[open] button', { hasText: 'Não terminei' }).click();
    await p.locator('.reasons button', { hasText: 'Faltou produto' }).click();
    await sleep(800);
    check('a resposta chega com o motivo, e não pergunta de novo', db.said?.[0].p_motivo === 'Faltou produto' && !(await p.locator('dialog[open]').count()));
  };
  /** Lista de serviços: um toque na rotina, abrir a própria OS sem sinal, e o produto no fim. */
  const list = async () => {
    const od = '33333333-3333-4333-8333-333333333333', shot = async (p, n) => { if (process.env.FOTOS) { await sleep(300); await p.screenshot({ path: path.join(process.env.FOTOS, `${n}.png`) }); } };
    const { p, db, net } = await phone({ jeito: 'lista', plugins: ['servico', 'ordens'] }, [{ id: od, campo: 't1', safra: 's1', numero: '246399', tipo: 'Pulverização', data: new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), inicio: '00:00', fim: '00:00', aberta: true, por_dia: true, funcionario: 'f', funcionario_nome: 'João', maquina_nome: '', implemento_nome: '', observacao: '', por_nome: 'M', ordens_produtos: [], ordens_custos: null }], [{ id: 'r1', nome: 'Recolher os ovos', campo: null, local: 'Granja', dias: [0, 1, 2, 3, 4, 5, 6], pessoas: null, prioridade: null, ativa: true, desde: '2026-01-01', ate: null }]);
    db.job = { ...db.job, ordem: od, status: 'parado', feito: 90, inicio_em: now, mudou_em: now };
    await p.reload();
    await p.waitForSelector('.go.start');
    await p.evaluate(() => document.querySelector('.ask-alerts button:last-child')?.click());
    await p.locator('.op-links .back').click();
    const sheet = async () => (await p.locator('.folha').innerText()).replace(/\s+/g, ' ');
    check('lista: abrir OS, rotina e serviços separados', /Abrir serviço/.test(await sheet()) && /Rotina de hoje/.test(await sheet()) && /Recolher os ovos/.test(await sheet()) && /Para você/.test(await sheet()), await sheet());
    await shot(p, 'op-lista');
    { const size = p.viewportSize(); await p.setViewportSize({ width: 360, height: 640 }); await sleep(300); const seen = await p.evaluate(() => { const e = document.querySelector('.op-days .job'), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && e.contains(h); }); check('com rotina, o serviço fica à vista em celular pequeno', seen); await p.setViewportSize(size); await sleep(200); }
    await net('off');
    await p.locator('.op-routine button').click();
    check('rotina: um toque em Feito, mesmo sem sinal', (await p.locator('.op-routine .done').count()) === 1);
    await p.locator('.open-own').click();
    const t0 = Date.now();
    await p.locator('#open-where').fill('Curral de baixo'); await p.locator('.where li .free').click();
    await p.locator('#open-what').fill('Vaca atolada, tiramos com o trator');
    await shot(p, 'op-abrir');
    await p.locator('.open-os button.primary').click();
    check('abrir OS é rápido', Date.now() - t0 < 30000);
    await sleep(300);
    check('aberta sem sinal já aparece na lista', /Vaca atolada/.test(await sheet()) && !db.calls?.length, await sheet());
    await net('ok');
    await sleep(2500);
    const own = db.calls?.find((c) => c.at === 'ordem_minha');
    check('com sinal, a OS e a rotina chegam', own?.p.oque === 'Vaca atolada, tiramos com o trator' && own.p.local === 'Curral de baixo' && own.p.feito === true && db.calls.some((c) => c.at === 'rotina_marcar' && c.p_feita === true), JSON.stringify(db.calls));
    await p.locator('.op-days .job', { hasText: 'Pulverização' }).click();
    await p.locator('.op-links button', { hasText: 'Já terminei' }).click();
    await p.locator('dialog[open]', { hasText: 'Quanto de produto usou?' }).waitFor();
    await shot(p, 'op-produto');
    await p.locator('.used-lines select').selectOption('pp');
    await p.locator('.used-lines input').fill('12,5');
    await p.locator('dialog[open] button.primary').click();
    await sleep(900);
    const used = db.calls.find((c) => c.at === 'ordem_produtos_usados');
    check('serviço com produto pede a quantidade antes de encerrar', used?.p_id === od && used.p_produtos[0].quantidade === 12.5 && db.said?.at(-1).p_terminou === true, JSON.stringify(used));
  };
  /** Botão vermelho: três toques, a pintura pausa sem perder nada, e continua da mesma folha. */
  const trouble = async () => {
    const { p, db, walk, start, net, bar } = await phone(), shot = async (n) => { if (process.env.FOTOS) { await sleep(300); await p.screenshot({ path: path.join(process.env.FOTOS, `${n}.png`) }); } };
    await p.evaluate(() => document.querySelector('.ask-alerts button:last-child')?.click());
    await start();
    await walk(4000);
    await net('off');
    await p.locator('.op-bad').click();
    await shot('oc-motivos');
    check('ocorrência: tocar sem querer não envia nada', /O que houve\?/.test(await p.locator('dialog[open]').innerText()) && !db.calls?.length);
    await p.locator('.motives button', { hasText: 'Pneu furado' }).click();
    await p.locator('dialog[open] button.primary', { hasText: 'Sim, parei' }).click();
    await p.locator('.oc-bar').waitFor();
    check('ocorrência aberta fica à vista, e a pintura para', /Pneu furado/.test(await p.locator('.oc-bar').innerText()) && (await p.evaluate(() => window.__gps(0, 0))) === 0);
    check('nada tapa a faixa da ocorrência, nem o recado', await p.evaluate(() => { const e = document.querySelector('.oc-bar'), r = e.getBoundingClientRect(), h = document.elementFromPoint(r.right - 30, r.top + r.height / 2); return !!h && e.contains(h); }));
    await shot('oc-aberta');
    // o sinal volta e a lista do servidor ainda vem sem ela: a faixa não pode piscar nem sumir
    db.slow = Date.now() + 1800; await p.evaluate(() => { window.__sumiu = 0; const t = setInterval(() => { if (!document.querySelector('.oc-bar')) window.__sumiu++; }, 30); setTimeout(() => clearInterval(t), 4200); });
    await net('ok');
    await sleep(4300);
    check('o sinal volta: a faixa da ocorrência não some', (await p.evaluate(() => window.__sumiu)) === 0, String(await p.evaluate(() => window.__sumiu)));
    const a = db.calls?.find((c) => c.at === 'ocorrencia_abrir'), size = db.total, sheets = Object.keys(db.sheets).length;
    check('sem sinal: chega depois, com a hora certa e o serviço', a?.p.motivo === 'pneu' && a.p.parado === true && a.p.servico === sv && Date.now() - Date.parse(a.p.em) > 2000 && db.said?.at(-1).p_motivo === 'Pneu furado', JSON.stringify(a));
    await p.locator('.oc-bar').click();
    await p.locator('dialog[open] button', { hasText: 'Continuar com outro trator' }).click();
    await p.locator('dialog[open] button', { hasText: 'Trator verde' }).click();
    await p.waitForSelector('.op-going');
    await walk(3500);
    // o envio sai a cada 10 segundos
    for (let i = 0; i < 30 && !(db.total > size + 20); i++) await sleep(500);
    check('voltou: continua a mesma folha, sem perder um metro', db.total > size + 20 && Object.keys(db.sheets).length === sheets, `${size} para ${db.total} m, ${Object.keys(db.sheets).length} folhas`);
    check('trocou de trator e encerrou a ocorrência', db.calls.some((c) => c.at === 'servico_trocar_maquina' && c.p_maquina === 'm2') && db.calls.some((c) => c.at === 'ocorrencia_fechar' && c.p_id === a.p_id && /Trator verde/.test(c.p_nota)) && !(await p.locator('.oc-bar').count()), JSON.stringify(db.calls.map((c) => c.at)));
    await p.locator('.op-bad').click();
    await p.locator('.motives button', { hasText: 'Acidente' }).click();
    const calls = await p.locator('.calls a').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
    check('acidente: um toque liga para 192, 193 e a chefia', calls.join() === 'tel:192,tel:193,tel:19900000000', calls.join());
    await shot('oc-acidente');
  };
  const sectors = async () => {
    const { p, db, walk, start, halt } = await phone({ plugins: ['servico', 'pecuaria'], setor: 'completo', meuSetor: 'completo' });
    await start(); await walk(4000);
    await p.locator('.op-herd').click();
    check('troca de setor com o trator gravando: avisa que continua', /talhão 1 continua gravando/.test((await p.locator('dialog[open]').innerText()).replace(/\s+/g, ' ')), await p.locator('dialog[open]').innerText());
    await p.locator('dialog[open] .primary').click(); await p.waitForSelector('.herd-home');
    check('a faixa mostra o serviço na Pecuária', /Talhão 1 gravando/.test(await p.locator('.herd-running').innerText()));
    const size = db.total; await walk(6000); for (let i = 0; i < 30 && !(db.total > size + 40); i++) await sleep(500);
    check('na Pecuária, a pintura continua chegando', db.total > size + 40, `${size} para ${db.total} m`);
    const sheets = Object.keys(db.sheets).length, mid = db.total; await p.locator('.sector-go').click(); await p.locator('dialog[open] .primary').click(); await p.waitForSelector('.op-going'); await walk(2000); await halt(); await sleep(2500);
    check('de volta à Lavoura: a mesma folha, sem perder um metro', db.total >= mid && Object.keys(db.sheets).length === sheets && db.got.at(-1).p_estado === 'parado', `${mid} para ${db.total} m, ${Object.keys(db.sheets).length} folhas`);
  };
  /** Talhão com linhas: a pintura vai para a rua, e o operador confirma em qual está. */
  const streets = async () => {
    const mx = 111320 * Math.cos((12.65 * Math.PI) / 180), H = 0.004 * 110574, put = (pts) => { let t = '', x = 0, y = 0; const one = (v) => { let k = v < 0 ? -v * 2 - 1 : v * 2; for (; k > 127; k = Math.floor(k / 128)) t += String.fromCharCode((k % 128) + 128); t += String.fromCharCode(k); }; one(pts.length); for (const [a, b] of pts) { const p = Math.round(a * 100), q = Math.round(b * 100); one(p - x); one(q - y); x = p; y = q; } return Buffer.from(t, 'latin1').toString('base64'); };
    const set = { id: 't1', o: [X, Y], em: '2026-01-01T00:00:00Z', dist: 4, pes: 0.7, angulo: 0, l: Array.from({ length: 40 }, (_, i) => ({ n: i + 1, p: put([[10 + i * 4, -H], [10 + i * 4, 0]]) })) };
    const { p, db, start } = await phone({ linhas: [{ kind: 'rows', id: 't1', data: set, deleted: false, created_at: now, updated_at: now }] });
    db.job.largura = 3; await p.reload(); await p.waitForSelector('.go.start'); await start();
    // sobe pela rua 5, com o GPS a meio metro do meio: não há dúvida, então pinta sem perguntar
    for (let i = 0; i < 26; i++) { await p.evaluate(([a, b]) => window.__gps(a, b), [X + (10 + 4 * 4 + 2.5) / mx, Y - (H - 10 - i * 5) / 110574]); await sleep(300); }
    check('rua certa: sem dúvida, não pergunta', !(await p.locator('.rt-ask').count()));
    // desce em cima da linha entre a 5 e a 6: aí sim pergunta
    for (let i = 0; i < 26; i++) { await p.evaluate(([a, b]) => window.__gps(a, b), [X + (10 + 4 * 5 + 0.1) / mx, Y - (H - 135 + i * 5) / 110574]); await sleep(300); }
    await p.locator('.rt-ask').waitFor({ timeout: 8000 });
    const asked = +(/entre a linha (\d+)/.exec((await p.locator('.rt-ask').innerText()).replace(/\s+/g, ' ')) ?? [])[1]; check('rua certa: na dúvida, pergunta com a rua em verde', [5, 6].includes(asked) && /rua verde/.test((await p.locator('.rt-ask').innerText()).replace(/\s+/g, ' ')), await p.locator('.rt-ask').innerText()); if (process.env.FOTOS) await p.screenshot({ path: path.join(process.env.FOTOS, 'rua-certa.png') });
    check('rua certa: conta em ruas', /de 39 ruas/.test(await p.locator('.folha').innerText()), await p.locator('.folha').innerText());
    await p.locator('.rt-ask button', { hasText: '+' }).click(); await p.locator('.rt-ask .yes').click(); for (let i = 0; i < 20 && !db.ruas; i++) await sleep(300);
    check('rua certa: disse que é a seguinte, e o servidor sabe só daquela passada', Object.entries(db.ruas?.[0]?.p_desvios ?? {}).some(([k, v]) => /@\d+$/.test(k) && v === 1), JSON.stringify(db.ruas ?? null)); check('rua certa: não pergunta de novo', !(await p.locator('.rt-ask').count()));
    check('rua certa: o caminho do GPS vai como veio', db.total > 60, String(db.total));
  };
  /** O PDF sai do aplicativo: compartilhar e salvar, com os botões inteiros em qualquer celular. No braçal, só a planta. */
  const papers = async () => {
    const o = { id: '33333333-3333-4333-8333-333333333333', campo: 't1', safra: 's1', numero: '246777', tipo: 'Capina', data: '2026-12-30', data_final: '2026-12-30', inicio: '07:00', fim: '11:00', aberta: false, bracal: true, por_dia: true, funcionario: 'f', funcionario_nome: 'João', maquina_nome: '', implemento_nome: '', observacao: '', equipe: null, local: null, area: null, horas: 4, hor_inicial: null, hor_final: null, por_nome: 'Escritório', prioridade: 2, ordens_produtos: [], ordens_custos: null, missao: null, mudancas: null, transferencias: null };
    const { p } = await phone({ jeito: 'lista', plugins: ['servico', 'ordens'] }, [o]); await p.locator('.op-nav button', { hasText: 'Conta' }).click(); await p.locator('.op-account button', { hasText: 'Meu histórico' }).click(); await p.locator('.blue-folders button').first().click(); await p.locator('.fs-grid tbody tr').first().click(); await p.locator('button', { hasText: 'Imprimir ou PDF' }).last().click(); await p.locator('.print-win').waitFor();
    check('braçal: sai a planta, sem mapa pintado', (await p.locator('.print-planta').count()) === 1 && !(await p.locator('.work-plan').count()) && !/Mapa pintado/.test(await p.locator('.print-win').innerText())); await p.locator('.print-win button', { hasText: 'Ver PDF' }).click(); await p.locator('.solo-pdf canvas').nth(1).waitFor({ timeout: 20000 }); const was = p.viewportSize();
    for (const width of [320, 360, 412]) { await p.setViewportSize({ width, height: 760 }); await sleep(250); const bad = await p.locator('.pdf-acts button').evaluateAll((l) => { const R = l.map((b) => b.getBoundingClientRect()), out = []; l.forEach((b, i) => { const r = R[i]; if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || b.scrollWidth > b.clientWidth + 1 || r.height < 44) out.push(`fora ou cortado: ${b.innerText}`); if (!b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push(`coberto: ${b.innerText}`); R.forEach((q, k) => { if (k > i && r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) out.push(`${b.innerText} em cima de ${l[k].innerText}`); }); }); return [l.map((b) => b.innerText).join(), ...out]; }); check(`PDF ${width}: Compartilhar, Salvar e Fechar inteiros`, bad.length === 1 && bad[0] === 'Compartilhar,Salvar,Fechar', bad.join('; ')); }
    await p.setViewportSize(was); await sleep(200); if (process.env.FOTOS) await p.screenshot({ path: path.join(process.env.FOTOS, 'pdf-app.png') });
    await p.locator('.pdf-acts button', { hasText: 'Compartilhar' }).click(); await sleep(400); await p.locator('.pdf-acts button', { hasText: 'Salvar' }).click(); await p.locator('.done', { hasText: 'Salvo em Downloads' }).waitFor(); const sent = await p.evaluate(() => window.__papeis); check('PDF: compartilhar e salvar mandam o arquivo inteiro, com o nome da OS', sent.length === 2 && sent.map((x) => x.name).join() === 'compartilhar,salvar' && sent.every((x) => x.pdf && x.fim && x.nome === 'os-246777.pdf' && x.n > 20000), JSON.stringify(sent)); check('PDF: diz onde ficou', /os-246777\.pdf/.test(await p.locator('.done').last().innerText()));
    await p.evaluate(() => { window.__semPasta = true; }); await p.locator('.pdf-acts button', { hasText: 'Salvar' }).click(); await p.locator('.warn', { hasText: 'Não consegui' }).waitFor(); check('PDF: se não conseguir, avisa, e os botões continuam', await p.locator('.pdf-acts button', { hasText: 'Salvar' }).isEnabled()); await p.locator('.pdf-acts button', { hasText: 'Fechar' }).click(); check('PDF: fechar volta para a ordem', !(await p.locator('.solo-pdf').count()) && (await p.locator('.print-win').count()) === 1);
  };
  try { await Promise.all([sectors(), dark(), offline(), asleep(), plain(), yesterday(), list(), trouble(), gear()]); await papers(); await streets(); } catch (e) { check('rodar até o fim', false, e.message.split('\n').slice(0, 3).join(' ').slice(0, 300)); }
  await browser.close();
  server.close();
  console.log(bad ? `campo: ${bad} de ${n} falharam` : `campo: ${n} verificações, tudo certo`);
  process.exit(bad ? 1 : 0);
})();
