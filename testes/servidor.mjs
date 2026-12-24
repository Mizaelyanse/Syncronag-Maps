// Confere, no servidor de verdade, quem pode o quê. Cria uma conta de suporte e duas empresas "zz-" e apaga tudo no fim.
// Precisa de acesso à API de administração do Supabase. Uso: node testes/servidor.mjs
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const env = Object.fromEntries(readFileSync(new URL('../.env.production', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const URL_ = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_KEY, REF = URL_.match(/\/\/([^.]+)/)[1];
const API = `https://api.supabase.com/v1/projects/${REF}`;
const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
export const sql = async (query) => { const r = await fetch(`${API}/database/query`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }); const j = await json(r); if (!r.ok) throw new Error(JSON.stringify(j)); return j; };
export const req = async (path, { t = KEY, method = 'GET', body, headers = {} } = {}) => { const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...headers }, body: body && JSON.stringify(body) }); return { s: r.status, j: await json(r) }; };
const fn = (t, body) => req('/functions/v1/acessos', { t, method: 'POST', body });
let bad = 0, n = 0;
const check = (name, ok, extra) => { n++; if (!ok) { bad++; console.log('FALHOU', name, JSON.stringify(extra ?? '').slice(0, 260)); } };

const clean = () => sql(`${['pedidos', 'auditoria_selos', 'auditoria', 'avisos', 'maps_items', 'maps_plugin_items', 'plugins'].map((t) => `delete from public.${t} where empresa like 'zz-%';`).join('')}
  delete from public.auditoria where por_nome = 'Teste automático'; delete from auth.users where id in (select id from public.perfis where empresa like 'zz-%' or login = 'zzauto');
  delete from public.empresas where codigo like 'zz-%'; select 1`);

/** Entra como o aplicativo entra. */
async function signIn(empresa, login, senha) {
  const r = await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: `${login}@${empresa}.syncronag.app`, password: senha } });
  return r.j.access_token ?? null;
}

async function main() {
  const before = await sql(`select (select count(*) from public.empresas where codigo not like 'zz-%') e, (select count(*) from public.perfis where empresa not like 'zz-%' and login <> 'zzauto') p, (select md5(coalesce(string_agg(empresa||kind||id||data::text||deleted, '' order by empresa, kind, id), '')) from public.maps_items where empresa not like 'zz-%') m`);
  const service = (await json(await fetch(`${API}/api-keys?reveal=true`))).find((k) => k.name === 'service_role').api_key;
  const senha = `t-${randomBytes(12).toString('hex')}-A7`, S = 'Senha-forte-9';
  const made = await json(await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'zzauto@syncronag.syncronag.app', password: senha, email_confirm: true }) }));
  await sql(`insert into public.perfis (id, empresa, login, nome, papel, funcao, trocar_senha) values ('${made.id}', 'syncronag', 'zzauto', 'Teste automático', 'SUPORTE', 'SUPORTE', false); select 1`);
  const sup = await signIn('syncronag', 'zzauto', senha);
  check('suporte entra', !!sup);

  const tag = Date.now() % 1e6, create = async (x) => (await fn(sup, { acao: 'criar_empresa', nome: `Zz Auto ${x} ${tag}`, pessoas: ['ADM', 'TI', 'TECNICO', 'VISITANTE'].map((funcao) => ({ funcao, nome: funcao, login: funcao.toLowerCase(), senha: S })) })).j.empresa;
  const [A, B] = await Promise.all([create('A'), create('B')]);
  check('criar empresas', !!A && !!B, [A, B]);
  const [adm, ti, tec, vis, admB] = await Promise.all([[A, 'adm'], [A, 'ti'], [A, 'tecnico'], [A, 'visitante'], [B, 'adm']].map(([e, l]) => signIn(e, l, S)));
  check('todos entram', adm && ti && tec && vis && admB);
  const people = (await req(`/rest/v1/perfis?empresa=eq.${A}&select=id,login`, { t: sup })).j, id = (l) => people.find((p) => p.login === l).id;

  // mapas
  const item = (empresa, i, data = { id: i, name: 'x' }) => ({ empresa, kind: 'farms', id: i, data });
  check('ADM grava', (await req('/rest/v1/maps_items', { t: adm, method: 'POST', body: item(A, 'f1') })).s === 201);
  check('TI grava', (await req('/rest/v1/maps_items', { t: ti, method: 'POST', body: item(A, 'f2') })).s === 201);
  check('B grava', (await req('/rest/v1/maps_items', { t: admB, method: 'POST', body: item(B, 'fb') })).s === 201);
  await Promise.all(Object.entries({ tec, vis }).map(async ([who, t]) => {
    check(`${who} vê os mapas`, (await req('/rest/v1/maps_items?select=id', { t })).j.length === 2);
    check(`${who} não grava`, (await req('/rest/v1/maps_items', { t, method: 'POST', body: item(A, 'hack') })).s >= 400);
  }));
  await Promise.all(Object.entries({ adm, ti, tec, vis }).map(async ([who, t]) => {
    const seen = await Promise.all(['empresas?codigo', 'perfis?empresa', 'maps_items?empresa', 'plugins?empresa', 'avisos?empresa', 'auditoria?empresa', 'pedidos?empresa', 'auditoria_selos?empresa', 'empresas_logo?empresa'].map((x) => req(`/rest/v1/${x}=eq.${B}`, { t })));
    check(`${who} da A não vê nada da B`, seen.every((r) => Array.isArray(r.j) && !r.j.length), seen.map((r) => r.j));
    check(`${who} da A não grava na B`, (await req('/rest/v1/maps_items', { t, method: 'POST', body: item(B, 'hack') })).s >= 400);
    check(`${who} não muda o próprio papel`, (await req(`/rest/v1/perfis?empresa=eq.${A}`, { t, method: 'PATCH', body: { papel: 'SUPORTE' } })).s >= 400);
  }));
  check('sem login não vê nada', (await req('/rest/v1/maps_items?select=id')).s >= 400);

  // ações do servidor
  const denied = async (name, t, body) => { const r = await fn(t, body); check(name, r.s >= 400, r); };
  await Promise.all([
    denied('ADM não cria ADM', adm, { acao: 'criar_usuario', nome: 'x', login: 'x1', senha: S, funcao: 'ADM' }),
    denied('visitante não cria ninguém', vis, { acao: 'criar_usuario', nome: 'x', login: 'x2', senha: S, funcao: 'VISITANTE' }),
    denied('ADM não mexe em gente da B', admB, { acao: 'trocar_senha', id: id('tecnico'), senha: S }),
    denied('ADM não libera plugin', adm, { acao: 'definir_plugin', empresa: A, plugin: 'locais', ativo: true }),
    denied('ADM não bloqueia empresa', adm, { acao: 'ativar_empresa', empresa: B, ativa: false }),
    denied('senha fraca é recusada', adm, { acao: 'criar_usuario', nome: 'x', login: 'x3', senha: '12345678', funcao: 'TECNICO' }),
  ]);
  check('ADM cria visitante', (await fn(adm, { acao: 'criar_usuario', nome: 'Novo', login: 'novo', senha: S, funcao: 'VISITANTE' })).s === 200);
  check('o novo visitante entra', !!(await signIn(A, 'novo', S)));
  check('ADM pede plugin', (await fn(adm, { acao: 'pedir_plugin', plugin: 'trajeto' })).s === 200);
  check('suporte libera plugin', (await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'trajeto', ativo: true })).s === 200);
  check('plugin aparece no perfil', (await req('/rest/v1/rpc/meu_perfil', { t: adm, method: 'POST', body: {} })).j.plugins?.includes('trajeto'));
  check('suporte avisa', (await fn(sup, { acao: 'enviar_aviso', empresa: A, titulo: 'Oi', texto: 'x', para: 'ADM' })).s === 200);
  check('ADM recebe, visitante não', (await req('/rest/v1/avisos?titulo=eq.Oi', { t: adm })).j.length === 1 && (await req('/rest/v1/avisos?titulo=eq.Oi', { t: vis })).j.length === 0);
  await sql(`update public.auditoria set em = em - interval '1 day' where empresa = '${A}'; select 1`);
  const day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), seal = await fn(sup, { acao: 'emitir_selo', empresa: A, de: day(-5), ate: day(1) });
  check('selo é verdadeiro', (await req('/rest/v1/rpc/verificar_selo', { method: 'POST', body: { p_codigo: seal.j.codigo } })).j?.integro === true, seal);
  await sql(`update public.auditoria set alvo = 'mexido' where id = (select id from public.auditoria where empresa = '${A}' order by em limit 1); select 1`);
  check('selo acusa adulteração', (await req('/rest/v1/rpc/verificar_selo', { method: 'POST', body: { p_codigo: seal.j.codigo } })).j?.integro === false);

  // bloqueio vale na hora, mesmo com a sessão aberta
  await fn(sup, { acao: 'ativar_usuario', id: id('tecnico'), ativo: false });
  check('bloqueado não vê mais', (await req('/rest/v1/maps_items?select=id', { t: tec })).j.length === 0);
  await fn(sup, { acao: 'ativar_empresa', empresa: A, ativa: false });
  check('empresa bloqueada não vê mais', (await req('/rest/v1/maps_items?select=id', { t: adm })).j.length === 0);
  await fn(sup, { acao: 'ativar_empresa', empresa: A, ativa: true });
  check('desbloqueada volta a ver', (await req('/rest/v1/maps_items?select=id', { t: adm })).j.length === 2);

  await clean();
  const after = await sql(`select (select count(*) from public.empresas) e, (select count(*) from public.perfis) p, (select md5(coalesce(string_agg(empresa||kind||id||data::text||deleted, '' order by empresa, kind, id), '')) from public.maps_items) m`);
  // só compara a contagem: uma empresa real pode estar editando mapas agora
  check('empresas e pessoas reais intactas', after[0].e === before[0].e && after[0].p === before[0].p, [before, after]);
  if (after[0].m !== before[0].m) console.log('aviso: algum mapa real mudou durante o teste (alguém trabalhando?)');
}
await clean();
try { await main(); } catch (e) { bad++; console.log('FALHOU', e.message); } finally { await clean(); }
console.log(bad ? `servidor: ${bad} de ${n} com problema` : `servidor: ${n} verificações, tudo certo`);
process.exit(bad ? 1 : 0);
