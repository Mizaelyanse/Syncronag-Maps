// A cópia completa e a volta, no servidor de verdade: enche uma fazenda zz-, copia, estraga, restaura e compara tabela por tabela. Apaga tudo no fim.
// Nunca ao mesmo tempo que testes/servidor.mjs. Uso: node testes/volta.mjs
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const W = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const env = Object.fromEntries(readFileSync(W + '/.env.production', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const U = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_KEY, API = `https://api.supabase.com/v1/projects/${U.match(/\/\/([^.]+)/)[1]}`;
const sql = async (query) => { const r = await fetch(API + '/database/query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }), t = await r.text(); if (!r.ok) throw new Error(t.slice(0, 500)); return JSON.parse(t); };
const post = async (path, t, body) => { const r = await fetch(U + path, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), x = await r.text(); let j; try { j = JSON.parse(x); } catch { j = x; } return { s: r.status, j }; };
const rpc = (n, t, b = {}) => post('/rest/v1/rpc/' + n, t, b);
let bad = 0, n = 0; const check = (name, ok, x) => { n++; if (!ok) { bad++; console.log('FALHOU', name, JSON.stringify(x ?? '').slice(0, 400)); } };
const E = `zz-volta-${Date.now() % 1e6}`, senha = `t-${randomBytes(12).toString('hex')}-A7`, users = [];
const user = async (login, empresa, papel, funcao) => { const id = (await sql(`with u as (insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change) values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '${login}@${empresa}.syncronag.app', extensions.crypt('${senha}', extensions.gen_salt('bf')), now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}', '', '', '', '') returning id) insert into public.perfis (id, empresa, login, nome, papel, funcao, trocar_senha) select id, '${empresa}', '${login}', 'Zz robô ${funcao}', '${papel}', '${funcao}', false from u returning id`))[0].id; users.push(id); return id; };
/** Muitas baterias no mesmo dia fazem o servidor segurar as entradas desta rede: espera a vez, e diz o motivo se não der. Senha errada não se repete. */
const enter = async (empresa, usuario) => { for (let i = 0; ; i++) { const r = await post('/functions/v1/acessos', KEY, { acao: 'entrar', empresa, usuario, senha }); if (r.j?.access_token) return r.j.access_token; if (i === 9 || /incorret/i.test(r.j?.erro ?? '')) { console.log('não entrou', usuario, r.s, JSON.stringify(r.j).slice(0, 160)); return null; } await new Promise((ok) => setTimeout(ok, Math.min(45000, 5000 * (i + 1)))); } };
const T = (await sql(`select string_agg(tabela, ',' order by ordem) t from public.backup_tabelas()`))[0].t.split(',');
const shot = async (emp = E) => Object.fromEntries((await sql(T.map((t) => `select '${t}' t, count(*) n, md5(coalesce(string_agg((to_jsonb(x) - 'updated_at' - 'empresa')::text, '' order by (to_jsonb(x) - 'updated_at' - 'empresa')::text), '')) h from public.${t} x where ${t === 'ordens_produtos' ? `exists (select 1 from public.ordens o where o.id = x.ordem and o.empresa = '${emp}')` : `x.empresa = '${emp}'`}${t.startsWith('maps_') ? ' and not deleted' : ''}`).join(' union all '))).map((r) => [r.t, `${r.n}:${r.h}`]));
const diff = (a, b) => T.filter((t) => a[t] !== b[t]).map((t) => `${t} ${a[t].split(':')[0]}>${b[t].split(':')[0]}`);
const wipe = `delete from public.restauracoes where empresa like 'zz-volta-%'; delete from public.auditoria where empresa like 'zz-volta-%' or por_nome like 'Zz robô %' and empresa = 'syncronag'; delete from public.avisos where empresa like 'zz-volta-%'; delete from public.maps_plugin_items where empresa like 'zz-volta-%'; delete from public.maps_items where empresa like 'zz-volta-%'; delete from public.plugins where empresa like 'zz-volta-%'; `;
try {
  await sql(`insert into public.empresas (codigo, nome) values ('${E}', 'Zz Volta'); insert into public.plugins (empresa, plugin, status) select '${E}', x, 'ativo' from unnest(array['trajeto','locais','solo','ordens','estoque','servico','toneis','pecuaria']) x; select 1`);
  const adm = await user('adm', E, 'ADM', 'ADM'), ed = await user('editor', E, 'EDITOR', 'EDITOR'), op = await user('tecnico', E, 'TECNICO', 'OPERADOR'), dev = await user('zzdev', 'syncronag', 'SUPORTE', 'DEV'), sup = await user('zzsup', 'syncronag', 'SUPORTE', 'SUPORTE');
  const [tA, tE, tO, tD, tS] = await Promise.all([enter(E, 'adm'), enter(E, 'editor'), enter(E, 'tecnico'), enter('syncronag', 'zzdev'), enter('syncronag', 'zzsup')]);
  check('todos entram', tA && tE && tO && tD && tS);
  // enche todas as tabelas, sem passar pelas travas do dia a dia
  const seed = `do $$ declare e text := '${E}'; op uuid := '${op}'; f uuid := gen_random_uuid(); m uuid := gen_random_uuid(); i uuid := gen_random_uuid(); d uuid := gen_random_uuid(); o uuid; l uuid := gen_random_uuid(); s uuid; lo uuid := gen_random_uuid(); a uuid; a0 uuid; ev uuid; ar uuid := gen_random_uuid(); tn uuid := gen_random_uuid(); mv uuid := gen_random_uuid(); r uuid := gen_random_uuid(); an uuid := gen_random_uuid(); t record; k int; begin
    for t in select tabela from public.backup_tabelas() loop execute format('alter table public.%I disable trigger user', t.tabela); end loop;
    insert into maps_items (empresa, kind, id, data) values (e,'farms','f1','{"id":"f1","name":"Sítio"}'),(e,'seasons','s1','{"id":"s1","name":"26/27"}'),(e,'crops','c1','{"id":"c1","name":"Café","color":"#814937","unit":"sc/ha"}');
    insert into maps_items (empresa, kind, id, data) select e, 'fields', 't'||g, jsonb_build_object('id','t'||g,'farmId','f1','number',g::text,'name','Çã "aspas" '||g,'soil','','geometry',jsonb_build_object('type','Polygon','coordinates',jsonb_build_array(jsonb_build_array(jsonb_build_array(-55.1,-12.1),jsonb_build_array(-55.09,-12.1),jsonb_build_array(-55.09,-12.11),jsonb_build_array(-55.1,-12.1))))) from generate_series(1,2300) g;
    insert into maps_plugin_items (empresa, kind, id, data) values (e,'places','p1','{"id":"p1","farmId":"f1","type":"sede","name":"Sede"}');
    insert into empresas_logo (empresa, imagem) values (e, 'data:image/png;base64,iVBORw0KGgo='); insert into horarios (empresa, fazenda, dias, inicio, saida) values (e, 'f1', '{1,2,3}', '07:00', '17:00');
    insert into ordens_funcionarios (id, empresa, nome, usuario) values (f, e, 'João', op); insert into ordens_salarios (funcionario, empresa, mensal, horas) values (f, e, 2000, 220);
    insert into ordens_equipamentos (id, empresa, classe, tipo, nome) values (m, e, 'maquina', 'Trator', 'MF 4275');
    insert into estoque_itens (id, empresa, nome, categoria, unidade, saldo, custo) values (i, e, 'Calcário', 'outro', 'kg', 900, 0.5), (d, e, 'Diesel', 'combustivel', 'L', 450, 6);
    for k in 1..3 loop o := gen_random_uuid(); s := gen_random_uuid();
      insert into ordens (id, empresa, numero, campo, safra, tipo, data, inicio, fim, area, funcionario, funcionario_nome, maquina, maquina_nome, tanque, por, por_nome, aberta) values (o, e, 9000+k, 't'||k, 's1', 'Calagem', ('2026-10-0'||k)::date, '07:00', '11:00', 8, f, 'João', m, 'MF 4275', d, op, 'João', false);
      insert into ordens_custos (ordem, empresa, horas, mao_obra, diesel, produtos) values (o, e, 4, 40, 300, 50); insert into ordens_dias (ordem, funcionario, dia, empresa) values (o, f, ('2026-10-0'||k)::date, e);
      insert into ordens_produtos (ordem, item, nome, unidade, quantidade) values (o, i, 'Calcário', 'kg', 100); insert into estoque_movimentos (empresa, item, tipo, quantidade, valor, data, ordem, por_nome) values (e, i, 'saida', 100, 50, ('2026-10-0'||k)::date, o, 'João');
      insert into mudas (ordem, empresa, campo, quantidade, dia, por_nome) values (o, e, 't'||k, 12, ('2026-10-0'||k)::date, 'João');
      insert into servicos (id, empresa, campo, safra, tipo, largura, dia, status, feito, operador, ordem, nome) values (s, e, 't'||k, 's1', 'preparo', 12, ('2026-10-0'||k)::date, 'feito', 100, op, o, 'Calagem');
      insert into servicos_pintura (servico, por, empresa, pintura, pessoa, nome) values (s, op, e, 'L|'||repeat('AbC', 3000)||'|', op, 'João'); insert into servicos_ruas (servico, empresa, por_nome) values (s, e, 'João');
      insert into servicos_tempos (servico, folha, empresa, pessoa, trechos) values (s, gen_random_uuid(), e, op, '[]'); insert into pinturas_originais (servico, por, empresa, pintura) values (s, op, e, 'L|x|');
      insert into falhas (id, empresa, campo, linha, lng, lat, servico, contada_nome, contada_em) values (gen_random_uuid(), e, 't'||k, k, -55.1, -12.1, s, 'João', now()); insert into falhas_linhas (servico, linha, empresa, nome) values (s, k, e, 'João');
      insert into servicos_horas (servico, pessoa, dia, empresa, pessoa_nome, comecou_em) values (s, op, ('2026-10-0'||k)::date, e, 'João', now());
    end loop;
    insert into solo_laudos (id, empresa, laboratorio, numero, data, arquivo, por_nome, safra) values (l, e, 'Lab', '1', '2026-09-01', 'laudo.pdf', 'Ed', 's1'); insert into solo_arquivos (laudo, pdf) values (l, decode(repeat('255044460a00ff', 9000), 'hex'));
    insert into solo_amostras (laudo, empresa, campo, data, laboratorio, descricao, de, ate, cultura, valores, abaixo, safra) values (l, e, 't1', '2026-09-01', 'Lab', '', 0, 20, 'Café', '{"ph":5.4}', '[]', 's1');
    insert into solo_tratos (id, empresa, campo, tipo, data, produto, unidade, por_nome, numero) values (gen_random_uuid(), e, 't1', 'calagem', '2026-09-05', 'Calcário', 't/ha', 'Ed', 1);
    insert into colheitas (id, empresa, campo, safra, cultura, quantidade, unidade, area, data, por_nome) values (gen_random_uuid(), e, 't1', 's1', 'Café', 30, 'sc', 8, '2026-11-01', 'Ed');
    insert into lotes (id, empresa, curral, nome, especie, cabecas) values (lo, e, 'f1', 'Vacas', 'bovino', 3); a0 := gen_random_uuid(); a := gen_random_uuid(); ev := gen_random_uuid();
    insert into animais (id, empresa, curral, lote, numero, especie, sexo, mae) values (a, e, 'f1', lo, '2', 'bovino', 'F', a0), (a0, e, 'f1', lo, '1', 'bovino', 'F', null);
    insert into animais_passagens (id, empresa, animal, curral, lote, desde) values (gen_random_uuid(), e, a, 'f1', lo, now()); insert into animais_eventos (id, empresa, curral, animal, tipo, data, texto, por_nome) values (ev, e, 'f1', a, 'nota', '2026-10-01', 'ok', 'Ed');
    insert into pecuaria_custos (evento, empresa, valor) values (ev, e, 10); insert into pecuaria_giros (id, empresa, curral, para, de_nome, para_nome, quantidade, por_nome) values (gen_random_uuid(), e, 'f1', 'p1', 'A', 'B', 3, 'Ed'); insert into pecuaria_fotos (dono, empresa, imagem) values (a, e, 'data:image/jpeg;base64,/9j/4AAQ');
    insert into armazens (id, empresa, nome) values (ar, e, 'Cooperativa'); insert into armazens_fichas (armazem, empresa, documento) values (ar, e, '00000000000191');
    insert into toneis (id, empresa, nome, tipo, origem, capacidade, quantidade) values (tn, e, 'Diesel fora', 'combustivel', 'manual', 1000, 70); insert into tonel_movimentos (id, tonel, empresa, tipo, quantidade, data, por_nome, armazem) values (mv, tn, e, 'saida', 30, '2026-11-02', 'Ed', ar);
    insert into tonel_custos (movimento, empresa, preco, valor) values (mv, e, 2, 60); insert into tonel_precos (tonel, empresa, custo) values (tn, e, 2); insert into tonel_vendas (movimento, empresa, preco, valor) values (mv, e, 3, 90);
    insert into ordenhas (id, empresa, curral, animal, lote, data, turno, litros, destino, por_nome) values (gen_random_uuid(), e, 'f1', a, lo, '2026-11-01', 'manha', 9, 'tanque', 'Ed');
    insert into rotinas (id, empresa, nome, dias) values (r, e, 'Ovos', '{1}'); insert into rotinas_feitas (rotina, dia, empresa, feita, por, por_nome) values (r, '2026-11-02', e, true, op, 'João');
    insert into ocorrencias (id, empresa, motivo, gravidade, pessoa, pessoa_nome, inicio_em, maquina) values (gen_random_uuid(), e, 'pneu', 'seria', op, 'João', now(), m);
    insert into contas (id, empresa, campo, data, descricao, quem, nota, valor, por_nome) values (gen_random_uuid(), e, 't1', '2026-11-01', 'Energia', 'CPFL', '1', 100, 'Ed');
    insert into anotacoes (id, empresa, campo, texto, por_nome, guardada_em, guardada_por) values (an, e, 't1', 'Ferrugem', 'Visita', now(), 'Ed');
    insert into anotacoes_arquivos (id, anotacao, empresa, tipo, ordem, nome, paginas, dados) values (gen_random_uuid(), an, e, 'foto', 0, 'a', null, 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='), (gen_random_uuid(), an, e, 'pdf', 9, 'rec.pdf', 1, 'data:application/pdf;base64,JVBERi0xLjQK');
    for t in select tabela from public.backup_tabelas() loop execute format('alter table public.%I enable trigger user', t.tabela); end loop;
  end $$; select 1`;
  let s = seed; for (let i = 0; i < 40; i++) { try { await sql(s); break; } catch (e) { if (process.env.SEED) { console.log(e.message); } throw e; } }
  const start = await shot(), empty = T.filter((t) => start[t].startsWith('0:')); check('todas as tabelas têm dados', !empty.length, empty);
  // copiar
  const copy = async (t, emp = null) => { const o = (await rpc('backup_abrir', t, { p_empresa: emp })).j, parts = {}; await Promise.all(o.tabelas.map(async (tab) => { for (let p = 0; ; p++) { const r = await rpc('backup_parte', t, { p_backup: o.id, p_tabela: tab, p_pagina: p }); if (r.s !== 200) throw new Error(tab + JSON.stringify(r.j)); if (r.j === null) break; parts[`${tab}-${p}`] = r.j; } })); const c = (await rpc('backup_fechar', t, { p_backup: o.id })).j, files = {}; for (const f of c?.arquivos ?? []) files[f.id] = (await rpc('backup_arquivo', t, { p_backup: c.id, p_id: f.id })).j; return { cover: c, parts, files }; };
  check('operador não leva', (await rpc('backup_abrir', tO)).s >= 400); check('chefia não leva de outra', (await rpc('backup_abrir', tA, { p_empresa: 'syncronag' })).s >= 400); check('ajudante do suporte não leva', (await rpc('backup_abrir', tS, { p_empresa: E })).s >= 400);
  const mine = (await rpc('backup_abrir', tE)).j; check('uma pessoa não lê a cópia aberta por outra', (await rpc('backup_parte', tA, { p_backup: mine.id, p_tabela: 'ordens' })).s >= 400); check('tabela de fora não sai', (await rpc('backup_parte', tE, { p_backup: mine.id, p_tabela: 'perfis' })).s >= 400);
  // lançamento no meio
  await rpc('backup_parte', tE, { p_backup: mine.id, p_tabela: 'contas' }); check('mudou no meio: não fecha', (await rpc('backup_fechar', tE, { p_backup: mine.id })).j === null);
  const t0 = Date.now(), B = await copy(tE); console.log('cópia', Object.keys(B.parts).length, 'partes', B.cover.linhas, 'linhas', Object.keys(B.files).length, 'arquivos', Date.now() - t0, 'ms');
  check('2.300 talhões em páginas', !!B.parts['maps_items-2']); check('3 arquivos', Object.values(B.files).filter(Boolean).length === 3, B.cover.arquivos);
  check('Desenvolvedor leva a de qualquer cliente', (await copy(tD, E)).cover.linhas === B.cover.linhas);
  const open = (t, emp = E) => rpc('restaurar_abrir', t, { p_backup: B.cover.id, p_empresa: emp }), send = async (id, x = B.parts) => { const all = await Promise.all(Object.entries(x).map(([k, v]) => rpc('restaurar_parte', tD, { p_restauracao: id, p_nome: k, p_dados: v }))); return all.find((r) => r.s >= 300) ?? null; };
  const apply = (id, dry) => rpc('restaurar_aplicar', tD, { p_restauracao: id, p_ensaio: dry }), sum = (r) => Object.values(r.j.tabelas ?? {}).reduce((a, x) => a + x.voltou, 0);
  check('só o Desenvolvedor restaura', (await open(tA)).s >= 400 && (await open(tS)).s >= 400);
  const real = (await sql(`select codigo from public.empresas where codigo not like 'zz-%' and codigo <> 'syncronag' and not excluida limit 1`))[0].codigo, outra = await open(tD, real); check('cópia de uma fazenda que existe não entra em outra', outra.s >= 400 && /BACKUP_OUTRA/.test(outra.j.message), outra);
  const r1 = (await open(tD)).j; check('incompleto não aplica', /INCOMPLETO/.test((await apply(r1.id, true)).j.message));
  const m = await rpc('restaurar_parte', tD, { p_restauracao: r1.id, p_nome: 'estoque_itens-0', p_dados: B.parts['estoque_itens-0'].replace('900', '999') }); check('arquivo mexido não entra', /MEXIDO/.test(m.j.message), m);
  check('partes entram', (await send(r1.id)) === null); const d1 = await apply(r1.id, true); check('nada falta: ensaio diz zero', d1.s === 200 && sum(d1) === 0, d1);
  check('ensaio não muda nada', !diff(start, await shot()).length);
  // estraga: apaga pela regra normal, muda um dado que deve ficar
  await sql(`update public.maps_items set deleted = true, data = '{}' where empresa = '${E}' and id in ('t7','t9'); delete from public.servicos where empresa = '${E}' and campo = 't2'; delete from public.contas where empresa = '${E}'; delete from public.solo_laudos where empresa = '${E}'; delete from public.lotes where empresa = '${E}' and false; delete from public.animais where empresa = '${E}' and numero = '2'; delete from public.anotacoes where empresa = '${E}'; delete from public.ordenhas where empresa = '${E}'; update public.estoque_itens set saldo = 777 where empresa = '${E}' and nome = 'Diesel'; select 1`);
  const broken = await shot(); console.log('estragado:', diff(start, broken).join(', '));
  const tw = Date.now(), d2 = await apply(r1.id, true); console.log('ensaio', Date.now() - tw, 'ms'); check('ensaio conta o que falta', d2.s === 200 && sum(d2) > 8, d2); check('ensaio 2 não muda', !diff(broken, await shot()).length);
  const a1 = await apply(r1.id, false); check('aplica', a1.s === 200, a1);
  for (const f of B.cover.arquivos) { const r = await rpc('restaurar_arquivo', tD, { p_restauracao: r1.id, p_id: f.id, p_dados: B.files[f.id] }); check(`arquivo ${f.tipo} volta`, r.j === true, r); }
  const x = await rpc('restaurar_arquivo', tD, { p_restauracao: r1.id, p_id: B.cover.arquivos[0].id, p_dados: B.files[B.cover.arquivos[0].id].slice(0, -4) + 'AAAA' }); check('PDF mexido não entra', x.s >= 400, x);
  const after = await shot(); check('voltou tudo, e só o saldo novo ficou como estava', diff(start, after).join() === 'estoque_itens 2>2,falhas 3>3', diff(start, after)); check('saldo de hoje não foi trocado', (await sql(`select saldo from public.estoque_itens where empresa = '${E}' and nome = 'Diesel'`))[0].saldo == 777);
  check('serviço que voltou não consta como apagado', (await sql(`select count(*)::int n from public.servicos_apagados where empresa = '${E}'`))[0].n === 0);
  check('travas ligadas de novo', (await sql(`select count(*)::int n from pg_trigger where not tgisinternal and tgenabled <> 'O'`))[0].n === 0);
  check('segunda vez não duplica', (await apply(r1.id, false)).s >= 400);
  check('chefia avisada', (await sql(`select count(*)::int n from public.avisos where empresa = '${E}' and titulo = 'Cópia da fazenda restaurada'`))[0].n === 1);
  // a fazenda saiu do sistema e volta com outro código
  const N = E + '-b'; await sql(`${wipe} delete from auth.users where id in ('${adm}','${ed}','${op}'); delete from public.empresas where codigo = '${E}'; insert into public.empresas (codigo, nome) values ('${N}', 'Zz Volta B'); select 1`);
  const r3 = (await open(tD, N)).j; check('partes entram na nova', (await send(r3.id)) === null); const a3 = await apply(r3.id, false); check('aplica na nova', a3.s === 200, a3);
  let got = 0; for (const f of B.cover.arquivos) if ((await rpc('restaurar_arquivo', tD, { p_restauracao: r3.id, p_id: f.id, p_dados: B.files[f.id] })).j === true) got++; check('arquivos na nova', got === 3, got);
  const end = await shot(N); const less = T.filter((t) => start[t].split(':')[0] !== end[t].split(':')[0]); check('fazenda nova com a mesma contagem, menos as horas, que são da pessoa', less.join() === 'servicos_horas', less.map((t) => `${t} ${start[t].split(':')[0]}>${end[t].split(':')[0]}`));
} catch (e) { bad++; console.log('ERRO', e.message); } finally {
  for (let i = 0; i < 4; i++) try { await sql(`${wipe} delete from auth.users where id in (select id from public.perfis where empresa like 'zz-volta-%' or login in ('zzdev','zzsup')); delete from public.empresas where codigo like 'zz-volta-%'; delete from public.backups where empresa like 'zz-volta-%'; select 1`); break; } catch (e) { console.log('limpeza', e.message.slice(0, 200)); await new Promise((ok) => setTimeout(ok, 1500)); }
}
console.log(bad ? `volta: ${bad} de ${n} falharam` : `volta: ${n} verificações, tudo certo`); process.exit(bad ? 1 : 0);
