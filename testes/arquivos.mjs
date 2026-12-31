// A área de arquivos, no servidor de verdade: quem põe, quem abre, a versão antiga, a cópia, a volta e a faxina. Só com fazendas zz-, e apaga tudo no fim.
// Nunca ao mesmo tempo que testes/servidor.mjs. Uso: node testes/arquivos.mjs
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const W = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const env = Object.fromEntries(readFileSync(W + '/.env.production', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const U = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_KEY, API = `https://api.supabase.com/v1/projects/${U.match(/\/\/([^.]+)/)[1]}`;
const sql = async (query) => { const r = await fetch(API + '/database/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }), t = await r.text(); if (!r.ok) throw new Error(t.slice(0, 500)); return JSON.parse(t); };
const post = async (path, t, body) => { const r = await fetch(U + path, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; } return { s: r.status, j }; };
const rpc = (n, t, b = {}) => post('/rest/v1/rpc/' + n, t, b);
let bad = 0, n = 0; const check = (name, ok, x) => { n++; if (!ok) { bad++; console.log('FALHOU', name, JSON.stringify(x ?? '').slice(0, 400)); } };
const tag = Date.now() % 1e6, A = `zz-arq-${tag}`, B = `zz-arq-${tag}-b`, senha = `t-${randomBytes(12).toString('hex')}-A7`, users = [];
const user = async (login, empresa, papel, funcao) => { const id = (await sql(`with u as (insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change) values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${login}@${empresa}.syncronag.app', extensions.crypt('${senha}', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', '', '', '', '') returning id) insert into public.perfis (id, empresa, login, nome, papel, funcao, trocar_senha) select id, '${empresa}', '${login}', 'Teste ${funcao}', '${papel}', '${funcao}', false from u returning id`))[0].id; users.push(id); return id; };
const enter = async (empresa, usuario) => (await post('/functions/v1/acessos', KEY, { acao: 'entrar', empresa, usuario, senha })).j.access_token;
const put = async (t, path, bytes, type = 'application/pdf') => { const r = await fetch(`${U}/storage/v1/object/arquivos/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': type, 'x-upsert': 'false' }, body: bytes }); return { s: r.status, t: await r.text() }; };
const get = async (t, path) => { const r = await fetch(`${U}/storage/v1/object/authenticated/arquivos/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${t}` } }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; };
const read = async (t, path) => { const r = await fetch(`${U}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: `Bearer ${t}` } }); return r.json(); };
const id = () => crypto.randomUUID(), sweep = () => fetch(`${U}/functions/v1/arquivos`, { method: 'POST' }).then((r) => r.json()), names = async () => (await sql(`select name from storage.objects where bucket_id = 'arquivos' and name like '%/zz-arq-%'`)).map((x) => x.name);
const wipe = `delete from public.restauracoes where empresa like 'zz-arq-%'; delete from public.auditoria where empresa like 'zz-arq-%' or por_nome like 'Teste %' and empresa = 'syncronag'; delete from public.avisos where empresa like 'zz-arq-%'; delete from public.maps_items where empresa like 'zz-arq-%'; delete from public.plugins where empresa like 'zz-arq-%'; delete from auth.users where id in (select id from public.perfis where empresa like 'zz-arq-%' or login in ('zzdev', 'zzsup')); delete from public.empresas where codigo like 'zz-arq-%'; delete from public.backups where empresa like 'zz-arq-%'; select 1`;
try {
  await sql(`insert into public.empresas (codigo, nome) values ('${A}', 'Zz Arq'), ('${B}', 'Zz Arq B'); insert into public.plugins (empresa, plugin, status) select e, x, 'ativo' from unnest(array['solo', 'ordens', 'estoque', 'servico']) x, unnest(array['${A}', '${B}']) e; insert into public.maps_items (empresa, kind, id, data) select e, 'fields', 't1', '{"id":"t1","farmId":"f1","number":"1","name":""}' from unnest(array['${A}', '${B}']) e; select 1`);
  await user('editor', A, 'EDITOR', 'EDITOR'); await user('tecnico', A, 'TECNICO', 'OPERADOR'); const vis = await user('visita', A, 'TECNICO', 'OPERADOR'); await user('editor', B, 'EDITOR', 'EDITOR'); await user('zzdev', 'syncronag', 'SUPORTE', 'DEV'); await user('zzsup', 'syncronag', 'SUPORTE', 'SUPORTE');
  await sql(`alter table public.perfis disable trigger user; update public.perfis set funcao = 'VISITANTE', vence_em = now() + interval '1 day' where id = '${vis}'; alter table public.perfis enable trigger user; select 1`);
  const [ed, op, vi, edB, dev, sup] = await Promise.all([[A, 'editor'], [A, 'tecnico'], [A, 'visita'], [B, 'editor'], ['syncronag', 'zzdev'], ['syncronag', 'zzsup']].map(([e, l]) => enter(e, l)));
  check('todos entram', ed && op && vi && edB && dev && sup, [ed, op, vi, edB, dev, sup].map(Boolean));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), randomBytes(700000)]), jpg = Buffer.concat([Buffer.from([255, 216, 255, 224]), randomBytes(90000)]);
  // laudo
  const K = id(), path = `laudo/${A}/${K}.pdf`, soil = (t, caminho, p_pdf = null) => rpc('solo_salvar', t, { p_laudo: { laboratorio: 'Lab', numero: '1', data: '2026-09-01', arquivo: 'laudo.pdf', ...(caminho && { caminho }) }, p_amostras: [{ campo: 't1', de: 0, ate: 20, valores: { ph: 5.4, v: 60 } }], p_pdf });
  check('operador, visitante, outra empresa e suporte não põem laudo', (await Promise.all([op, vi, edB, dev, sup].map((t) => put(t, path, pdf)))).every((r) => r.s >= 400));
  check('sem entrar, nada entra nem sai', (await put(KEY, path, pdf)).s >= 400 && (await get(KEY, path)) === null);
  check('nome torto e tipo estranho não entram', (await Promise.all([put(ed, `laudo/${A}/x.pdf`, pdf), put(ed, `outro/${A}/${id()}.pdf`, pdf), put(ed, `laudo/${A}/${id()}.pdf`, Buffer.from('<script>'), 'text/html')])).every((r) => r.s >= 400));
  check('sem o arquivo na área, o laudo não é aceito', /ARQUIVO_FALTA/.test((await soil(ed, path)).j.message));
  const up = await put(ed, path, pdf); check('Escritório guarda o PDF', up.s === 200, up); check('não troca um arquivo que já está lá', (await put(ed, path, jpg)).s >= 400);
  check('ainda sem laudo, ninguém abre', (await get(ed, path)) === null); check('outra empresa não usa o arquivo dos outros', (await soil(edB, path)).s >= 400);
  const L = (await soil(ed, path)).j; check('laudo salvo com o caminho', /^[0-9a-f-]{36}$/.test(L), L);
  check('o PDF volta igual', (await get(ed, path))?.equals(pdf)); check('operador, visitante, outra empresa e suporte não abrem', (await Promise.all([op, vi, edB, dev, sup].map((t) => get(t, path)))).every((x) => x === null));
  const old = (await read(ed, `solo_arquivos?laudo=eq.${L}&select=pdf`))[0].pdf; check('versão antiga recebe o aviso, em PDF', Buffer.from(old.slice(2), 'hex').toString('latin1').includes('Atualize o aplicativo'));
  const L2 = (await soil(ed, null, pdf.toString('base64'))).j; check('versão antiga continua mandando pelo banco', (await read(ed, `solo_arquivos?laudo=eq.${L2}&select=caminho`))[0].caminho === null);
  // anotação do visitante
  const N = id(), F = id(), np = `nota/${A}/${F}.jpg`; await rpc('anotacao_salvar', vi, { p_id: N, p_campo: 't1', p_texto: 'Ferrugem' });
  check('Escritório não põe foto de anotação', (await put(ed, np, jpg, 'image/jpeg')).s >= 400); check('visitante põe', (await put(vi, np, jpg, 'image/jpeg')).s === 200);
  const note = (t, dados, i = F) => rpc('anotacao_arquivo', t, { p_id: i, p_anotacao: N, p_tipo: 'foto', p_ordem: 0, p_nome: 'a', p_paginas: null, p_dados: dados });
  check('foto não entra com o caminho de outra', (await note(vi, `guardado:${np}`, id())).s >= 400); check('foto entra', (await note(vi, `guardado:${np}`)).s < 300); check('e mandar de novo não repete', (await note(vi, `guardado:${np}`)).s < 300 && (await read(ed, `anotacoes_arquivos?select=id`)).length === 1);
  check('visitante e Escritório abrem a foto', (await get(vi, np))?.equals(jpg) && (await get(ed, np))?.equals(jpg)); check('operador e outra empresa não', (await get(op, np)) === null && (await get(edB, np)) === null);
  check('versão antiga vê a foto de aviso', (await read(ed, `anotacoes_arquivos?id=eq.${F}&select=dados`))[0].dados.startsWith('data:image/jpeg;base64,/9j/'));
  await rpc('anotacao_guardar', ed, { p_id: N });
  // anexo do cliente
  const C = id(), cp = `cliente/${A}/${C}.pdf`; check('cliente não põe anexo do suporte', (await put(ed, cp, pdf)).s >= 400); check('suporte põe', (await put(dev, cp, pdf)).s === 200);
  check('contrato entra', (await rpc('cliente_arquivo', dev, { p_id: C, p_empresa: A, p_tipo: 'contrato', p_dono: null, p_nome: 'contrato.pdf', p_dados: `guardado:${cp}` })).s < 300); check('Desenvolvedor abre, ajudante e cliente não', (await get(dev, cp))?.equals(pdf) && (await get(sup, cp)) === null && (await get(ed, cp)) === null);
  const esp = (await rpc('cliente_espaco', sup, { p_empresa: A })).j; check('espaço usado', esp > 2 * pdf.length && esp < 4 * pdf.length, esp); check('cliente não vê espaço dos outros', (await rpc('cliente_espaco', ed, { p_empresa: B })).s >= 400);
  // a cópia leva, e a volta devolve
  const copy = async (t, emp) => { const o = (await rpc('backup_abrir', t, { p_empresa: emp })).j, parts = {}; await Promise.all(o.tabelas.map(async (x) => { const r = (await rpc('backup_parte', t, { p_backup: o.id, p_tabela: x, p_pagina: 0 })).j; if (r) parts[`${x}-0`] = r; })); return { cover: (await rpc('backup_fechar', t, { p_backup: o.id })).j, parts }; };
  const K1 = await copy(ed, null), lm = K1.cover.arquivos.find((x) => x.id === L), fm = K1.cover.arquivos.find((x) => x.id === F); check('cópia: diz onde está cada arquivo', lm?.caminho === path && fm?.caminho === np && /^[0-9a-f]{32}$/.test(lm.md5) && lm.bytes === pdf.length && !K1.cover.arquivos.find((x) => x.id === L2).caminho, K1.cover.arquivos);
  check('cópia: a versão anterior não leva o aviso no lugar do PDF', (await rpc('backup_arquivo', ed, { p_backup: K1.cover.id, p_id: L })).j === null && (await rpc('backup_arquivo', ed, { p_backup: K1.cover.id, p_id: L2 })).j?.length > 1000);
  check('Desenvolvedor não abre laudo do cliente sem a cópia', (await get(dev, path)) === null); await copy(dev, A); check('com a cópia dele, registrada, abre', (await get(dev, path))?.equals(pdf));
  await sql(`delete from public.solo_laudos where id = '${L}'; delete from public.anotacoes where id = '${N}'; update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'arquivos' and name like '%/${A}/%'; select 1`);
  const s1 = await sweep(), left = await names(); check('faxina: sai o que ninguém aponta, fica o resto', s1.apagados >= 2 && !left.includes(path) && !left.includes(np) && left.includes(cp), [s1, left]);
  const R1 = (await rpc('restaurar_abrir', dev, { p_backup: K1.cover.id, p_empresa: A })).j; await Promise.all(Object.entries(K1.parts).map(([k, v]) => rpc('restaurar_parte', dev, { p_restauracao: R1.id, p_nome: k, p_dados: v })));
  check('volta: antes de aplicar, o Desenvolvedor não põe arquivo', (await put(dev, `laudo/${A}/${L}.pdf`, pdf)).s >= 400); const ap = await rpc('restaurar_aplicar', dev, { p_restauracao: R1.id, p_ensaio: false }); check('volta: dados', ap.s === 200, ap);
  const give = (i, d) => rpc('restaurar_arquivo', dev, { p_restauracao: R1.id, p_id: i, p_dados: d }); check('volta: sabe o que falta', (await give(L, '')).j === true && (await give(F, '')).j === true && (await give(L2, '')).j === false);
  await put(dev, `laudo/${A}/${L}.pdf`, Buffer.concat([pdf.subarray(0, -1), Buffer.from([pdf.at(-1) ^ 1])])); check('volta: PDF mexido não entra', /MEXIDO/.test((await give(L, `guardado:laudo/${A}/${L}.pdf`)).j.message));
  await sql(`update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'arquivos' and name = 'laudo/${A}/${L}.pdf'; select 1`); await sweep(); await put(dev, `laudo/${A}/${L}.pdf`, pdf); await put(dev, `nota/${A}/${F}.jpg`, jpg, 'image/jpeg');
  check('volta: PDF e foto certos entram', (await give(L, `guardado:laudo/${A}/${L}.pdf`)).j === true && (await give(F, `guardado:nota/${A}/${F}.jpg`)).j === true); check('volta: o Escritório abre os dois, iguais', (await get(ed, `laudo/${A}/${L}.pdf`))?.equals(pdf) && (await get(ed, `nota/${A}/${F}.jpg`))?.equals(jpg));
} catch (e) { bad++; console.log('ERRO', e.message); } finally {
  for (let i = 0; i < 4; i++) try { await sql(wipe); await sql(`update storage.objects set created_at = now() - interval '2 days' where bucket_id = 'arquivos' and name like '%/zz-arq-%'; select 1`); await sweep(); break; } catch (e) { console.log('limpeza', e.message.slice(0, 200)); await new Promise((ok) => setTimeout(ok, 1500)); }
}
check('a fazenda que saiu leva os arquivos', !(await names()).length, await names());
console.log(bad ? `arquivos: ${bad} de ${n} falharam` : `arquivos: ${n} verificações, tudo certo`); process.exit(bad ? 1 : 0);
