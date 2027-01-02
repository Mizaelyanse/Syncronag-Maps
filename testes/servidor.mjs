// Confere, no servidor de verdade, quem pode o quê. Cria uma conta de suporte e duas empresas "zz-" e apaga tudo no fim.
// Precisa de acesso à API de administração do Supabase. Uso: node testes/servidor.mjs
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const env = Object.fromEntries(readFileSync(new URL('../.env.production', import.meta.url), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')]));
const URL_ = env.VITE_SUPABASE_URL, KEY = env.VITE_SUPABASE_KEY, REF = URL_.match(/\/\/([^.]+)/)[1];
const API = `https://api.supabase.com/v1/projects/${REF}`;
const json = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
export const sql = async (query) => {
  // a API de administração às vezes cai por instantes: sem insistir, a limpeza do fim não rodaria
  for (let i = 0; ; i++) {
    const r = await fetch(`${API}/database/query`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) }), j = await json(r);
    if (r.ok) return j;
    if (r.status < 500 || i === 5) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
    await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
  }
};
export const req = async (path, { t = KEY, method = 'GET', body, headers = {} } = {}) => { const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...headers }, body: body && JSON.stringify(body) }); return { s: r.status, j: await json(r) }; };
const fn = (t, body) => req('/functions/v1/acessos', { t, method: 'POST', body });
let bad = 0, n = 0;
const check = (name, ok, extra) => { n++; if (!ok) { bad++; console.log('FALHOU', name, JSON.stringify(extra ?? '').slice(0, 260)); } };

const clean = () => sql(`${['pedidos', 'auditoria_selos', 'auditoria', 'avisos', 'maps_items', 'maps_plugin_items', 'plugins'].map((t) => `delete from public.${t} where empresa like 'zz-%';`).join('')}
  delete from public.auditoria where por_nome = 'Teste automático'; delete from auth.users where id in (select id from public.perfis where empresa like 'zz-%' or login in ('zzauto', 'zzaju')) or email in ('zzauto@syncronag.syncronag.app', 'zzaju@syncronag.syncronag.app');
  delete from public.empresas where codigo like 'zz-%'; delete from public.recuperacoes where email like '%@zz-teste.com'; delete from public.interessados where fazenda like 'zz-%'; select 1`);

/** Entra como o aplicativo entra. */
const enter = (empresa, usuario, senha) => fn(KEY, { acao: 'entrar', empresa, usuario, senha });
const signIn = async (...a) => (await enter(...a)).j.access_token ?? null;

const rpc = (name, t, body = {}) => req(`/rest/v1/rpc/${name}`, { t, method: 'POST', body });
const S = 'Senha-forte-9';
const visit = async (empresa, numero) => { const r = await fn(KEY, { acao: 'entrar_visita', empresa, numero }); return r.s === 200 ? r.j.access_token : r.j.erro; };
const newcomer = async (t, empresa, login, funcao = 'OPERADOR') => (await fn(t, { acao: 'criar_usuario', empresa, nome: login, login, senha: S, funcao })).j.id;

async function visitors(sup, adm, ed, A, B) {
  const make = (nome, horas = 72, t = adm) => fn(t, { acao: 'criar_usuario', empresa: A, nome, funcao: 'VISITANTE', horas });
  check('visitante: versão antiga é avisada', /Atualize/.test((await fn(adm, { acao: 'criar_usuario', nome: 'v', login: 'v', senha: S, funcao: 'VISITANTE' })).j.erro));
  // regra nova da 2A: o Escritório também cuida do visitante
  const doEd = await make('Do Escritorio', 24, ed);
  check('visitante: o Escritório cria e exclui', doEd.s === 200 && (await fn(ed, { acao: 'excluir_usuario', id: doEd.j.id })).s === 200, doEd);
  if (doEd.j.id) await sql(`delete from auth.users where id = '${doEd.j.id}'; select 1`);
  const v = (await make('Paulo', 24)).j, far = (await make('Paulo', 9999)).j; // nome repetido pode: quem identifica é o número
  check('visitante: recebe 8 números e prazo', /^\d{8}$/.test(v.numero) && Math.abs(Date.parse(v.vence_em) - Date.now() - 24 * 36e5) < 6e5, v);
  check('visitante: nunca passa de 72 horas', Date.parse(far.vence_em) - Date.now() <= 72 * 36e5 + 6e4);
  const t = await visit(A, `${v.numero.slice(0, 4)} ${v.numero.slice(4)}`), me = (await rpc('meu_perfil', t)).j;
  check('visitante: entra só com empresa e número', me?.nome === 'Paulo' && !!me.venceEm && me.trocarSenha === false && me.papel === 'TECNICO', t);
  check('visitante: número errado e de outra empresa não entram', /incorretos/.test(await visit(A, '00000000')) && /incorretos/.test(await visit(B, v.numero)));
  check('visitante: não troca senha nem cria gente', (await fn(t, { acao: 'trocar_minha_senha', nova: S + 'x' })).s >= 400 && (await make('x', 24, t)).s >= 400);
  check('visitante: não muda os próprios dados', (await fn(t, { acao: 'minha_conta', nome: 'Outro Nome', login: 'outro.nome' })).s >= 400);
  check('visitante: não vira outra função', /prazo/.test((await fn(adm, { acao: 'mudar_funcao', id: v.id, funcao: 'OPERADOR' })).j.erro));
  check('visitante: o número não aparece para ninguém', (await req('/rest/v1/visitas?select=numero', { t: adm })).s >= 400);
  const again = (await fn(adm, { acao: 'trocar_senha', id: v.id })).j;
  check('visitante: número novo mata o antigo e não estica o prazo', /incorretos/.test(await visit(A, v.numero)) && (await visit(A, again.numero)).length > 100 && again.vence_em.slice(0, 16) === new Date(v.vence_em).toISOString().slice(0, 16), again);
  const more = await Promise.all(['a', 'b', 'c', 'd'].map((n) => make(n)));
  const live = async () => (await sql(`select count(*)::int n from public.perfis where empresa = '${A}' and funcao = 'VISITANTE' and vence_em > now()`))[0].n;
  check('visitante: no máximo 4 de uma vez', (await live()) === 4 && more.some((r) => /4 visitantes/.test(r.j.erro)), more.map((r) => r.s));
  await sql(`alter table public.perfis disable trigger perfis_visita; update public.perfis set vence_em = now() - interval '1 minute' where id = '${v.id}'; alter table public.perfis enable trigger perfis_visita; select 1`);
  check('visitante: vencido perde o acesso com a tela aberta', (await rpc('meu_perfil', t)).j === null && (await req('/rest/v1/maps_items?select=id', { t })).j.length === 0);
  check('visitante: vencido recebe o motivo', /prazo/.test(await visit(A, again.numero)));
  check('visitante: vencido abre vaga', (await make('novo')).s === 200);
  await sql('select public.limpar_exclusoes()');
  check('visitante: vencido é apagado', (await sql(`select count(*)::int n from public.perfis where id = '${v.id}'`))[0].n === 0);
  await fn(adm, { acao: 'excluir_usuario', id: far.id });
  check('visitante: excluir apaga na hora', (await sql(`select count(*)::int n from auth.users where id = '${far.id}'`))[0].n === 0);
  // usuário repetido na mesma empresa é recusado, com sugestão; em outra empresa pode
  const carlos = (t, nome, login) => fn(t, { acao: 'criar_usuario', empresa: A, nome, login, senha: S, funcao: 'OPERADOR' });
  check('carlos entra uma vez', (await carlos(adm, 'Carlos Dias', 'Carlos')).s === 200);
  check('segundo carlos recebe sugestão', /carlos\.silva/.test((await carlos(adm, 'Carlos Silva', 'CÁRLOS')).j.erro) && /carlos2/.test((await carlos(adm, 'Carlos', 'carlos')).j.erro));
  check('carlos em outra empresa pode', (await fn(sup, { acao: 'criar_usuario', empresa: B, nome: 'Carlos', login: 'carlos', senha: S, funcao: 'OPERADOR' })).s === 200);
  await sql(`insert into auth.users (id, email) select gen_random_uuid(), 'zz-op' || g || '@${A}.syncronag.app' from generate_series(1, 90) g; select 1`);
  const fill = await sql(`do $x$ declare u record; n int := 0; begin for u in select id, row_number() over () k from auth.users where email like 'zz-op%@${A}.syncronag.app' loop begin insert into public.perfis (id, empresa, login, nome, papel, funcao) values (u.id, '${A}', 'zz-op' || u.k, 'Op', 'TECNICO', 'OPERADOR'); exception when others then n := n + 1; end; end loop; end $x$; select count(*)::int n from public.perfis where empresa = '${A}' and excluir_em is null and funcao in ('OPERADOR', 'TECNICO')`);
  check('operador: cabem 80, e nem um a mais', fill[0].n === 80 && /80 operadores/.test((await carlos(adm, 'Um', 'maisum')).j.erro), fill);
  await sql(`delete from auth.users where email like 'zz-op%@${A}.syncronag.app'; select 1`);
}

async function lockout(sup, adm, admB, A) {
  const who = await newcomer(adm, A, 'erra'), wrong = async () => (await enter(A, 'erra', 'errada-99')).j.erro;
  const said = [];
  for (let i = 0; i < 5; i++) said.push(await wrong());
  check('quatro erros não travam', said.slice(0, 4).every((m) => m === 'Empresa, usuário ou senha incorretos. Confira também o nome da empresa.'), said);
  check('no quinto erro, espera', /Espere 5 minutos/.test(said[4]), said[4]);
  check('durante a espera, nem a senha certa entra', /Muitas tentativas/.test((await enter(A, 'erra', S)).j.erro));
  check('não dá para pular o limite indo direto ao Supabase', (await req('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: `erra@${A}.syncronag.app`, password: S } })).s === 400);
  check('quem não existe recebe a mesma resposta', (await enter(A, 'ninguem', 'x')).j.erro === said[0] && (await enter('zz-nada', 'x', 'x')).j.erro === said[0]);
  check('ADM vê quem travou, o de outra empresa não', (await rpc('travados', adm)).j.length === 1 && (await rpc('travados', admB)).j.length === 0);
  check('ADM de outra empresa não libera', (await fn(admB, { acao: 'liberar_acesso', id: who })).s >= 400);
  check('ADM libera', (await fn(adm, { acao: 'liberar_acesso', id: who })).s === 200 && !!(await signIn(A, 'erra', S)));
  check('ficou na auditoria', (await req(`/rest/v1/auditoria?empresa=eq.${A}&alvo=like.*senhas erradas*&select=alvo`, { t: sup })).j.length >= 2);
}

async function passwords(A, sup) {
  await newcomer(sup, A, 'troca');
  const t = await signIn(A, 'troca', S), profile = async (x) => (await rpc('meu_perfil', x)).j;
  check('primeiro acesso pede troca', (await profile(t)).trocarSenha === true);
  await rpc('senha_trocada', t);
  check('não dá para dizer que trocou sem trocar', (await profile(t)).trocarSenha === true);
  check('provisória não vale como nova', (await fn(t, { acao: 'trocar_minha_senha', nova: S })).s >= 400);
  check('primeira troca não pede a atual', (await fn(t, { acao: 'trocar_minha_senha', nova: 'Outra-senha-1' })).s === 200 && (await profile(t)).trocarSenha === false);
  const other = await signIn(A, 'troca', 'Outra-senha-1');
  check('depois, a atual é exigida', (await fn(t, { acao: 'trocar_minha_senha', nova: 'Mais-uma-22' })).j.erro === 'Senha atual incorreta.');
  check('com a atual, troca', (await fn(t, { acao: 'trocar_minha_senha', atual: 'Outra-senha-1', nova: 'Mais-uma-22' })).s === 200);
  check('quem trocou continua dentro', !!(await profile(t))?.id);
  check('o outro aparelho sai na hora', (await profile(other)) === null && (await req('/rest/v1/maps_items?select=id', { t: other })).j.length === 0);
  const [x, y] = [await signIn(A, 'troca', 'Mais-uma-22'), await signIn(A, 'troca', 'Mais-uma-22')];
  const list = (await rpc('meus_aparelhos', x)).j;
  check('lista de aparelhos', list.length === 3 && list.filter((d) => d.atual).length === 1, list);
  const mine = (await rpc('meus_aparelhos', y)).j.find((d) => d.atual);
  await rpc('encerrar_aparelho', x, { p_id: mine.id });
  check('encerrar um aparelho corta só ele', (await profile(y)) === null && !!(await profile(x))?.id);
}

async function staff(adm, A) {
  const id = await newcomer(adm, A, 'vira');
  const t = await signIn(A, 'vira', S), edits = async () => (await rpc('meu_perfil', t)).j?.editaMapa;
  check('ADM transforma visitante em editor', (await edits()) === false && (await fn(adm, { acao: 'mudar_funcao', id, funcao: 'EDITOR' })).s === 200 && (await edits()) === true);
  check('ADM exclui direto, e corta na hora', (await fn(adm, { acao: 'excluir_usuario', id })).s === 200 && (await edits()) === undefined);
  check('ADM desfaz a exclusão', (await fn(adm, { acao: 'restaurar_usuario', id })).s === 200 && (await edits()) === true);
}

/** Recuperar acesso, por quem não está logado. */
async function recovery(sup, adm, A, name) {
  const person = await newcomer(adm, A, 'perdido');
  const before = await signIn(A, 'perdido', S);
  const ask = (x) => fn(KEY, { acao: 'recuperar_acesso', empresa: name, nome: 'Pessoa Perdida', cargo: 'Gerente', usuario: 'perdido', whatsapp: '(19) 98888-0001', email: 'p@zz-teste.com', ...x });
  const real = await ask(), fake = await ask({ empresa: 'Fazenda que não existe', whatsapp: '19988880002' });
  check('a resposta não diz se a empresa existe', real.s === 200 && fake.s === 200 && JSON.stringify(real.j) === JSON.stringify(fake.j), [real, fake]);
  for (const [why, x] of Object.entries({ 'só o primeiro nome': { nome: 'Ana' }, 'sem cargo': { cargo: '' }, 'telefone curto': { whatsapp: '12345' }, 'e-mail errado': { email: 'x' } })) check(`recusa ${why}`, (await ask(x)).s === 400);
  await ask();
  const rows = async (t) => (await req('/rest/v1/recuperacoes?email=eq.p@zz-teste.com&select=id,empresa,perfil,vezes,status,empresa_digitada', { t })).j;
  const list = await rows(sup), mine = list.find((r) => r.empresa === A);
  check('suporte vê os dois, com a pessoa reconhecida e sem repetir', list.length === 2 && mine?.perfil === person && mine.vezes === 2, list);
  check('ADM e quem não entrou não veem os pedidos', (await rows(adm)).length === 0 && (await req('/rest/v1/recuperacoes?select=id')).s >= 400);
  check('pedir não muda a senha', !!(await signIn(A, 'perdido', S)));
  check('ADM não atende', (await fn(adm, { acao: 'atender_recuperacao', id: mine.id, perfil: person, senha: 'Nova-gerada-1' })).s >= 400);
  check('suporte gera a senha nova', (await fn(sup, { acao: 'atender_recuperacao', id: mine.id, perfil: person, senha: 'Nova-gerada-1' })).j.login === 'perdido');
  const t = await signIn(A, 'perdido', 'Nova-gerada-1');
  check('a antiga deixa de valer, a nova vale e pede troca', !(await signIn(A, 'perdido', S)) && (await rpc('meu_perfil', t)).j.trocarSenha === true);
  check('sessões antigas caem', (await rpc('meu_perfil', before)).j === null);
  check('pedido não é atendido duas vezes', (await fn(sup, { acao: 'atender_recuperacao', id: mine.id, perfil: person, senha: 'Nova-gerada-2' })).s >= 400);
  check('ADM fica sabendo', (await req('/rest/v1/avisos?titulo=eq.Acesso recuperado', { t: adm })).j.length === 1);
}

/** Página de vendas e prazo de teste. */
async function trial(sup, adm, A) {
  const ask = (x) => fn(KEY, { acao: 'pedir_acesso', nome: 'Pessoa Interessada', telefone: '(19) 98888-0009', fazenda: 'zz-interessada', cidade: 'Tambaú, SP', area: '100-500', mensagem: '<b>oi</b>', ...x });
  check('página de vendas: pedido entra, sem devolver nada', JSON.stringify((await ask()).j) === '{}');
  for (const [why, x] of Object.entries({ 'sem nome': { nome: ' ' }, 'telefone curto': { telefone: '123' }, 'área inventada': { area: 'x' } })) check(`página de vendas: recusa ${why}`, (await ask(x)).s === 400);
  await ask({ mensagem: 'de novo' });
  check('página de vendas: robô cai na armadilha', (await ask({ site: 'http://x', telefone: '19988880008' })).s === 200);
  const rows = async (t) => (await req('/rest/v1/interessados?fazenda=like.zz-*&select=id,vezes,status,mensagem', { t })).j, list = await rows(sup);
  check('suporte vê um pedido só, atualizado', list.length === 1 && list[0].vezes === 2 && list[0].mensagem === 'de novo', list);
  check('ADM e quem não entrou não veem interessados', (await rows(adm)).length === 0 && (await req('/rest/v1/interessados?select=id')).s >= 400 && (await req('/rest/v1/interessados', { method: 'POST', body: { nome: 'x' } })).s >= 400);
  check('ADM não responde nem mexe no teste', (await fn(adm, { acao: 'responder_interessado', id: list[0].id })).s >= 400 && (await fn(adm, { acao: 'definir_teste', empresa: A, dias: 90 })).s >= 400);
  check('suporte arquiva uma vez', (await fn(sup, { acao: 'responder_interessado', id: list[0].id, recusar: true })).s === 200 && (await fn(sup, { acao: 'responder_interessado', id: list[0].id })).s >= 400);
  const state = async () => (await sql(`select ativa, teste_ate::text t, (teste_ate - (now() at time zone 'America/Sao_Paulo')::date) d from public.empresas where codigo = '${A}'`))[0], turn = (n) => sql(`update public.empresas set teste_ate = (now() at time zone 'America/Sao_Paulo')::date + ${n} where codigo = '${A}'; select public.encerrar_testes(); select 1`);
  check('teste de 200 dias é recusado', (await fn(sup, { acao: 'definir_teste', empresa: A, dias: 200 })).s === 400);
  await fn(sup, { acao: 'definir_teste', empresa: A, dias: 7 });
  await fn(sup, { acao: 'definir_teste', empresa: A, dias: 7 });
  check('teste soma os dias', (await state()).d === 14, await state());
  await turn(0);
  check('no último dia ainda entra', (await rpc('meu_perfil', adm)).j !== null);
  await turn(-1);
  check('vencido bloqueia, sem apagar nada', (await rpc('meu_perfil', adm)).j === null && (await state()).ativa === false);
  await fn(sup, { acao: 'ativar_empresa', empresa: A, ativa: true });
  await sql('select public.encerrar_testes(); select 1');
  check('desbloquear depois do prazo não volta a bloquear', (await rpc('meu_perfil', adm)).j !== null && (await state()).t === null);
  check('alerta de segurança: nem o suporte dispara de fora', (await Promise.all([adm, sup, KEY].map((t) => req('/functions/v1/avisar', { t, method: 'POST', body: { alerta: { titulo: 'x', texto: 'x' } } })))).every((r) => r.s === 403 || r.s === 401));
  check('ninguém chama a rotina pelo aplicativo', (await rpc('encerrar_testes', adm)).s >= 400);
}

/** Empresa anterior ao Escritório: o ADM edita até a primeira pessoa virar Escritório. */
async function older(sup, B, admB) {
  await sql(`delete from auth.users where id = (select id from public.perfis where empresa = '${B}' and papel = 'EDITOR'); update public.empresas set adm_edita = true where codigo = '${B}'; select 1`);
  const write = async (i) => (await req('/rest/v1/maps_items', { t: admB, method: 'POST', body: { empresa: B, kind: 'farms', id: i, data: { id: i, name: 'x' } } })).s;
  check('empresa antiga: ADM ainda edita', (await rpc('meu_perfil', admB)).j.editaMapa === true && (await write('antiga')) === 201);
  await newcomer(admB, B, 'primeiro', 'EDITOR');
  check('com o primeiro Escritório, o ADM deixa de editar', (await rpc('meu_perfil', admB)).j.editaMapa === false && (await write('depois')) >= 400);
}

async function copies(sup, adm, ed, A) {
  const names = async () => (await req(`/rest/v1/maps_items?deleted=eq.false&select=id,data&order=id`, { t: adm })).j.map((i) => `${i.id}:${i.data.name}`).join();
  const start = await names();
  check('copiar agora', (await fn(sup, { acao: 'copiar_agora', empresa: A })).s === 200);
  const list = (await req(`/rest/v1/copias?empresa=eq.${A}&select=id,itens,motivo`, { t: sup })).j;
  check('ADM não vê cópias, nem copia, nem volta', (await req('/rest/v1/copias?select=id', { t: adm })).j.length === 0 && (await fn(adm, { acao: 'copiar_agora', empresa: A })).s >= 400 && (await fn(adm, { acao: 'voltar_copia', empresa: A, copia: list[0].id })).s >= 400);
  await req('/rest/v1/maps_items?id=eq.f1', { t: ed, method: 'PATCH', body: { data: { id: 'f1', name: 'estragado' } } });
  await req('/rest/v1/maps_items?id=eq.f2', { t: ed, method: 'PATCH', body: { deleted: true, data: {} } });
  check('estragou de verdade', (await names()) !== start);
  check('voltar para a cópia', (await fn(sup, { acao: 'voltar_copia', empresa: A, copia: list[0].id })).s === 200 && (await names()) === start, await names());
  const undo = (await req(`/rest/v1/copias?empresa=eq.${A}&motivo=eq.antes de voltar&select=id`, { t: sup })).j;
  check('dá para desfazer a volta', undo.length === 1);
}

async function billing(sup, adm, B) {
  const save = (x) => fn(sup, { acao: 'salvar_financeiro', empresa: B, plano: 'Básico', valor: '1.149,90', periodo: 'mensal', vence_em: '2027-01-31', avisar: true, dias: [-5, 1], ...x });
  check('salvar financeiro', (await save()).s === 200);
  const row = async () => (await req(`/rest/v1/financeiro?empresa=eq.${B}`, { t: sup })).j[0];
  check('valor em reais', Number((await row()).valor) === 1149.9, await row());
  await save({ valor: '149.90' }); check('valor com ponto no lugar da vírgula', Number((await row()).valor) === 149.9, await row());
  // nunca com uma chave que funcione: trocaria a de verdade
  const sat = (t, x) => fn(t, { acao: 'salvar_satelite', chave: 'chave-que-nao-existe-0000000000', vence: new Date(Date.now() + 9e8).toISOString().slice(0, 10), ...x });
  check('satélite: chave inválida é recusada', /recusou|não respondeu/.test((await sat(sup)).j.erro ?? ''));
  check('satélite: data passada é recusada', /data/.test((await sat(sup, { vence: '2020-01-01' })).j.erro ?? ''));
  check('satélite: só o suporte troca e vê a validade', (await sat(adm)).s >= 400 && (await req('/rest/v1/satelite?select=vence', { t: adm })).j.length === 0 && (await req('/rest/v1/satelite?select=chave', { t: sup })).s >= 400);
  check('ADM não vê o financeiro', (await req('/rest/v1/financeiro', { t: adm })).j.length === 0 && (await fn(adm, { acao: 'salvar_financeiro', empresa: B })).s >= 400);
  const pay = async () => fn(sup, { acao: 'registrar_pagamento', empresa: B, referente: (await row()).vence_em });
  await pay();
  check('31/01 vira 28/02', (await row()).vence_em === '2027-02-28', await row());
  await pay();
  check('e volta a 31/03', (await row()).vence_em === '2027-03-31', await row());
  check('clique repetido não pula mês', (await fn(sup, { acao: 'registrar_pagamento', empresa: B, referente: '2027-02-28' })).s >= 400);
  check('aviso sem data é recusado', (await save({ vence_em: '' })).s >= 400);
}

async function reports(sup, adm) {
  await rpc('registrar_erro', adm, { p_mensagem: 'zz erro de teste', p_onde: 'x', p_versao: '1.0.0', p_aplicativo: false, p_agente: 'teste' });
  check('erro chega ao suporte, e só a ele', (await req('/rest/v1/erros?mensagem=eq.zz erro de teste', { t: sup })).j.length === 1 && (await req('/rest/v1/erros', { t: adm })).j.length === 0);
  const asks = async (t) => (await rpc('meu_perfil', t)).j.aceitarTermos;
  check('termos: o ADM novo precisa aceitar', (await asks(adm)) === true && (await asks(sup)) === false);
  await rpc('registrar_aceite', adm, { versao: '2026-01-01' });
  check('termos: aceitou uma vez, não pede mais', (await asks(adm)) === false);
  await rpc('registrar_entrada', adm, { aplicativo: false });
  const log = (await req('/rest/v1/auditoria?por_nome=eq.ADM&select=tipo,alvo', { t: sup })).j;
  check('aceite dos termos fica na auditoria', log.some((a) => a.alvo.endsWith('versão 2026-01-01, com a Syncronag Inova Simples')), log);
  check('entrada pelo site fica como site', log.some((a) => a.tipo === 'entrou' && a.alvo === 'Site') && !log.some((a) => a.alvo === 'Aplicativo Android'), log);
  await rpc('registrar_uso', adm, { p_versao: '1.0.0', p_aplicativo: true });
  check('versão em uso', (await req('/rest/v1/perfis?versao=eq.1.0.0&aplicativo=eq.true&select=login', { t: sup })).j.length === 1);
}

async function main() {
  const REAL = `select (select coalesce(json_agg(codigo), '[]') from public.empresas where codigo not like 'zz-%') e, (select coalesce(json_agg(json_build_object('id', id, 'empresa', empresa)), '[]') from public.perfis where empresa not like 'zz-%' and login not in ('zzauto', 'zzaju')) p, now() agora`;
  const real = (await sql(REAL))[0], before = await sql(`select (select md5(coalesce(string_agg(empresa||kind||id||data::text||deleted, '' order by empresa, kind, id), '')) from public.maps_items where empresa not like 'zz-%') m`);
  const service = (await json(await fetch(`${API}/api-keys?reveal=true`))).find((k) => k.name === 'service_role').api_key;
  const senha = `t-${randomBytes(12).toString('hex')}-A7`;
  const made = await json(await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'zzauto@syncronag.syncronag.app', password: senha, email_confirm: true }) }));
  await sql(`insert into public.perfis (id, empresa, login, nome, papel, funcao, trocar_senha) values ('${made.id}', 'syncronag', 'zzauto', 'Teste automático', 'SUPORTE', 'DEV', false); select 1`);
  const made2 = await json(await fetch(`${URL_}/auth/v1/admin/users`, { method: 'POST', headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'zzaju@syncronag.syncronag.app', password: senha, email_confirm: true }) }));
  await sql(`insert into public.perfis (id, empresa, login, nome, papel, funcao, trocar_senha) values ('${made2.id}', 'syncronag', 'zzaju', 'Teste automático', 'SUPORTE', 'SUPORTE', false); select 1`);
  const sup = await signIn('syncronag', 'zzauto', senha);
  check('suporte entra', !!sup);

  const tag = Date.now() % 1e6, numbers = {}, create = async (x) => { const { j } = await fn(sup, { acao: 'criar_empresa', nome: `Zz Auto ${x} ${tag}`, pessoas: ['ADM', 'OPERADOR', 'EDITOR', 'TECNICO', 'VISITANTE'].map((funcao) => ({ funcao, nome: funcao, login: funcao === 'OPERADOR' ? 'ti' : funcao.toLowerCase(), senha: S })) });
    // quem já era TI continua: a função só deixou de ser oferecida
    await sql(`update public.perfis set papel = 'ADM', funcao = 'TI' where empresa = '${j.empresa}' and login = 'ti'; select 1`); numbers[j.empresa] = j.pessoas?.at(-1).numero; return j.empresa; };
  const [A, B] = await Promise.all([create('A'), create('B')]);
  check('criar empresas', !!A && !!B, [A, B]);
  check('TI não se cria mais', /TI não existe/.test((await fn(sup, { acao: 'criar_usuario', empresa: A, nome: 'x', login: 'ti2', senha: S, funcao: 'TI' })).j.erro ?? ''));
  const [adm, ti, ed, tec, vis, admB, edB] = await Promise.all([[A, 'adm'], [A, 'ti'], [A, 'editor'], [A, 'tecnico'], [A, 'visitante'], [B, 'adm'], [B, 'editor']].map(([e, l]) => (l === 'visitante' ? visit(e, numbers[e]) : signIn(e, l, S))));
  check('todos entram', adm && ti && ed && tec && vis && admB && edB);
  check('termos: só o ADM é perguntado', (await Promise.all([ti, ed, tec, vis].map(async (t) => (await rpc('meu_perfil', t)).j.aceitarTermos))).every((x) => x === false));
  const people = (await req(`/rest/v1/perfis?empresa=eq.${A}&select=id,login`, { t: sup })).j, id = (l) => people.find((p) => p.login === l || (l === 'visitante' && p.login.startsWith('visita-'))).id;

  // mapas
  const item = (empresa, i, data = { id: i, name: 'x' }) => ({ empresa, kind: 'farms', id: i, data });
  check('Escritório grava', (await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: item(A, 'f1') })).s === 201);
  check('Escritório grava de novo', (await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: item(A, 'f2') })).s === 201);
  check('Escritório da B grava', (await req('/rest/v1/maps_items', { t: edB, method: 'POST', body: item(B, 'fb') })).s === 201);
  await Promise.all(Object.entries({ adm, ti, tec, vis }).map(async ([who, t]) => {
    check(`${who} vê os mapas`, (await req('/rest/v1/maps_items?select=id', { t })).j.length === 2);
    check(`${who} não grava`, (await req('/rest/v1/maps_items', { t, method: 'POST', body: item(A, 'hack') })).s >= 400);
    check(`${who} não altera`, (await req('/rest/v1/maps_items?id=eq.f1', { t, method: 'PATCH', body: { deleted: true } })).j.length === 0);
    check(`${who} sabe que não edita`, (await rpc('meu_perfil', t)).j.editaMapa === false);
  }));
  await Promise.all(Object.entries({ adm, ti, ed, tec, vis }).map(async ([who, t]) => {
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
    denied('Escritório não cria Escritório', ed, { acao: 'criar_usuario', nome: 'x', login: 'x2', senha: S, funcao: 'EDITOR' }),
    denied('Escritório não cria chefia', ed, { acao: 'criar_usuario', nome: 'x', login: 'x2', senha: S, funcao: 'DIRETOR' }),
    denied('Escritório não transforma operador em Escritório', ed, { acao: 'mudar_funcao', id: id('tecnico'), funcao: 'EDITOR' }),
    denied('Escritório não mexe na chefia', ed, { acao: 'trocar_senha', id: id('adm'), senha: S }),
    denied('Escritório não bloqueia a chefia', ed, { acao: 'ativar_usuario', id: id('adm'), ativo: false }),
    denied('chefia não cria Diretoria', adm, { acao: 'criar_usuario', nome: 'x', login: 'x4', senha: S, funcao: 'DIRETOR' }),
    denied('Escritório de outra empresa não mexe aqui', edB, { acao: 'trocar_senha', id: id('tecnico'), senha: S }),
    denied('operador não pede plugin', tec, { acao: 'pedir_plugin', plugin: 'locais' }),
    denied('ADM não exclui TI', adm, { acao: 'excluir_usuario', id: id('ti') }),
    denied('ADM não promove a ADM', adm, { acao: 'mudar_funcao', id: id('visitante'), funcao: 'ADM' }),
    denied('visitante não cria ninguém', vis, { acao: 'criar_usuario', nome: 'x', login: 'x2', senha: S, funcao: 'VISITANTE' }),
    denied('ADM não mexe em gente da B', admB, { acao: 'trocar_senha', id: id('tecnico'), senha: S }),
    denied('ADM não libera plugin', adm, { acao: 'definir_plugin', empresa: A, plugin: 'locais', ativo: true }),
    denied('ADM não bloqueia empresa', adm, { acao: 'ativar_empresa', empresa: B, ativa: false }),
    denied('senha fraca é recusada', adm, { acao: 'criar_usuario', nome: 'x', login: 'x3', senha: '12345678', funcao: 'TECNICO' }),
  ]);
  // o Escritório cuida de operador e visitante, vê pessoas e auditoria, e desliga o celular
  {
    const novo = await fn(ed, { acao: 'criar_usuario', nome: 'Do Escritorio', login: 'doed', senha: S, funcao: 'OPERADOR' }), k = novo.j.id, t = await signIn(A, 'doed', S);
    check('Escritório cria, bloqueia, troca senha e exclui operador', novo.s === 200 && !!t && (await fn(ed, { acao: 'ativar_usuario', id: k, ativo: false })).s === 200 && (await fn(ed, { acao: 'ativar_usuario', id: k, ativo: true })).s === 200 && (await fn(ed, { acao: 'trocar_senha', id: k, senha: S })).s === 200);
    const outra = await signIn(A, 'doed', S);
    check('desligar o celular: operador e outra empresa não, Escritório sim, e corta na hora', (await rpc('pessoa_desligar', tec, { p_pessoa: k })).s >= 400 && (await rpc('pessoa_desligar', edB, { p_pessoa: k })).s >= 400 && (await rpc('pessoa_desligar', ed, { p_pessoa: id('adm') })).s >= 400 && (await rpc('meu_perfil', outra)).j !== null && (await rpc('pessoa_desligar', ed, { p_pessoa: k })).s < 300 && (await rpc('meu_perfil', outra)).j === null);
    await fn(ed, { acao: 'excluir_usuario', id: k });
    const le = async (t, x) => { const y = await req(`/rest/v1/${x}`, { t }); return Array.isArray(y.j) ? y.j.length : 0; };
    check('pessoas e auditoria: chefia e Escritório veem igual, operador e visitante nada', (await le(ed, 'perfis?select=id')) === (await le(adm, 'perfis?select=id')) && (await le(ed, 'perfis?select=id')) > 3 && (await le(ed, 'auditoria?select=id')) > 0 && (await le(tec, 'perfis?select=id')) === 0 && (await le(tec, 'auditoria?select=id')) === 0 && (await le(vis, 'auditoria?select=id')) === 0 && (await le(edB, `auditoria?select=id&empresa=eq.${A}`)) === 0);
    const dir = await fn(sup, { acao: 'criar_usuario', empresa: A, nome: 'Dono', login: 'dono', senha: S, funcao: 'DIRETOR' }), dt = await signIn(A, 'dono', S);
    check('Diretoria: o suporte cria, e tem o mesmo poder da Coordenadoria', dir.s === 200 && (await rpc('meu_perfil', dt)).j?.papel === 'ADM' && (await le(dt, 'perfis?select=id')) === (await le(adm, 'perfis?select=id')) && (await fn(dt, { acao: 'liberar_acesso', id: id('tecnico') })).s === 200);
    check('duas funções: a chefia marca, e entra na lista de quem trabalha', (await rpc('pessoa_opera', tec, { p_pessoa: dir.j.id, p_sim: true })).s >= 400 && (await rpc('pessoa_opera', dt, { p_pessoa: dir.j.id, p_sim: true })).s < 300 && (await rpc('meu_perfil', dt)).j?.opera === true);
    await fn(sup, { acao: 'excluir_usuario', id: dir.j.id }); await sql(`delete from auth.users where id = '${dir.j.id}'; select 1`);
  }
  // Desenvolvedor e ajudante: o que não tem volta passa pelo Desenvolvedor
  {
    const aju = await signIn('syncronag', 'zzaju', senha), ativa = async () => (await sql(`select ativa from public.empresas where codigo = '${B}'`))[0].ativa, naFila = async () => (await sql(`select id, descricao from public.autorizacoes where empresa = '${B}' and status = 'aberto'`)), le = async (t, x) => { const y = await req(`/rest/v1/${x}`, { t }); return Array.isArray(y.j) ? y.j.length : 0; };
    await sql(`insert into public.financeiro (empresa, valor) values ('${B}', 150) on conflict do nothing; select 1`);
    check('ajudante: não vê valores nem erros, e o servidor barra', (await le(aju, `financeiro?select=empresa&empresa=eq.${B}`)) === 0 && (await le(sup, `financeiro?select=empresa&empresa=eq.${B}`)) === 1 && (await fn(aju, { acao: 'salvar_financeiro', empresa: B, valor: '10' })).s >= 400 && (await fn(aju, { acao: 'registrar_pagamento', empresa: B })).s >= 400 && (await fn(aju, { acao: 'salvar_satelite', chave: 'x'.repeat(30), vence: '2027-06-01' })).s >= 400);
    check('ajudante: não cria nem mexe em gente do suporte', (await fn(aju, { acao: 'criar_usuario', empresa: 'syncronag', nome: 'x', login: 'zzx', senha: S })).s >= 400 && (await fn(aju, { acao: 'ativar_usuario', id: made.id, ativo: false })).s >= 400 && (await fn(aju, { acao: 'trocar_senha', id: made.id, senha: S })).s >= 400 && (await fn(aju, { acao: 'zerar_codigo', id: made.id, telefone: true, dados: true, motivo: 'x' })).s >= 400 && (await rpc('pessoa_desligar', aju, { p_pessoa: made.id })).s >= 400);
    check('ajudante: teste de até 15 dias', (await fn(aju, { acao: 'definir_teste', empresa: B, dias: 30 })).s >= 400 && (await fn(aju, { acao: 'definir_teste', empresa: B, dias: 10 })).s === 200 && (await fn(aju, { acao: 'definir_teste', empresa: B, dias: 10 })).s >= 400 && (await fn(sup, { acao: 'definir_teste', empresa: B, dias: null })).s === 200);
    const pede = await fn(aju, { acao: 'ativar_empresa', empresa: B, ativa: false }), exc = await fn(aju, { acao: 'excluir_empresa', empresa: B });
    check('ajudante: bloquear e excluir viram pedido, e nada acontece', /Bloquear/.test(pede.j.pedido) && /Excluir/.test(exc.j.pedido) && (await ativa()) === true && (await sql(`select excluida from public.empresas where codigo = '${B}'`))[0].excluida === false && (await naFila()).length === 2, [pede, exc]);
    const fila = await naFila(), blo = fila.find((x) => /Bloquear/.test(x.descricao)).id, ex = fila.find((x) => /Excluir/.test(x.descricao)).id, responde = (t, id_, sim) => fn(t, { acao: 'responder_autorizacao', id: id_, sim });
    check('autorizar: só o Desenvolvedor, uma vez, e aí acontece', (await responde(aju, blo, true)).s >= 400 && (await responde(adm, blo, true)).s >= 400 && (await responde(sup, blo, true)).s === 200 && (await ativa()) === false && (await responde(sup, blo, true)).s >= 400 && (await responde(sup, ex, false)).s === 200 && (await sql(`select excluida from public.empresas where codigo = '${B}'`))[0].excluida === false);
    await fn(sup, { acao: 'ativar_empresa', empresa: B, ativa: true });
    check('ajudante: trocar senha e liberar cliente ele faz sozinho', (await fn(aju, { acao: 'liberar_acesso', id: id('tecnico') })).s === 200);
    // suporte só pelo computador
    {
      const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36';
      const liga = async (ua, x = {}, t = KEY, corpo) => { const y = await fetch(`${URL_}/functions/v1/acessos`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', 'User-Agent': ua }, body: JSON.stringify(corpo ?? { acao: 'entrar', empresa: 'syncronag', usuario: 'zzaju', senha, ...x }) }); return { s: y.status, j: await y.json().catch(() => null) }; };
      const cel = await liga(ANDROID), app = await liga('okhttp', { aplicativo: true }), site = await liga(PC, { mao: true }), pc = await liga(PC), errada = await liga(ANDROID, { senha: 'Outra-senha-1' });
      check('suporte: celular, aplicativo e site para computador são recusados', [cel, app, site].every((x) => x.s >= 400 && /só pelo computador/.test(x.j?.erro ?? '')), [cel, app, site].map((x) => x.s)); check('suporte: no computador entra', pc.s === 200 && !!pc.j.access_token, pc.s); check('suporte: senha errada não conta que a conta é do suporte', errada.s >= 400 && !/computador/.test(errada.j?.erro ?? ''), errada.j);
      const pelo = async (ua, t) => (await req('/rest/v1/rpc/meu_perfil', { t, method: 'POST', body: {}, headers: { 'User-Agent': ua } })).j, t = pc.j.access_token;
      check('suporte: a sessão do computador não serve em um celular', !!(await pelo(PC, t)) && (await pelo(ANDROID, t)) === null && (await liga(ANDROID, {}, t, { acao: 'liberar_acesso', id: id('tecnico') })).s === 403);
      check('clientes continuam entrando pelo celular', !!(await pelo(ANDROID, adm)) && !!(await pelo(ANDROID, tec)));
    }
    // código no celular: prazo, exigência no servidor e zerar
    const novo = (await fn(adm, { acao: 'criar_usuario', nome: 'Com Codigo', login: 'comcod', senha: S, funcao: 'EDITOR' })).j.id, t1 = await signIn(A, 'comcod', S), prazo = async (t) => (await rpc('codigo_prazo', t)).j;
    const p1 = await prazo(t1), dias = (Date.parse(p1.ate) - Date.now()) / 864e5;
    check('código: três dias para quem administra, e operador não precisa', p1.pede && !p1.tem && !p1.agora && dias > 2.9 && dias <= 3 && (await prazo(tec)).pede === false, p1);
    await sql(`update public.perfis set codigo_ate = now() - interval '1 minute' where id = '${novo}'; select 1`);
    check('código: passou do prazo, o Escritório continua entrando e só é lembrado', !!(await rpc('meu_perfil', t1)).j && (await le(t1, 'maps_items?select=id')) > 0 && (await rpc('falta_codigo', t1)).j === false && (await prazo(t1)).agora === false);
    const ajudante = `login = 'zzaju' and empresa = 'syncronag'`; await sql(`update public.perfis set codigo_ate = now() - interval '1 minute' where ${ajudante}; select 1`);
    check('código: no suporte continua obrigatório', (await rpc('falta_codigo', aju)).j === true && (await fn(aju, { acao: 'liberar_acesso', id: id('tecnico') })).s === 403);
    await sql(`update public.perfis set codigo_ate = null where ${ajudante}; select 1`);
    await sql(`insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values (gen_random_uuid(), '${novo}', 'zz', 'totp', 'verified', now(), now(), 'zz'); update public.perfis set codigo_ate = now() + interval '5 days' where id = '${novo}'; select 1`);
    check('segurança: chefia e suporte veem se está protegido, operador não', !!(await rpc('pessoa_seguranca', adm, { p_pessoa: novo })).j.desde && !!(await rpc('pessoa_seguranca', aju, { p_pessoa: novo })).j.desde && (await rpc('pessoa_seguranca', tec, { p_pessoa: novo })).s >= 400 && (await rpc('pessoa_seguranca', admB, { p_pessoa: novo })).s >= 400);
    const zera = (t, x = {}) => fn(t, { acao: 'zerar_codigo', id: novo, telefone: true, dados: true, motivo: 'Trocou de celular', ...x });
    check('zerar: com conferência e motivo, e nunca pelo Escritório ou operador', (await zera(ed)).s >= 400 && (await zera(tec)).s >= 400 && (await zera(aju, { telefone: false })).s >= 400 && (await zera(aju, { motivo: '' })).s >= 400 && (await zera(aju)).s === 200);
    check('zerar: tira o código, sai dos aparelhos, avisa a Diretoria e lembra de ativar outro', (await sql(`select (select count(*) from auth.mfa_factors where user_id = '${novo}') f, (select count(*) from auth.sessions where user_id = '${novo}') s, (select count(*) from public.avisos where empresa = '${A}' and titulo = 'Código no celular zerado') a`)).every((x) => +x.f === 0 && +x.s === 0 && +x.a === 1) && (await prazo(await signIn(A, 'comcod', S))).tem === false);
    const chefe = await fn(aju, { acao: 'zerar_codigo', id: id('adm'), telefone: true, dados: true, motivo: 'Perdeu' });
    check('zerar o da chefia: o ajudante pede ao Desenvolvedor', /Zerar o código/.test(chefe.j.pedido ?? ''), chefe);
    await fn(adm, { acao: 'excluir_usuario', id: novo }); await sql(`delete from auth.users where id = '${novo}'; select 1`);
  }
  // ficha do cliente, contrato em etapas, atendimentos e aviso em grupo
  {
    const aju = await signIn('syncronag', 'zzaju', senha), hoje = (n = 0) => new Date(Date.now() - 3 * 36e5 + n * 864e5).toISOString().slice(0, 10), novo = () => crypto.randomUUID(), le = async (t, x) => { const y = await req(`/rest/v1/${x}`, { t }); return Array.isArray(y.j) ? y.j.length : 0; }, etapa = async () => (await sql(`select etapa, ativa from public.empresas where codigo = '${B}'`))[0], anda = (d) => sql(`select public.contratos_andar('${d}')`);
    const privadas = ['clientes', 'clientes_contatos', 'contratos', 'parcelas', 'atendimentos', 'suporte_tarefas', 'clientes_arquivos', 'portes', 'uso_dias'];
    check('ficha: suporte salva, cliente não', (await rpc('cliente_salvar', aju, { p_empresa: B, p: { veio_por: 'Indicação' } })).s < 300 && (await rpc('cliente_salvar', admB, { p_empresa: B, p: {} })).s >= 400 && (await rpc('cliente_contatos', aju, { p_empresa: B, p: [{ tipo: 'dono', nome: 'Rui' }] })).s < 300);
    const c1 = novo(), dados = (id_, x = {}) => ({ p_empresa: B, p: { id: id_, setor: 'completo', porte: 'pequeno', plano: 'anual', tabela: 100, valor: 100, forma: 'pix', inicio: hoje(-365), assinado_em: hoje(-365), horas: 2, bloqueia: true, parcelas: [{ vence: hoje(-365), valor: 100 }], ...x } });
    check('contrato: só quem vê valores', (await rpc('contrato_salvar', aju, dados(c1))).s >= 400 && (await rpc('contrato_salvar', admB, dados(c1))).s >= 400 && (await rpc('contrato_salvar', sup, dados(c1))).s < 300);
    const parte = (await req(`/rest/v1/parcelas?select=id&contrato=eq.${c1}`, { t: sup })).j[0].id, paga = { p_id: parte, p_em: hoje(-365), p_valor: 100, p_forma: 'pix', p_nota: '' };
    check('pagamento: uma vez só', (await rpc('parcela_pagar', sup, paga)).j === true && (await rpc('parcela_pagar', sup, paga)).j === false && (await rpc('parcela_pagar', aju, paga)).s >= 400);
    check('o cliente não lê nada da ficha', (await Promise.all([admB, edB].flatMap((t) => privadas.map((x) => le(t, `${x}?select=*`))))).every((n) => n === 0) && (await le(sup, 'contratos?select=id')) > 0 && (await rpc('clientes_painel', admB)).s >= 400 && (await rpc('minha_etapa', admB)).j === null);
    const painel = (await rpc('clientes_painel', aju)).j.find((x) => x.empresa === B);
    check('ajudante: painel sem valores', painel?.plano === 'anual' && !('valor' in painel) && (await le(aju, 'contratos?select=id')) === 0 && (await rpc('dados_do_cliente', aju, { p_empresa: B })).s >= 400);
    await sql(`update public.contratos set inicio = '2026-01-05', vale_ate = '2027-01-04' where id = '${c1}'; update public.parcelas set vence = '2026-01-05' where contrato = '${c1}'; select 1`);
    await anda('2027-01-10'); const e1 = await etapa(); await anda('2027-01-11'); const e2 = await etapa(), eu = (await rpc('meu_perfil', admB)).j;
    check('só consulta: a chefia vê o prazo, o servidor não deixa lançar', e1.etapa === 'tolerancia' && e2.etapa === 'consulta' && eu.parada === 'consulta' && eu.planoAte === '2027-01-04' && /SO_CONSULTA/.test(JSON.stringify((await req('/rest/v1/ordens_funcionarios', { t: edB, method: 'POST', body: { nome: 'Nao Entra', cargo: 'x' } })).j)), [e1, e2]);
    await anda('2027-01-26'); const e3 = await etapa(), parada = (await rpc('minha_etapa', admB)).j;
    check('bloqueada pelo contrato: não entra, e a tela sabe', e3.etapa === 'bloqueado' && e3.ativa === false && (await rpc('meu_perfil', admB)).j === null && parada?.etapa === 'bloqueado' && parada.chefia === true, [e3, parada]);
    check('segurar: ajudante até 3 dias, com motivo', (await rpc('contrato_segurar', aju, { p_empresa: B, p_dias: 5, p_motivo: 'x' })).s >= 400 && (await rpc('contrato_segurar', aju, { p_empresa: B, p_dias: 2, p_motivo: '' })).s >= 400 && (await rpc('contrato_segurar', aju, { p_empresa: B, p_dias: 2, p_motivo: 'mandou o pix' })).s < 300);
    await sql(`delete from public.contratos where empresa = '${B}'; select public.contrato_andar('${B}')`);
    check('sem contrato: volta, e nunca bloqueia', (await etapa()).etapa === '' && (await etapa()).ativa === true && (await rpc('meu_perfil', admB)).j !== null);
    const at = { id: novo(), empresa: B, como: 'ligacao', minutos: 25, assunto: 'Dividir talhão', conta: true };
    check('atendimento: registra uma vez, corrige com motivo, cliente não', (await rpc('atendimento_salvar', aju, { p: at })).s < 300 && (await rpc('atendimento_salvar', aju, { p: at })).s < 300 && (await le(aju, `atendimentos?select=id&empresa=eq.${B}`)) === 1 && (await rpc('atendimento_salvar', aju, { p: { ...at, minutos: 30 } })).s >= 400 && (await rpc('atendimento_salvar', aju, { p: { ...at, minutos: 30, motivo: 'era mais' } })).s < 300 && (await rpc('atendimento_salvar', admB, { p: at })).s >= 400);
    const grupo = { acao: 'aviso_grupo', empresas: [B], titulo: 'Grupo zz', texto: 'x', para: 'TODOS', categoria: 'pagamento' }, g1 = await fn(aju, grupo), g2 = await fn(sup, grupo), vai = async (t) => le(t, 'avisos?select=id&titulo=eq.Grupo%20zz');
    check('aviso em grupo: ajudante pede, só os escolhidos recebem, pagamento só para a chefia', /Aviso em grupo/.test(g1.j.pedido ?? '') && g2.j.quantos === 1 && (await vai(admB)) === 1 && (await vai(adm)) === 0 && (await vai(edB)) === 0, [g1, g2]);
    const g3 = await fn(sup, { ...grupo, categoria: 'geral', titulo: 'Amanha zz', sai_em: new Date(Date.now() + 864e5).toISOString() });
    check('aviso com data espera, e dá para apagar', g3.s === 200 && (await le(admB, 'avisos?select=id&titulo=eq.Amanha%20zz')) === 0 && (await rpc('avisos_apagar', aju, { p_grupo: g2.j.grupo })).s >= 400 && (await rpc('avisos_apagar', sup, { p_grupo: g2.j.grupo })).j === 1 && (await vai(admB)) === 0);
    const doc = { acao: 'criar_empresa', nome: 'Zz Documento', pessoas: [{ funcao: 'ADM', nome: 'Um', login: 'um', senha: S }], setor: 'pecuaria', jeito: 'lista', ciente: true, proprietario: 'Um', telefone: '19900000000', email: 'a@b.co', cidade: 'x' };
    check('CNPJ errado e cadastro incompleto são barrados', /inválido/.test((await fn(sup, { ...doc, cnpj: '11.111.111/1111-11' })).j.erro) && /precisa de CNPJ/.test((await fn(sup, doc)).j.erro) && /Confirme/.test((await fn(sup, { ...doc, cnpj: '529.982.247-25', ciente: false })).j.erro));
    const p1 = await fn(sup, { ...doc, cnpj: '529.982.247-25' }), p2 = await fn(sup, { ...doc, nome: 'Zz Documento Dois', cnpj: '52998224725' });
    check('cliente só da Pecuária nasce com as chaves certas, e CNPJ não repete', p1.s === 200 && /já é do cliente/.test(p2.j.erro) && (await sql(`select string_agg(plugin, ',' order by plugin) p from public.plugins where empresa = 'zz-documento' and status = 'ativo'`))[0].p === 'estoque,ordens,pecuaria,toneis' && (await sql(`select setor, jeito from public.empresas where codigo = 'zz-documento'`))[0].jeito === 'lista', [p1, p2]);
    await sql(`delete from auth.users where id in (select id from public.perfis where empresa = 'zz-documento'); delete from public.auditoria where empresa = 'zz-documento'; delete from public.plugins where empresa = 'zz-documento'; delete from public.empresas where codigo = 'zz-documento'; select 1`);
  }
  // setor de cada pessoa, e o curral sem internet
  {
    const le = async (t, x) => { const y = await req(`/rest/v1/${x}`, { t }); return Array.isArray(y.j) ? y.j : []; }, novo = () => crypto.randomUUID(), P = `cur${tag}`;
    await sql(`insert into public.plugins (empresa, plugin, status) values ('${A}', 'pecuaria', 'ativo'), ('${A}', 'toneis', 'ativo'), ('${A}', 'locais', 'ativo') on conflict (empresa, plugin) do update set status = 'ativo';
      insert into public.maps_items (empresa, kind, id, data) values ('${A}', 'farms', '${P}', '{"id":"${P}","name":"Retiro","tipo":"curral"}'), ('${A}', 'farms', 'fz${tag}', '{"id":"fz${tag}","name":"Terra"}'), ('${A}', 'fields', 'tz${tag}', '{"id":"tz${tag}","number":"77","farmId":"fz${tag}","geometry":{"type":"Polygon","coordinates":[]}}'); select 1`);
    const quem = (await fn(adm, { acao: 'criar_usuario', nome: 'Do Curral', login: 'docurral', senha: S, funcao: 'OPERADOR' })).j.id, op = await signIn(A, 'docurral', S), muda = (t, setor, p = quem) => rpc('pessoa_setor', t, { p_pessoa: p, p_setor: setor });
    check('setor: operador novo é da lavoura, e não vê animais', (await rpc('meu_perfil', op)).j.meuSetor === 'lavoura' && (await rpc('pecuaria_ve', op)).j === false && (await le(op, 'maps_items?select=id&kind=eq.fields')).length > 0);
    check('setor: só chefia e Escritório da empresa escolhem', (await muda(op, 'pecuaria')).s >= 400 && (await muda(edB, 'pecuaria')).s >= 400 && (await muda(ed, 'pecuaria')).s < 300);
    const itens = await le(op, 'maps_items?select=kind,id');
    check('só da Pecuária: nenhum talhão no celular, e já lança', itens.length > 0 && itens.every((x) => x.kind !== 'fields' && x.kind !== 'plantings' && x.id !== `fz${tag}`) && itens.some((x) => x.id === P) && (await rpc('pecuaria_lanca', op)).j === true, itens);
    check('lugar só com o nome: o Escritório cria, o operador não', (await req('/rest/v1/maps_plugin_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'spots', id: `pq${tag}`, data: { id: `pq${tag}`, farmId: P, type: 'piquete', name: 'Piquete' } } })).s < 300 && (await req('/rest/v1/maps_plugin_items', { t: op, method: 'POST', body: { empresa: A, kind: 'spots', id: 'nao', data: {} } })).s >= 400 && (await le(op, 'maps_plugin_items?select=id&kind=eq.spots')).length === 1);
    const lote = novo(), vaca = novo(), tanque = novo();
    await sql(`insert into public.lotes (id, empresa, curral, nome, especie, cabecas) values ('${lote}', '${A}', '${P}', 'Lote zz', 'bovino', 0); insert into public.animais (id, empresa, curral, lote, numero, especie, sexo, leite) values ('${vaca}', '${A}', '${P}', '${lote}', '104', 'bovino', 'F', true); insert into public.toneis (id, empresa, nome, tipo, capacidade, origem) values ('${tanque}', '${A}', 'Tanque zz', 'leite', 90000, 'manual'); select 1`);
    const ontem = (min) => new Date(Date.parse(`${new Date(Date.now() - 27 * 36e5).toISOString().slice(0, 10)}T11:00:00Z`) + min * 6e4).toISOString(), ordenha = (litros, x = {}) => ({ p_curral: P, p_lote: null, p_animal: null, p_data: null, p_turno: 'manha', p_litros: litros, p_destino: 'tanque', p_tonel: tanque, p_separadas: false, ...x }), manda = (t, id_, nome, args, em) => rpc('pecuaria_entregar', t, { p_id: id_, p_nome: nome, p_args: args, p_em: em }), tem = async () => +(await sql(`select entrou - saiu n from public.toneis where id = '${tanque}'`))[0].n;
    const ids = Array.from({ length: 50 }, novo), foi = []; for (let k = 0; k < 50; k += 10) foi.push(...await Promise.all(ids.slice(k, k + 10).map((x, j) => manda(op, x, 'pecuaria_ordenha', ordenha(10), ontem(k + j)))));
    check('um dia sem sinal: 50 lançamentos chegam, o tanque bate e a data é a de ontem', foi.every((r) => r.j === 'ok') && Math.abs((await tem()) - 515) < 0.2 && (await sql(`select count(*)::int n from public.ordenhas where empresa = '${A}' and data = (now() at time zone 'America/Sao_Paulo')::date - 1`))[0].n === 50, [await tem(), foi.find((r) => r.j !== 'ok')]);
    const junto = novo(), dupla = await Promise.all([1, 2, 3].map(() => manda(op, junto, 'pecuaria_ordenha', ordenha(10), ontem(60)))); await Promise.all(ids.slice(0, 10).map((x) => manda(op, x, 'pecuaria_ordenha', ordenha(10), ontem(1))));
    check('nada entra duas vezes, nem chegando junto', dupla.every((r) => r.j === 'ok') && Math.abs((await tem()) - 525.3) < 0.3 && (await le(ed, 'para_conferir?select=id')).length === 0, [dupla, await tem()]);
    const h = (min) => new Date(Date.now() - min * 6e4).toISOString(), r1 = await manda(op, novo(), 'pecuaria_evento', { p: { tipo: 'medicacao', animal: vaca, texto: 'Antibiótico', carencia: 3, carne: 5 } }, h(30)), ruim = novo(), r2 = await manda(op, ruim, 'pecuaria_ordenha', ordenha(9, { p_animal: vaca }), h(5));
    check('leite de vaca em carência vai para conferir, e não some', r1.j === 'ok' && /^conferir\|PEC_CARENCIA/.test(r2.j) && (await le(ed, 'para_conferir?select=id')).length === 1 && (await le(admB, 'para_conferir?select=id')).length === 0 && (await le(adm, 'avisos?select=id&titulo=like.Urgente*')).length === 1, [r1, r2]);
    check('quem decide é o Escritório: entra como descarte', (await rpc('conferir_resolver', op, { p_id: ruim, p_lancar: false, p_nota: 'x' })).s >= 400 && (await rpc('conferir_resolver', ed, { p_id: ruim, p_lancar: true, p_troca: { p_destino: 'descarte', p_tonel: null } })).s < 300 && (await sql(`select destino, por = '${quem}' meu from public.ordenhas where id = '${ruim}'`))[0].meu === true);
    check('a fila não serve para outra coisa', (await manda(op, novo(), 'pessoa_desligar', { p_pessoa: id('adm') }, h(1))).s >= 400 && (await manda(vis, novo(), 'pecuaria_ordenha', ordenha(1), h(1))).s >= 400 && /conferir/.test((await manda(edB, novo(), 'pecuaria_ordenha', ordenha(1), h(1))).j) === true);
    await sql(`delete from public.para_conferir where empresa in ('${A}', '${B}'); delete from public.pecuaria_giros where empresa = '${A}'; delete from public.ordenhas where empresa = '${A}'; delete from public.animais_eventos where empresa = '${A}'; delete from public.tonel_movimentos where tonel = '${tanque}'; delete from public.toneis where id = '${tanque}'; delete from public.animais where empresa = '${A}'; delete from public.lotes where empresa = '${A}'; delete from public.maps_plugin_items where empresa = '${A}' and id = 'pq${tag}'; delete from public.maps_items where empresa = '${A}' and id in ('${P}', 'fz${tag}', 'tz${tag}'); delete from public.plugins where empresa = '${A}' and plugin in ('pecuaria', 'toneis', 'locais'); delete from public.avisos where empresa in ('${A}', '${B}'); delete from auth.users where id = '${quem}'; select 1`);
  }
  check('ADM cria operador', (await fn(adm, { acao: 'criar_usuario', nome: 'Novo', login: 'novo', senha: S, funcao: 'OPERADOR' })).s === 200);
  await visitors(sup, adm, ed, A, B);
  check('o novo operador entra', !!(await signIn(A, 'novo', S)));
  check('plugin que não existe é recusado', (await fn(adm, { acao: 'pedir_plugin', plugin: 'constructor' })).s >= 400);
  check('ADM pede plugin', (await fn(adm, { acao: 'pedir_plugin', plugin: 'trajeto' })).s === 200);
  check('suporte libera plugin', (await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'trajeto', ativo: true })).s === 200);
  check('plugin aparece no perfil', (await req('/rest/v1/rpc/meu_perfil', { t: adm, method: 'POST', body: {} })).j.plugins?.includes('trajeto'));
  check('suporte avisa', (await fn(sup, { acao: 'enviar_aviso', empresa: A, titulo: 'Oi', texto: 'x', para: 'ADM' })).s === 200);
  check('ADM recebe, visitante não', (await req('/rest/v1/avisos?titulo=eq.Oi', { t: adm })).j.length === 1 && (await req('/rest/v1/avisos?titulo=eq.Oi', { t: vis })).j.length === 0);
  await sql(`update public.auditoria set em = em - interval '1 day' where empresa = '${A}'; select 1`);
  const day = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10), seal = await fn(sup, { acao: 'emitir_selo', empresa: A, de: day(-5), ate: day(1) });
  // auditoria enviada pelo WhatsApp: o cliente só é avisado depois do "já enviei"
  const ultimo = async () => (await req(`/rest/v1/pedidos?empresa=eq.${A}&tipo=eq.selo&select=id,status,whatsapp,selo&order=em.desc&limit=1`, { t: sup })).j[0];
  const enviados = async () => (await req('/rest/v1/avisos?titulo=like.Auditoria enviada*&select=texto', { t: adm })).j;
  check('auditoria: WhatsApp inválido é recusado', (await fn(adm, { acao: 'pedir_selo', de: day(-4), ate: day(0), whatsapp: '123' })).s >= 400);
  await fn(adm, { acao: 'pedir_selo', de: day(-4), ate: day(0), whatsapp: '(19) 98888-7777' });
  const p1 = await ultimo(), emitido = (await fn(sup, { acao: 'emitir_selo', empresa: A, de: day(-4), ate: day(0), pedido: p1.id, enviar: true })).j;
  check('auditoria: emitir não encerra nem avisa', p1.whatsapp === '19988887777' && (await ultimo()).status === 'aberto' && (await ultimo()).selo === emitido.codigo && (await enviados()).length === 0, emitido);
  check('auditoria: ADM não marca como enviada', (await fn(adm, { acao: 'avisar_selo', empresa: A, codigo: emitido.codigo, whatsapp: '19988887777' })).s >= 400);
  check('auditoria: selo de uma empresa não vale em outra', (await fn(sup, { acao: 'avisar_selo', empresa: B, codigo: emitido.codigo, whatsapp: '19988887777' })).s >= 400);
  await fn(sup, { acao: 'avisar_selo', empresa: A, codigo: emitido.codigo, whatsapp: '19988887777', pedido: p1.id });
  check('auditoria: enviada encerra o pedido e avisa o ADM', (await ultimo()).status === 'atendido' && /\(19\) 98888-7777/.test((await enviados())[0]?.texto));
  check('selo é verdadeiro', (await req('/rest/v1/rpc/verificar_selo', { method: 'POST', body: { p_codigo: seal.j.codigo } })).j?.integro === true, seal);
  await sql(`update public.auditoria set alvo = 'mexido' where id = (select id from public.auditoria where empresa = '${A}' order by em limit 1); select 1`);
  check('selo acusa adulteração', (await req('/rest/v1/rpc/verificar_selo', { method: 'POST', body: { p_codigo: seal.j.codigo } })).j?.integro === false);

  await Promise.all([lockout(sup, adm, admB, A), passwords(A, sup), copies(sup, adm, ed, A), staff(adm, A), older(sup, B, admB), recovery(sup, adm, A, `Zz Auto A ${tag}`), billing(sup, adm, B), reports(sup, adm)]);
  // sozinho: bloqueia a empresa por um instante
  await trial(sup, adm, A);

  // análise de solo: o laudo e o PDF são do ADM; o resultado, de toda a empresa; sem talhão nada entra
  const soil = (t, campo, extra = {}) => call(t, 'solo_salvar', { p_laudo: { laboratorio: 'Zz Lab', numero: '1', data: '2026-01-10', arquivo: 'l.pdf' }, p_amostras: [{ campo, de: 0, ate: 20, valores: { ph: 5.1, v: 55 } }], p_pdf: Buffer.from('%PDF-1.4 teste').toString('base64'), ...extra });
  const call = (t, name, body) => req(`/rest/v1/rpc/${name}`, { t, method: 'POST', body });
  const list = async (t, table) => { const { j } = await req(`/rest/v1/${table}?select=*`, { t }); return Array.isArray(j) ? j.length : -1; };
  await sql(`insert into public.maps_items (empresa, kind, id, data) values ('${A}', 'fields', 'zz-solo', '{"id":"zz-solo","number":"77"}'), ('${B}', 'fields', 'zz-alheio', '{"id":"zz-alheio","number":"88"}') on conflict do nothing; select 1`);
  check('solo: sem o plugin nem o ADM envia', /SOLO_ACESSO/.test((await soil(adm, 'zz-solo')).j?.message));
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'solo', ativo: true });
  check('solo: operador não envia', /SOLO_ACESSO/.test((await soil(tec, 'zz-solo')).j?.message));
  check('solo: sem talhão não salva', /SOLO_TALHAO/.test((await soil(adm, 'nao-existe')).j?.message) && /SOLO_TALHAO/.test((await soil(adm, null)).j?.message));
  check('solo: talhão de outra empresa não vale', /SOLO_TALHAO/.test((await soil(adm, 'zz-alheio')).j?.message));
  check('solo: o que falhou não deixou resto', (await list(adm, 'solo_laudos')) === 0);
  const laudo = (await soil(adm, 'zz-solo')).j;
  check('solo: ADM salva', typeof laudo === 'string', laudo);
  const sees = async (t) => (await Promise.all(['solo_laudos', 'solo_arquivos', 'solo_amostras'].map((x) => list(t, x)))).join();
  check('solo: ADM vê tudo', (await sees(adm)) === '1,1,1');
  check('solo: editor vê o laudo e o PDF, como o ADM', (await sees(ed)) === '1,1,1', await sees(ed));
  check('solo: operador só vê o resultado', (await sees(tec)) === '0,0,1', await sees(tec));
  check('solo: outra empresa não vê nada', (await sees(admB)) === '0,0,0', await sees(admB));
  check('solo: gravar direto na tabela é recusado', (await req('/rest/v1/solo_amostras', { t: adm, method: 'POST', body: { laudo, empresa: A, campo: 'x', data: '2026-01-01', de: 0, ate: 20, valores: {} } })).s >= 400);
  const amostra = (await req('/rest/v1/solo_amostras?select=id', { t: adm })).j[0].id;
  check('solo: operador não troca o talhão', /SOLO_ACESSO/.test((await call(tec, 'solo_vincular', { p_amostra: amostra, p_campo: 'zz-solo' })).j?.message));
  // acompanhamento de serviço: ADM e Escritório programam, o operador executa, todos da empresa veem
  {
    await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'servico', ativo: true });
    const lote = 'zz-lote', sv = crypto.randomUUID(), geo = { type: 'Polygon', coordinates: [[[-55, -12], [-55.002, -12], [-55.002, -12.002], [-55, -12]]] };
    await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'fields', id: lote, data: { id: lote, number: '99', geometry: geo } } });
    const plano = (t) => rpc('servico_programar', t, { p: { id: sv, campo: lote, safra: 's1', tipo: 'pulverizacao', largura: 24 } });
    check('serviço: operador e visitante não programam', (await plano(tec)).s >= 400 && (await plano(vis)).s >= 400);
    check('serviço: no Cronograma a chefia assiste, e o Escritório programa', (await plano(adm)).s >= 400 && (await plano(ed)).s < 300);
    // versão antiga manda apagar: com histórico, o servidor guarda arquivado; sem nada, apaga
    const apaga = async (id) => { await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'fields', id, data: {}, deleted: true }, prefer: 'resolution=merge-duplicates' }); await req(`/rest/v1/maps_items?kind=eq.fields&id=eq.${id}`, { t: ed, method: 'PATCH', body: { deleted: true, data: {} } }); return (await req(`/rest/v1/maps_items?select=deleted,data&kind=eq.fields&id=eq.${id}`, { t: ed })).j[0]; };
    await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'fields', id: 'zz-vazio', data: { id: 'zz-vazio', number: '98', geometry: geo } } });
    const kept = await apaga(lote), sumiu = await apaga('zz-vazio');
    check('talhão com serviço não some: vai para Arquivados', kept.deleted === false && !!kept.data.arquivado && kept.data.number === '99' && kept.data.geometry.type === 'Polygon', JSON.stringify(kept));
    check('talhão sem nada pode ser apagado', sumiu.deleted === true);
    await req(`/rest/v1/maps_items?kind=eq.fields&id=eq.${lote}`, { t: ed, method: 'PATCH', body: { data: { id: lote, number: '99', geometry: geo } } });
    const anda = (t, e) => rpc('servico_enviar', t, { p_id: sv, p_pintura: 'AQID', p_feito: 10, p_estado: e, p_lng: -55, p_lat: -12 });
    check('serviço: operador executa, visitante e outra empresa não', (await anda(tec, 'andando')).j === 'ok' && (await anda(vis, 'andando')).s >= 400 && (await anda(admB, 'andando')).s >= 400);
    const ve = async (t, x) => (await req(`/rest/v1/${x}?select=empresa`, { t })).j.length;
    check('serviço: todos veem a pintura, só ADM e Escritório veem a posição', (await ve(vis, 'servicos_pintura')) === 1 && (await ve(ed, 'servicos_posicao')) === 1 && (await ve(tec, 'servicos_posicao')) === 0 && (await ve(admB, 'servicos')) === 0);
    await anda(tec, 'parado');
    check('serviço: parar tira a posição', (await ve(adm, 'servicos_posicao')) === 0);
    const diz = (t, sim, motivo = null) => rpc('servico_dizer', t, { p_id: sv, p_terminou: sim, p_motivo: motivo }), pe = async () => (await req(`/rest/v1/servicos?select=status,feito,terminou_em,parou_motivo,devolvido&id=eq.${sv}`, { t: ed })).j[0];
    check('parado não é terminado: "continuo depois" guarda o motivo', (await diz(vis, true)).s >= 400 && (await diz(admB, true)).j !== 'ok' && (await diz(tec, false, 'Chuva')).j === 'ok' && (await pe()).parou_motivo === 'Chuva' && (await pe()).terminou_em === null);
    check('"terminei" espera conferência, e o Escritório devolve com a pintura', (await diz(tec, true)).j === 'ok' && !!(await pe()).terminou_em && (await rpc('servico_devolver', tec, { p_id: sv, p_motivo: 'x' })).s >= 400 && (await rpc('servico_devolver', ed, { p_id: sv, p_motivo: 'Falta a beira' })).s < 300 && (await pe()).terminou_em === null && (await pe()).feito === 10 && (await pe()).devolvido === 'Falta a beira', JSON.stringify(await pe()));
    // a pintura nunca some: cada celular na sua folha, serviço excluído volta, e a chave do aparelho entrega sem conta
    const folha = [1, 2, 3].map(() => crypto.randomUUID()), chave = randomBytes(32).toString('hex'), manda = (t, i, p) => rpc('servico_enviar', t, { p_id: sv, p_pintura: p, p_feito: 12, p_estado: 'andando', p_folha: folha[i] });
    const folhas = async () => (await req(`/rest/v1/servicos_pintura?select=pintura&servico=eq.${sv}`, { t: ed })).j.map((x) => x.pintura).sort().join();
    check('pintura: outra folha soma, sem trocar a que havia', (await manda(tec, 0, 'L|AgAA|')).j === 'ok' && (await folhas()) === 'AQID,L|AgAA|', await folhas());
    check('pintura: ninguém escreve na folha do outro', (await manda(adm, 0, 'L|XXXX|')).s < 300 && (await folhas()) === 'AQID,L|AgAA|');
    check('pintura: o nome de quem pintou só o servidor lê', (await req('/rest/v1/servicos_pintura?select=nome', { t: vis })).s >= 400);
    check('chave do aparelho: visitante não registra', (await rpc('servico_chave', vis, { p_chave: chave })).s >= 400 && (await rpc('servico_chave', tec, { p_chave: chave })).s < 300);
    const entrega = (k, p, i = 1) => rpc('servico_entregar', KEY, { p_chave: k, p_id: sv, p_folha: folha[i], p_pintura: p, p_estado: 'andando' });
    check('chave do aparelho: entrega sem ninguém na conta', (await entrega(chave, 'L|BgAA|')).j === 'ok' && (await folhas()).includes('L|BgAA|'));
    check('chave do aparelho: outra chave não entrega, e ninguém lê as chaves', (await entrega('f'.repeat(64), 'L|AAAA|')).s >= 400 && (await req('/rest/v1/entregas?select=*', { t: adm })).s >= 400 && (await req('/rest/v1/servicos_apagados?select=*', { t: adm })).s >= 400);
    // hora, velocidade, foto e risco errado
    const trechos = [[1767000000, 1767003600, 900, 4, 0]], tempos = (t) => rpc('servico_tempos_guardar', t, { p_id: sv, p_folha: folha[0], p_trechos: trechos, p_metros: 4200, p_minutos: 41 }), lidos = async (t) => (await req('/rest/v1/servicos_tempos?select=trechos', { t })).j.length;
    await tempos(tec); await rpc('servico_ritmo', tec, { p_id: sv, p_v: 5.4, p_media: 5, p_metros: 4200, p_minutos: 41 });
    check('hora de cada trecho: a própria pessoa, o Escritório e a chefia leem', (await lidos(ed)) === 1 && (await lidos(adm)) === 1 && (await lidos(tec)) === 1 && (await lidos(vis)) === 0 && (await lidos(admB)) === 0);
    const quem = (await sql(`select id from public.perfis where empresa = '${A}' and login = 'tecnico'`))[0].id, imagem = 'data:image/jpeg;base64,AAAA', foto = (t, ok = true) => rpc('foto_salvar', t, { p_pessoa: quem, p_foto: imagem, p_autorizada: ok });
    check('foto: só Escritório e chefia põem, e visitante não vê', (await foto(tec)).s >= 400 && (await foto(admB)).s >= 400 && (await foto(ed)).s < 300 && (await req('/rest/v1/pessoas_fotos?select=perfil', { t: vis })).j.length === 0 && (await req('/rest/v1/pessoas_fotos?select=perfil', { t: admB })).j.length === 0);
    const corrige = (t) => rpc('pintura_corrigir', t, { p_servico: sv, p_folhas: [{ por: folha[0], pintura: 'L|AA==|', fora: [0] }], p_feito: 5 });
    check('risco errado: não com o trator andando, nem pelo operador', (await corrige(ed)).s >= 400 && (await anda(tec, 'parado')).s < 300 && (await corrige(tec)).s >= 400 && (await corrige(admB)).s >= 400);
    check('risco errado: sai, fica guardado, e volta', (await corrige(ed)).s < 300 && !(await folhas()).includes('L|AgAA|') && (await req('/rest/v1/pinturas_originais?select=pintura', { t: ed })).s >= 400 && (await rpc('pintura_original', ed, { p_servico: sv })).s < 300 && (await folhas()).includes('L|AgAA|'), await folhas());
    check('suporte: recebe o relatório, e só ele lê', (await rpc('relato_mandar', tec, { p_servico: sv, p_texto: 'x' })).s >= 400 && (await rpc('relato_mandar', ed, { p_servico: sv, p_texto: 'Faixa sem pintar' })).s < 300 && (await req(`/rest/v1/suporte_relatos?empresa=eq.${A}&select=titulo`, { t: sup })).j.length === 1 && (await req('/rest/v1/suporte_relatos?select=titulo', { t: adm })).j.length === 0);
    // ocorrência
    const oc = crypto.randomUUID(), abre = (t, k, x = {}) => rpc('ocorrencia_abrir', t, { p_id: k, p: { motivo: 'pneu', seria: false, parado: true, maquina: null, servico: sv, texto: null, em: new Date().toISOString(), ...x } }), oque = async (t) => (await req('/rest/v1/ocorrencias?select=id,fim_em', { t })).j;
    check('ocorrência: operador abre, chefia e Escritório veem, outra empresa e visitante não', (await abre(tec, oc)).s < 300 && (await abre(vis, crypto.randomUUID())).s >= 400 && (await oque(ed)).length === 1 && (await oque(adm)).length === 1 && (await oque(admB)).length === 0 && (await oque(vis)).length === 0, await oque(ed));
    check('ocorrência: quem abriu encerra', (await rpc('ocorrencia_fechar', tec, { p_id: oc, p_em: new Date().toISOString(), p_nota: null })).s < 300 && !!(await oque(ed))[0].fim_em);
    const grave = crypto.randomUUID(); await abre(tec, grave, { motivo: 'acidente' });
    check('acidente: o operador não encerra, o Escritório encerra e a chefia é avisada', (await rpc('ocorrencia_fechar', tec, { p_id: grave, p_nota: null })).s >= 400 && (await rpc('ocorrencia_fechar', ed, { p_id: grave, p_nota: 'Foi socorrido' })).s < 300 && !!(await oque(adm)).find((x) => x.id === grave).fim_em && (await req('/rest/v1/avisos?select=id&titulo=eq.Acidente encerrado', { t: adm })).j.length === 1, await oque(adm));
    check('telefone: cada um o seu, e o operador liga para a chefia', (await rpc('telefone_salvar', tec, { p_pessoa: quem, p_telefone: '19900000000' })).s < 300 && (await rpc('telefone_salvar', admB, { p_pessoa: quem, p_telefone: '19911111111' })).s >= 400 && Array.isArray((await rpc('telefones_da_chefia', tec)).j));
    const novas = await rpc('novidades', KEY, { p_chave: chave, p_desde: new Date(Date.now() - 36e5).toISOString() });
    check('serviço novo com o aplicativo fechado: só com a chave do aparelho', Array.isArray(novas.j.novos) && !!novas.j.agora && (await rpc('novidades', KEY, { p_chave: 'f'.repeat(64), p_desde: null })).s >= 400, novas.j);
    await manda(tec, 0, 'L|AgAA|');
    await rpc('servico_excluir', ed, { p_id: sv });
    check('excluído com o celular sem sinal: a pintura volta inteira', (await manda(tec, 2, 'L|CgAA|')).j === 'feito' && (await folhas()) === 'AQID,L|AgAA|,L|BgAA|,L|CgAA|', await folhas());
    await rpc('servico_excluir', ed, { p_id: sv });
  }

  // linhas de plantio, ruas, mudas, falhas, horário e número oficial
  {
    const novo = () => crypto.randomUUID(), le = async (t, x) => { const y = await req(`/rest/v1/${x}`, { t }); return Array.isArray(y.j) ? y.j : []; }, F = `lin${tag}`, item = (id, x = {}) => ({ empresa: A, kind: 'rows', id, data: { id, o: [-55, -12], dist: 3.6, pes: 0.7, angulo: 4, l: [{ n: 1, p: 'AAAA' }, { n: 2, p: 'AAAA' }], ...x } }), grava = (t, b) => req('/rest/v1/maps_plugin_items', { t, method: 'POST', body: b });
    const ligados = await sql(`select plugin, status from public.plugins where empresa = '${A}'`);
    await sql(`insert into public.plugins (empresa, plugin, status) values ('${A}', 'servico', 'ativo'), ('${A}', 'ordens', 'ativo'), ('${A}', 'pecuaria', 'ativo'), ('${A}', 'trajeto', 'ativo') on conflict (empresa, plugin) do update set status = 'ativo'; insert into public.maps_items (empresa, kind, id, data) values ('${A}', 'farms', '${F}', '{"id":"${F}","name":"Fz"}'), ('${A}', 'fields', '${F}t', '{"id":"${F}t","number":"L1","farmId":"${F}"}') on conflict do nothing`);
    check('linhas: o Escritório salva, o operador só lê, outra empresa nada', (await grava(ed, item(`${F}t`))).s < 300 && (await grava(tec, item(`${F}x`))).s >= 400 && (await le(tec, `maps_plugin_items?select=id&kind=eq.rows&id=eq.${F}t`)).length === 1 && (await le(edB, `maps_plugin_items?select=id&id=eq.${F}t`)).length === 0);
    const [T, V, R, O] = [novo(), novo(), novo(), novo()], eu = (await sql(`select id, nome from public.perfis where id = '${JSON.parse(Buffer.from(tec.split('.')[1], 'base64url').toString()).sub}'`))[0];
    const sv = (i, nome, bracal, op = `'${eu.id}'`) => `('${i}', '${A}', '${F}t', 's1', '${bracal ? 'outro' : 'pulverizacao'}', '${nome}', 3, (now() at time zone 'America/Sao_Paulo')::date, 'andando', ${bracal ? 'true' : 'null'}, ${op}, now(), now(), now())`;
    await sql(`insert into public.servicos (id, empresa, campo, safra, tipo, nome, largura, dia, status, bracal, operador, criado_em, mudou_em, inicio_em) values ${sv(T, 'Pulverização', false)}, ${sv(V, 'Contar falhas', true)}, ${sv(R, 'Replantio', true)}; insert into public.ordens (id, empresa, numero, campo, tipo, data, inicio, fim, funcionario_nome, aberta) values ('${O}', '${A}', 'zz${tag}', '${F}t', 'Plantio', (now() at time zone 'America/Sao_Paulo')::date, '07:00', '11:00', 'x', true)`);
    const rua = (t, b) => rpc('ruas_corrigir', t, { p_servico: T, ...b });
    check('ruas: o operador só confirma onde está; quem corrige é o Escritório', (await rua(tec, { p_marcas: { 3: true }, p_desvios: { a: 1 }, p_feito: 99 })).s < 300 && (await rua(ed, { p_marcas: { 4: false }, p_feito: 40 })).s < 300 && (await rua(edB, { p_marcas: { 5: true } })).s >= 400 && (await rua(vis, { p_desvios: { b: 1 } })).s >= 400);
    const r = (await le(ed, `servicos_ruas?select=marcas,desvios&servico=eq.${T}`))[0]; check('ruas: ficou só o que cada um podia', JSON.stringify(r) === '{"marcas":{"4":false},"desvios":{"a":1}}', r);
    check('mudas: a chefia e o Escritório informam, o operador não', (await rpc('mudas_informar', tec, { p_ordem: O, p_quantidade: 9 })).s >= 400 && (await rpc('mudas_informar', edB, { p_ordem: O, p_quantidade: 9 })).s >= 400 && (await rpc('mudas_informar', ed, { p_ordem: O, p_quantidade: 30000 })).s < 300 && (await le(ed, `mudas?select=quantidade&ordem=eq.${O}`))[0]?.quantidade === 30000);
    const em = (m) => new Date(Date.now() - 36e5 + m * 6e4).toISOString(), manda = (t, s, ops) => rpc('falhas_gravar', t, { p_servico: s, p_ops: ops }), ids = Array.from({ length: 300 }, novo), dia = ids.map((id, i) => ({ t: 'falha', id, l: 1 + (i % 2), lng: -55, lat: -12, em: em(i / 10) }));
    const vezes = await Promise.all([manda(tec, V, dia), manda(tec, V, dia)]), conta = async (w = '') => (await sql(`select count(*)::int n from public.falhas where empresa = '${A}' ${w}`))[0].n;
    check('falhas: 300 marcadas sem sinal chegam uma vez só', vezes.every((x) => x.s < 300) && (await conta()) === 300, [vezes.map((x) => x.s), await conta()]);
    check('falhas: visitante e outra empresa não gravam, e outra empresa não vê', (await manda(vis, V, dia.slice(0, 1))).s >= 400 && (await manda(edB, V, dia.slice(0, 1))).s >= 400 && (await le(edB, 'falhas?select=id')).length === 0 && (await le(ed, 'falhas?select=id&limit=5')).length === 5);
    check('replantio: vira plantada, e desfazer volta', (await manda(tec, R, [{ t: 'planta', id: ids[0], em: em(50) }, { t: 'planta', id: ids[1], em: em(51) }, { t: 'desplanta', id: ids[1] }])).s < 300 && (await conta('and plantada_em is not null')) === 1);
    check('falhas: ninguém grava direto na tabela', (await req('/rest/v1/falhas', { t: ed, method: 'POST', body: { id: novo(), empresa: A, campo: `${F}t`, linha: 1, lng: 0, lat: 0, contada_em: em(0) } })).s >= 400 && (await req(`/rest/v1/falhas_linhas?servico=eq.${V}`, { t: ed, method: 'DELETE' })).s >= 400);
    // horário da propriedade, só no Cronograma
    const jeito = (await sql(`select jeito from public.empresas where codigo = '${A}'`))[0].jeito, H = { dias: [1, 2, 3, 4, 5], inicio: '07:00', almoco: '11:00', volta: '12:30', saida: '17:00', tolerancia: 20 };
    await sql(`update public.empresas set jeito = 'cronograma' where codigo = '${A}'; select 1`);
    const nomes = (await sql(`select proargnames n from pg_proc where proname = 'horario_salvar'`))[0].n, monta = (h) => Object.fromEntries((Array.isArray(nomes) ? nomes : String(nomes).replace(/[{}]/g, '').split(',')).map((k, i) => [k, i ? h : F])), salva = (t, h = H) => rpc('horario_salvar', t, monta(h));
    check('horário: Escritório configura; operador, outra empresa e horário errado não', (await salva(tec)).s >= 400 && (await salva(ed, { ...H, saida: '06:00' })).s >= 400 && (await salva(ed)).s < 300 && (await le(tec, 'horarios?select=fazenda')).length === 1 && (await le(edB, 'horarios?select=fazenda')).length === 0);
    await sql(`update public.empresas set jeito = 'lista' where codigo = '${A}'; select 1`); check('horário: na Lista nada disso existe', (await salva(ed)).s >= 400 && (await le(tec, 'horarios?select=fazenda')).length === 0);
    await sql(`update public.empresas set jeito = '${jeito}' where codigo = '${A}'; select 1`);
    // número oficial do gado
    const boi = (n, oficial) => req('/rest/v1/animais', { t: ed, method: 'POST', body: { id: novo(), curral: `bc${tag}`, numero: n, especie: 'bovino', sexo: 'F', oficial } });
    await sql(`insert into public.maps_items (empresa, kind, id, data) values ('${A}', 'farms', 'bc${tag}', '{"id":"bc${tag}","name":"C","tipo":"curral"}')`);
    const b1 = await boi('901', '076 9999-0001'), b2 = await boi('902', '07699990001'); check('número oficial: não repete, e diz de quem é', b1.s < 300 && b2.s >= 400 && /PEC_OFICIAL\|901/.test(JSON.stringify(b2.j)), [b1.s, b2]);
    await sql(`delete from public.animais where empresa = '${A}' and numero in ('901', '902'); delete from public.falhas where empresa = '${A}'; delete from public.servicos where id in ('${T}', '${V}', '${R}'); delete from public.ordens where id = '${O}'; delete from public.horarios where empresa = '${A}'; delete from public.maps_plugin_items where empresa = '${A}' and kind = 'rows'; delete from public.maps_items where empresa = '${A}' and id in ('${F}', '${F}t', 'bc${tag}');
      -- os plugins voltam a como estavam, para os testes seguintes
      delete from public.plugins where empresa = '${A}'${ligados.length ? `; insert into public.plugins (empresa, plugin, status) values ${ligados.map((x) => `('${A}', '${x.plugin}', '${x.status}')`).join(', ')}` : ''}`);
  }

  // ordens de serviço e estoque: o Escritório lança, a chefia assiste, os dois veem salário e custo, e o operador só vê a ordem
  const quem = crypto.randomUUID(), veneno = crypto.randomUUID(), os1 = crypto.randomUUID();
  const pessoa = (t) => req('/rest/v1/ordens_funcionarios', { t, method: 'POST', body: { id: quem, nome: 'Zz Tratorista' } });
  check('OS: sem o plugin ninguém cadastra', (await pessoa(adm)).s >= 400);
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'estoque', ativo: true });
  const par = (await req(`/rest/v1/plugins?empresa=eq.${A}&plugin=in.(ordens,estoque)&select=status`, { t: sup })).j;
  check('OS: ativar o Estoque ativa a Ordem de serviço', par.length === 2 && par.every((p) => p.status === 'ativo'), par);
  check('OS: operador não cadastra, Escritório sim', (await pessoa(tec)).s >= 400 && (await pessoa(ed)).s === 201);
  const paga = (t) => req('/rest/v1/ordens_salarios', { t, method: 'POST', body: { funcionario: quem, mensal: 2200, horas: 220 } });
  check('OS: salário é da chefia e do Escritório, e o operador não lê de jeito nenhum', (await paga(tec)).s >= 400 && (await paga(admB)).s >= 400 && (await paga(adm)).s === 201 && (await req('/rest/v1/ordens_salarios?select=mensal', { t: ed })).j.length === 1 && (await Promise.all([tec, vis, admB].map((t) => req('/rest/v1/ordens_salarios?select=mensal', { t })))).every((x) => x.j.length === 0) && (await req('/rest/v1/ordens_funcionarios?select=*,ordens_salarios(mensal)', { t: tec })).j.length === 0);
  await req('/rest/v1/estoque_itens', { t: ed, method: 'POST', body: { id: veneno, nome: 'Zz Herbicida', categoria: 'Herbicida', unidade: 'L' } });
  check('OS: entrada no estoque', (await call(ed, 'estoque_mover', { p_id: crypto.randomUUID(), p_item: veneno, p_tipo: 'entrada', p_quantidade: 100, p_valor: 20, p_data: '2026-02-01' })).s < 300);
  const saldo = async () => +(await req(`/rest/v1/estoque_itens?id=eq.${veneno}&select=saldo`, { t: adm })).j[0].saldo;
  const lanca = (t, id = os1, extra = {}, editar = false) => call(t, 'ordem_salvar', { p_id: id, p_editar: editar, p: { campo: 'zz-solo', safra: 'zz-s1', tipo: 'Pulverização', data: '2026-02-01', inicio: '07:00', fim: '11:00', area: 10, funcionario: quem, produtos: [{ item: veneno, quantidade: 30 }], ...extra } });
  const nova = await lanca(ed);
  check('OS: Escritório lança, recebe o número e o estoque desconta', /^\d{6}$/.test(nova.j) && (await saldo()) === 70, nova);
  check('OS: reenviar não duplica nem desconta de novo', (await lanca(ed)).j === nova.j && (await saldo()) === 70);
  check('OS: operador, visitante, chefia no Cronograma e outra empresa não lançam', (await lanca(adm, crypto.randomUUID())).s >= 400 && (await lanca(tec, crypto.randomUUID())).s >= 400 && (await lanca(vis, crypto.randomUUID())).s >= 400 && (await lanca(admB, crypto.randomUUID())).s >= 400);
  check('OS: falta de estoque e pulverização sem produto são recusadas', (await lanca(ed, crypto.randomUUID(), { produtos: [{ item: veneno, quantidade: 71 }] })).s >= 400 && (await lanca(ed, crypto.randomUUID(), { produtos: [] })).s >= 400 && (await saldo()) === 70);
  check('OS: talhão de outra empresa não vale', (await lanca(ed, crypto.randomUUID(), { campo: 'zz-alheio' })).s >= 400);
  const ve = async (t, tabela) => { const { j } = await req(`/rest/v1/${tabela}?select=*`, { t }); return Array.isArray(j) ? j : []; };
  const custo = (await ve(adm, 'ordens_custos'))[0];
  check('OS: custo certo para o ADM', +custo?.mao_obra === 40 && +custo?.produtos === 600, custo);
  check('OS: operador vê a ordem sem o custo, e o Escritório com ele', (await ve(tec, 'ordens')).length === 1 && !(await ve(tec, 'ordens_custos')).length && (await ve(ed, 'ordens_custos')).length === 1);
  check('OS: visitante e outra empresa não veem nada', !(await ve(vis, 'ordens')).length && !(await ve(admB, 'ordens')).length && !(await ve(admB, 'estoque_itens')).length);
  {
  const acha = async (t, x) => { const { j } = await call(t, 'defensivo_buscar', { p_texto: x }); return Array.isArray(j) ? j : []; }, lista = await acha(ed, 'glifosato nortox');
  check('defensivo: o Escritório acha na lista oficial, pelo nome e pelo registro', lista.length > 0 && lista.every((x) => /glifosato/i.test(x.ingrediente)) && (await acha(ed, lista[0].registro))[0]?.registro === lista[0].registro, lista.slice(0, 2));
  check('defensivo: operador e visitante não consultam, e ninguém baixa a lista inteira', !(await acha(tec, 'glifosato')).length && !(await acha(vis, 'glifosato')).length && (await req('/rest/v1/defensivos?select=registro', { t: ed })).s >= 400);
  const def = crypto.randomUUID(), compra = crypto.randomUUID(), nota = { lote: 'A-1', validade: '2029-10-31', nota: '148', fornecedor: 'Zz Agro', receita: '', agronomo: '', receita_em: null }, entra = (t, id) => call(t, 'estoque_entrada', { p_id: id, p_item: def, p_quantidade: 20, p_valor: 30, p_data: '2026-02-01', p_observacao: '', p_lote: nota });
  await req('/rest/v1/estoque_itens', { t: ed, method: 'POST', body: { id: def, nome: 'Zz Fungicida', categoria: 'Fungicida', unidade: 'L', ficha: { registro: '1', ingrediente: 'x', fecha: 48 } } });
  check('lote: só o Escritório dá entrada, e cada um vê só o da sua fazenda', (await entra(tec, compra)).s >= 400 && (await entra(admB, compra)).s >= 400 && (await entra(ed, compra)).s < 300 && (await ve(ed, 'estoque_lotes')).some((l) => l.id === compra && +l.saldo === 20 && l.nota === '148') && !(await ve(tec, 'estoque_lotes')).length && !(await ve(vis, 'estoque_lotes')).length && !(await ve(admB, 'estoque_lotes')).length);
  const conta = (q) => call(ed, 'estoque_mover', { p_id: crypto.randomUUID(), p_item: def, p_tipo: 'ajuste', p_quantidade: q, p_valor: null, p_data: '2026-02-01', p_observacao: 'contagem' }), sobe = await conta(25);
  check('lote: ninguém aumenta o defensivo na mão', /ESTOQUE_SOBE/.test(JSON.stringify(sobe.j)) && (await conta(18)).s < 300, sobe);
  check('lote: diminuir à mão fica sinalizado, com o motivo', (await req(`/rest/v1/auditoria?empresa=eq.${A}&tipo=eq.sinalizado&select=alvo`, { t: adm })).j.some((x) => /Zz Fungicida diminuído à mão, de 20 para 18 L. Motivo: contagem/.test(x.alvo)));
  check('lote: completar a receita depois não muda a quantidade', (await call(ed, 'estoque_lote_editar', { p_id: compra, p_lote: { ...nota, receita: 'RA 5' } })).s < 300 && (await ve(ed, 'estoque_lotes')).some((l) => l.id === compra && l.receita === 'RA 5' && +l.quantidade === 20));
  check('talhão fechado: ninguém grava direto', (await req('/rest/v1/talhoes_fechados', { t: ed, method: 'POST', body: { id: crypto.randomUUID(), empresa: A, campo: 'zz-solo', desde: new Date().toISOString(), ate: new Date().toISOString() } })).s >= 400 && (await req('/rest/v1/talhoes_fechados?select=campo', { t: vis })).s === 200);
  }
  const informa = (t, valor) => call(t, 'salario_informar', { p_funcionario: quem, p_mensal: valor, p_horas: 220 });
  check('OS: Escritório informa o salário; operador não', (await informa(ed, 3131)).s < 300 && +(await ve(ed, 'ordens_salarios'))[0]?.mensal === 3131 && (await informa(tec, 1)).s >= 400);
  const trator = crypto.randomUUID(), os2 = crypto.randomUUID(), gradear = (extra, editar) => lanca(ed, os2, { tipo: 'Gradagem', produtos: [], maquina: trator, hor_inicial: 100, hor_final: 104, diesel_gasto: 40, abastecido: 40, diesel_preco: 6, ...extra }, editar);
  await req('/rest/v1/ordens_equipamentos', { t: ed, method: 'POST', body: { id: trator, classe: 'maquina', tipo: 'Trator', nome: 'Zz Trator', consumo: 10, horimetro: 100 } });
  const sinais = async () => (await req(`/rest/v1/auditoria?empresa=eq.${A}&tipo=eq.sinalizado&alvo=like.Sinalizado:%20OS*&select=alvo&order=id`, { t: adm })).j;
  await gradear({}, false);
  const limpo = (await sinais()).length;
  await gradear({ abastecido: 15 }, true);
  const acusou = await sinais();
  check('OS: litros a menos ficam sinalizados na auditoria', limpo === 0 && acusou.length === 2 && /abaixo do calculado de 40 L/.test(acusou[0].alvo), acusou);
  await call(adm, 'ordem_excluir', { p_id: os2 });
  check('OS: excluir fica sinalizado, com o que ela tinha', (await sinais()).length === 3 && (await req(`/rest/v1/auditoria?empresa=eq.${A}&tipo=eq.excluiu&alvo=like.OS*&select=antes`, { t: adm })).j[0]?.antes?.abastecido === '15');
  check('OS: corrigir acerta o estoque', (await lanca(ed, os1, { produtos: [{ item: veneno, quantidade: 50 }] }, true)).j === nova.j && (await saldo()) === 50);
  const pede = (t, m) => call(t, 'ordem_pedir_exclusao', { p_id: os1, p_motivo: m }), decide = (t, sim) => call(t, 'ordem_decidir_exclusao', { p_id: os1, p_sim: sim });
  check('OS: do histórico, o Escritório só pede para apagar', (await call(ed, 'ordem_excluir', { p_id: os1 })).s >= 400 && (await pede(tec, 'x')).s >= 400 && (await pede(ed, 'Lancei errado')).s < 300 && (await decide(ed, true)).s >= 400 && (await decide(admB, true), (await saldo()) !== 100));
  check('OS: o ADM autoriza, e devolve ao estoque', (await decide(adm, true)).s < 300 && (await saldo()) === 100);
  const os9 = crypto.randomUUID(), fecha = (t, p) => call(t, 'ordem_fechar', { p_id: os9, p }), dia = new Date().toISOString().slice(0, 10), ver = async () => (await req(`/rest/v1/ordens?select=aberta,horas,data_final&id=eq.${os9}`, { t: adm })).j[0];
  await lanca(ed, os9, { etapa: 'aberta', tipo: 'Gradagem', produtos: [], maquina: null, hor_inicial: null, hor_final: null });
  check('OS em duas etapas: abre sem horas', (await ver())?.aberta === true && (await ver()).horas === null, await ver());
  const amanha = new Date(Date.now() + 864e5).toISOString().slice(0, 10), passa = (t, d, m = null) => call(t, 'ordem_passar', { p_id: os9, p_dia: d, p_motivo: m }), quando = async () => (await req(`/rest/v1/ordens?select=data,mudancas,numero&id=eq.${os9}`, { t: adm })).j[0], era = await quando();
  check('OS passa de dia inteira, com o motivo', (await passa(tec, amanha)).s >= 400 && (await passa(edB, amanha)).s >= 400 && (await passa(ed, '2020-01-01')).s >= 400 && (await passa(ed, amanha, 'Chuva')).s < 300 && (await quando()).data === amanha && (await quando()).numero === era.numero && (await quando()).mudancas[0].motivo === 'Chuva' && (await quando()).mudancas[0].de === era.data, JSON.stringify(await quando()));
  check('OS em duas etapas: não fecha sem horas nem no futuro', /OS_HORAS/.test((await fecha(ed, { data_final: dia })).j.message) && /OS_FINAL/.test((await fecha(ed, { data_final: '2099-01-01', horas: 3 })).j.message));
  await fecha(ed, { data_final: dia, horas: 3 });
  check('OS em duas etapas: fecha com data e horas', (await ver()).aberta === false && +(await ver()).horas === 3 && (await ver()).data_final === dia, await ver());
  // relatório com chave: sem login se confere, e só quem emitiu sela
  const emite = (t, ids = [os9]) => call(t, 'relatorio_emitir', { p_ids: ids, p_filtros: 'Período: todas as datas', p_custos: true }), sela = (t, c, h = 'a'.repeat(64)) => call(t, 'relatorio_selar', { p_codigo: c, p_arquivo: h }), confere = async (c) => (await rpc('verificar_selo', undefined, { p_codigo: c })).j;
  const rel = (await emite(adm)).j?.codigo;
  check('relatório: só ADM e Escritório emitem, e só da própria empresa', !!rel && (await emite(tec)).s >= 400 && (await emite(admB)).s >= 400 && (await emite(adm, [os9, crypto.randomUUID()])).s >= 400);
  check('relatório: a chave só vale com o arquivo, gravado uma vez por quem emitiu', !(await confere(rel)) && (await sela(ed, rel)).j === false && (await sela(adm, rel)).j === true && (await sela(adm, rel, 'b'.repeat(64))).j === false);
  const doc = await confere(rel);
  check('relatório: qualquer pessoa confere pela chave', doc?.tipo === 'relatorio' && doc.qtd === 1 && doc.integro === true && doc.arquivo === 'a'.repeat(64) && !(await confere('AAAA-BBBB-CCCC-DDDD')), doc);
  await call(adm, 'ordem_excluir', { p_id: os9 });
  check('avisos: ninguém lê os celulares, e só o servidor envia', (await req('/rest/v1/aparelhos_aviso?select=*', { t: adm })).s >= 400 && (await call(adm, 'servico_avisar', { p_id: os9 })).s >= 400);
  const col = crypto.randomUUID(), entra = (t, x = {}) => call(t, 'colheita_lancar', { p_id: col, p: { campo: 'zz-solo', safra: 'zz-s1', cultura: 'soja', quantidade: 120, unidade: 'sc', area: 2, data: dia, ...x } }), silo = async (t) => (await req('/rest/v1/colheitas?select=id,quantidade', { t })).j?.length;
  check('colheita: ADM e operador não dão entrada', (await entra(adm)).s >= 400 && (await entra(tec)).s >= 400 && (await silo(adm)) === 0);
  await entra(ed);
  check('colheita: Escritório dá entrada e o ADM vê', (await silo(adm)) === 1 && (await silo(ed)) === 1 && !(await silo(tec)) && !(await silo(admB)));
  const tonel = (t, m = 'GET', body) => req('/rest/v1/toneis?select=id,entrou,saiu', { t, method: m, body }), novo = { nome: 'Diesel', tipo: 'combustivel', capacidade: 5000 };
  check('tonéis: sem o plugin ninguém cria', (await tonel(ed, 'POST', novo)).s >= 400);
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'toneis', ativo: true });
  check('tonéis: só o Escritório cria', (await tonel(ed, 'POST', novo)).s === 201 && (await tonel(adm, 'POST', novo)).s >= 400);
  const tk = (await tonel(ed)).j[0].id, mover = (t, tipo, kg, x = {}) => call(t, 'tonel_mover', { p_id: crypto.randomUUID(), p_tonel: tk, p_tipo: tipo, p_quilos: kg, p_data: new Date().toISOString().slice(0, 10), ...(tipo === 'entrada' ? { p_preco: 6 } : { p_observacao: 'Acerto', p_maquina: trator }), ...x });
  check('tonéis: entrada e saída', (await mover(ed, 'entrada', 3000)).s < 300 && (await mover(ed, 'saida', 1000)).s < 300 && (await mover(ed, 'saida', 9000)).s >= 400 && (await mover(adm, 'entrada', 1)).s >= 400);
  check('tonéis: o ADM vê os totais, outra empresa não', (await tonel(adm)).j[0]?.entrou === 3000 && (await tonel(adm)).j[0]?.saiu === 1000 && (await tonel(admB)).j.length === 0);
  const oper = (await req('/rest/v1/perfis?select=id&login=eq.tecnico', { t: adm })).j[0].id, libera = (l) => req(`/rest/v1/toneis?id=eq.${tk}`, { t: ed, method: 'PATCH', body: { liberados: l, minimo: 500 } });
  check('tonéis: operador só dá saída no liberado', (await mover(tec, 'saida', 10)).s >= 400 && (await libera([oper])).s < 300 && (await tonel(tec)).j.length === 1 && (await mover(tec, 'saida', 1600)).s < 300 && (await mover(tec, 'entrada', 5)).s >= 400 && (await tonel(admB)).j.length === 0);
  check('diesel: entrada sem preço e saída de operador sem frota são barradas', (await mover(ed, 'entrada', 10, { p_preco: null })).s >= 400 && (await mover(tec, 'saida', 10, { p_maquina: null })).s >= 400 && (await mover(tec, 'saida', 10, { p_maquina: crypto.randomUUID() })).s >= 400);
  const olha = async (t, x) => (await req(`/rest/v1/${x}?select=empresa`, { t })).j?.length;
  check('diesel: operador vê a frota, mas não vê preço', (await call(tec, 'frotas')).j.length > 0 && (await call(admB, 'frotas')).j.length === 0 && (await olha(tec, 'tonel_custos')) === 0 && (await olha(tec, 'tonel_precos')) === 0 && (await olha(adm, 'tonel_precos')) === 1 && (await olha(admB, 'tonel_custos')) === 0);
  // leite e colheita saem para um armazém cadastrado; a ração, para um lugar da fazenda
  const arm = crypto.randomUUID(), poe = (t, id, nome) => req('/rest/v1/armazens', { t, method: 'POST', body: { id, nome } }), novoTq = async (nome, tipo) => (await tonel(ed, 'POST', { nome, tipo, capacidade: 900, liberados: [oper] })).j[0].id, tl = await novoTq('Zz leite', 'leite'), tr = await novoTq('Zz racao', 'beneficiamento');
  const move = (t, k, tipo, x = {}) => call(t, 'tonel_mover', { p_id: crypto.randomUUID(), p_tonel: k, p_tipo: tipo, p_quilos: tipo === 'entrada' ? 100 : 5, p_data: new Date().toISOString().slice(0, 10), ...x });
  await move(ed, tl, 'entrada'); await move(ed, tr, 'entrada');
  check('armazém: só o Escritório cadastra', (await poe(ed, arm, 'Zz Coop')).s < 300 && (await poe(adm, crypto.randomUUID(), 'Zz A')).s >= 400 && (await poe(tec, crypto.randomUUID(), 'Zz B')).s >= 400 && (await olha(tec, 'armazens')) === 1 && (await olha(admB, 'armazens')) === 0);
  check('leite: só sai para armazém cadastrado', (await move(tec, tl, 'saida')).s >= 400 && (await move(tec, tl, 'saida', { p_armazem: crypto.randomUUID() })).s >= 400 && (await move(tec, tl, 'saida', { p_armazem: arm })).s < 300);
  check('ração: precisa do destino', (await move(tec, tr, 'saida')).s >= 400 && (await move(tec, tr, 'saida', { p_destino: 'Zz curral' })).s < 300);
  check('operador: sem autorização não dá entrada', (await move(tec, tl, 'entrada')).s >= 400);
  for (const k of [tl, tr]) await req(`/rest/v1/toneis?id=eq.${k}`, { t: ed, method: 'PATCH', body: { entram: [oper] } });
  check('operador autorizado dá entrada em leite e ração', (await move(tec, tl, 'entrada')).s < 300 && (await move(tec, tr, 'entrada')).s < 300);
  const origensDe = async (t, k) => (await call(t, 'tonel_origens', { p_tonel: k })), ultimaEntrada = async (k) => (await req(`/rest/v1/tonel_movimentos?select=origem,campo,armazem&tonel=eq.${k}&tipo=eq.entrada&order=criado_em.desc&limit=1`, { t: ed })).j[0];
  check('entrada: a versão nova não grava sem dizer de onde veio', (await move(tec, tr, 'entrada', { p_origem: '' })).s >= 400 && (await move(tec, tr, 'entrada', { p_origem: 'x', p_campo: 'nao-existe' })).s >= 400 && (await move(tec, tr, 'entrada', { p_origem: 'x', p_armazem: crypto.randomUUID() })).s >= 400);
  check('entrada: a empresa cadastrada fica ligada', (await move(tec, tr, 'entrada', { p_origem: 'Zz Coop', p_armazem: arm })).s < 300 && (await ultimaEntrada(tr)).armazem === arm && (await ultimaEntrada(tr)).origem === 'Zz Coop');
  check('entrada: leite não vem de talhão', (await move(tec, tl, 'entrada', { p_origem: 'x', p_campo: 'zz-solo' })).s >= 400);
  check('entrada: só quem dá entrada vê as origens', (await origensDe(tec, tr)).s < 300 && (await origensDe(ed, tr)).j.some((x) => x.id === arm) && (await origensDe(edB, tr)).s >= 400 && (await origensDe(vis, tr)).s >= 400 && (await origensDe(adm, tr)).s >= 400);
  for (const k of [tl, tr]) await req(`/rest/v1/toneis?id=eq.${k}`, { t: ed, method: 'DELETE' });
  // pecuária: só com o plugin; o Escritório cadastra, o operador liberado lança, e só ADM e Escritório veem custo
  const curral = 'zzc' + Date.now().toString(36), bicho = crypto.randomUUID(), novoBicho = (t, id, numero) => req('/rest/v1/animais', { t, method: 'POST', body: { id, curral, numero } });
  await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'farms', id: curral, data: { id: curral, name: 'Zz curral', tipo: 'curral' } } });
  check('pecuária: sem o plugin não cadastra', (await novoBicho(ed, bicho, '1')).s >= 400);
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'pecuaria', ativo: true });
  check('pecuária: só o Escritório cadastra', (await novoBicho(ed, bicho, '1')).s < 300 && (await novoBicho(adm, crypto.randomUUID(), '2')).s >= 400 && (await novoBicho(tec, crypto.randomUUID(), '3')).s >= 400);
  check('pecuária: operador só vê se for liberado', (await olha(tec, 'animais')) === 0 && (await olha(adm, 'animais')) === 1 && (await olha(admB, 'animais')) === 0);
  await req('/rest/v1/pecuaria_equipe', { t: ed, method: 'POST', body: { usuario: oper } });
  const anota = (t, p) => call(t, 'pecuaria_evento', { p_id: crypto.randomUUID(), p: { animal: bicho, data: new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' }), ...p } });
  check('pecuária: liberado lança, mas não dá baixa', (await olha(tec, 'animais')) === 1 && (await anota(tec, { tipo: 'medicacao', texto: 'Zz', carencia: 3 })).s < 300 && (await anota(tec, { tipo: 'baixa', motivo: 'morto' })).s >= 400 && (await anota(adm, { tipo: 'nota', texto: 'x' })).s >= 400);
  check('pecuária: custo é só do ADM e do Escritório', (await call(tec, 'pecuaria_resumo', { p_curral: curral, p_de: '2026-01-01', p_ate: '2030-01-01' })).s >= 400 && (await call(adm, 'pecuaria_resumo', { p_curral: curral, p_de: '2026-01-01', p_ate: '2030-01-01' })).s < 300);
  // giro: o liberado move, e só entre áreas do curral
  for (const id of ['zzga', 'zzgb']) await req('/rest/v1/maps_plugin_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'places', id, data: { id, farmId: curral, type: 'estabulo', name: id, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } } } });
  // o lote nasce com os animais dele, e desfazer volta ao que era
  const lote = crypto.randomUUID(), faz = (t, animais, x = {}) => call(t, 'pecuaria_lote', { p_id: lote, p: { nome: 'Zz lote', especie: 'bovino', curral, cabecas: 0, ...x }, p_animais: animais }), ficha = async () => (await req(`/rest/v1/animais?select=lote,saude,situacao,carencia_ate&id=eq.${bicho}`, { t: ed })).j[0], loteDiz = (p) => call(ed, 'pecuaria_evento', { p_id: crypto.randomUUID(), p: { lote, data: '2026-01-02', ...p } });
  check('pecuária: lote vazio não nasce', (await faz(ed, [])).s >= 400);
  check('pecuária: lote de outra espécie, de outra empresa ou sem permissão não nasce', (await faz(ed, [bicho], { especie: 'ovino' })).s >= 400 && (await faz(edB, [bicho])).s >= 400 && (await faz(tec, [bicho])).s >= 400 && (await faz(adm, [bicho])).s >= 400);
  check('pecuária: lote nasce com o animal', (await faz(ed, [bicho])).s < 300 && (await ficha()).lote === lote);
  check('pecuária: saúde do lote chega ao animal, e desfazer volta', (await loteDiz({ tipo: 'saude', saude: 'tratamento' })).s < 300 && (await ficha()).saude === 'tratamento' && (await call(ed, 'pecuaria_desfazer', { p_id: (await req(`/rest/v1/animais_eventos?select=id&lote=eq.${lote}&tipo=eq.saude`, { t: ed })).j[0].id })).s < 300 && (await ficha()).saude === 'saudavel');
  check('pecuária: a ficha traz o que foi do lote, só para quem pode', (await loteDiz({ tipo: 'nota', texto: 'Zz nota' })).s < 300 && (await call(ed, 'pecuaria_historia', { p_animal: bicho })).j.some((e) => e.texto === 'Zz nota') && !((await call(edB, 'pecuaria_historia', { p_animal: bicho })).j ?? []).length);
  check('pecuária: tirar todos esvazia, e vazio não recebe remédio', (await faz(ed, [])).s < 300 && (await ficha()).lote === null && (await loteDiz({ tipo: 'medicacao', texto: 'Zz', carencia: 5 })).s >= 400);
  const vendeu = crypto.randomUUID();
  check('pecuária: venda por engano volta', (await call(ed, 'pecuaria_evento', { p_id: vendeu, p: { animal: bicho, data: '2026-01-02', tipo: 'baixa', motivo: 'vendido' } })).s < 300 && (await ficha()).situacao === 'vendido' && (await call(ed, 'pecuaria_desfazer', { p_id: vendeu })).s < 300 && (await ficha()).situacao === 'ativo');
  const gira = (t, para, x = {}) => call(t, 'pecuaria_girar', { p_id: crypto.randomUUID(), p_curral: curral, p_de: null, p_para: para, p_animais: [bicho], ...x });
  check('giro: move uma vez, e só para área que existe', (await gira(adm, 'zzga')).s >= 400 && (await gira(tec, 'nao-existe')).s >= 400 && (await gira(tec, 'zzga')).s < 300 && (await gira(tec, 'zzgb')).s >= 400 && (await gira(ed, 'zzgb', { p_de: 'zzga' })).s < 300);
  const baixo = async (t) => (await req('/rest/v1/avisos?select=titulo&titulo=like.Diesel*', { t })).j.length;
  check('diesel baixo: avisa só o ADM, uma vez', (await mover(tec, 'saida', 10)).s < 300 && (await baixo(adm)) === 1 && (await baixo(tec)) === 0 && (await baixo(admB)) === 0);
  // cronograma: guarda sem mandar, e manda tudo de uma vez
  const semana = [1, 2].map(() => crypto.randomUUID()), guarda = (t, id) => call(t, 'ordem_programar', { p_id: id, p_editar: false, p_enviar: false, p_servico: { id: crypto.randomUUID(), tipo: 'outro', largura: 3, operador: oper, equipe: [oper] }, p: { etapa: 'aberta', campo: 'local', local: 'Silo 2', safra: 'zz-s1', tipo: 'Limpeza', data: dia, funcionario: quem, equipe: [], bracal: true, prioridade: 1, produtos: [] } });
  const recebeu = async () => (await req(`/rest/v1/servicos?select=id&ordem=in.(${semana.join()})`, { t: tec })).j.length;
  for (const id of semana) await guarda(ed, id);
  check('cronograma: guardar não manda', (await recebeu()) === 0 && (await guarda(tec, crypto.randomUUID())).s >= 400 && (await call(tec, 'ordens_enviar', { p_ids: semana })).s >= 400);
  check('cronograma: enviar manda tudo, sem duplicar', (await call(ed, 'ordens_enviar', { p_ids: semana })).s < 300 && (await call(ed, 'ordens_enviar', { p_ids: semana })).s < 300 && (await recebeu()) === 2);
  check('cronograma: só o servidor lê os celulares', (await call(adm, 'servicos_avisar', { p_ids: semana })).s >= 400);
  // braçal: o operador pede para finalizar, e só o Escritório fecha ou devolve
  const missao = (await req(`/rest/v1/servicos?select=id&ordem=eq.${semana[0]}`, { t: ed })).j[0].id, estado = async () => (await req(`/rest/v1/servicos?select=status,feito,devolvido&id=eq.${missao}`, { t: ed })).j[0], fim = (t, n) => call(t, 'servico_enviar', { p_id: missao, p_pintura: '', p_feito: n, p_estado: n ? 'parado' : 'andando' });
  await fim(tec, 0);
  check('braçal: aplicativo antigo não inicia sem querer', (await estado()).status === 'programado');
  const diz = (t, x) => call(t, 'servico_enviar', { p_id: missao, p_pintura: x, p_feito: 0, p_estado: 'andando' }), fazendo = async () => (await req(`/rest/v1/servicos?select=status,fazendo&id=eq.${missao}`, { t: ed })).j[0];
  check('braçal: iniciar diz quem está fazendo, sem posição', (await diz(tec, 'inicio')).s < 300 && (await diz(tec, 'inicio')).s < 300 && (await fazendo()).status === 'andando' && (await fazendo()).fazendo.length === 1 && (await fazendo()).fazendo[0].id === oper && !(await req(`/rest/v1/servicos_posicao?select=por&servico=eq.${missao}`, { t: ed })).j.length);
  check('braçal: visitante e outra empresa não iniciam', (await diz(vis, 'inicio')).s >= 400 && (await diz(edB, 'inicio')).j !== 'ok' && (await fazendo()).fazendo.length === 1);
  check('braçal: parar volta para a lista', (await diz(tec, 'pausa')).s < 300 && (await fazendo()).status === 'programado' && (await fazendo()).fazendo === null);
  await diz(tec, 'inicio');
  const chegou = async (t, x) => (await req(`/rest/v1/avisos?select=id&titulo=like.${x}*`, { t })).j.length;
  check('braçal: o pedido de finalizar avisa só o Escritório', (await fim(tec, 100)).s < 300 && (await estado()).feito === 100 && (await chegou(ed, 'Servi')) === 2 && (await chegou(adm, 'Servi')) === 0 && (await chegou(tec, 'Servi')) === 0);
  check('braçal: só o Escritório devolve', (await call(tec, 'servico_devolver', { p_id: missao, p_motivo: 'x' })).s >= 400 && (await call(edB, 'servico_devolver', { p_id: missao, p_motivo: 'x' }), (await estado()).feito === 100) && (await call(ed, 'servico_devolver', { p_id: missao, p_motivo: 'Falta varrer' })).s < 300 && (await estado()).devolvido === 'Falta varrer');
  // saída errada: o operador pede, o Escritório autoriza, e a quantidade volta
  const saida = (await req('/rest/v1/tonel_movimentos?select=id&tipo=eq.saida&quantidade=eq.10', { t: tec })).j[0].id, some = (t) => call(t, 'tonel_pedir_exclusao', { p_id: saida }), aceita = (t) => call(t, 'tonel_decidir_exclusao', { p_id: saida, p_sim: true }), saiu = async () => (await tonel(ed)).j[0].saiu;
  check('tonéis: só quem lançou pede para excluir', (await some(adm)).s >= 400 && (await some(edB)).s >= 400 && (await some(tec)).s < 300 && (await saiu()) === 2610);
  check('tonéis: o Escritório autoriza, e a quantidade volta', (await aceita(tec)).s >= 400 && (await aceita(adm)).s >= 400 && (await aceita(ed)).s < 300 && (await saiu()) === 2600);
  {
  // transferir: a ordem e o que já foi feito passam para outra pessoa
  const zeca = await newcomer(ed, A, 'zzzeca'), zt = await signIn(A, 'zzzeca', S), transfere = (t, para, id = semana[0]) => call(t, 'ordem_transferir', { p_id: id, p_para: para, p_motivo: 'Acidente' }), dono = async (id = semana[0]) => (await req(`/rest/v1/servicos?select=id,operador,status,feito,equipe,largura&ordem=eq.${id}`, { t: ed })).j[0], os = async (id = semana[0]) => (await req(`/rest/v1/ordens?select=funcionario_nome,transferencias&id=eq.${id}`, { t: ed })).j[0], ve = async (t, id) => (await req(`/rest/v1/servicos?select=id&ordem=eq.${id}`, { t })).j.length;
  check('transferir: só Escritório e chefia, e só para operador da empresa', (await transfere(tec, zeca)).s >= 400 && (await transfere(edB, zeca)).s >= 400 && (await transfere(vis, zeca)).s >= 400 && (await transfere(ed, crypto.randomUUID())).s >= 400 && (await transfere(ed, oper)).s >= 400 && (await dono()).operador === oper);
  const foi = await transfere(ed, zeca);
  check('transferir: muda o dono, a equipe e o nome na ordem, com o motivo guardado', foi.s < 300 && (await dono()).operador === zeca && !(await dono()).equipe?.some((e) => e.id === oper) && (await os()).transferencias?.[0]?.motivo === 'Acidente' && (await os()).funcionario_nome.toLowerCase().includes('zeca'), [foi, await dono(), await os()]);
  check('transferir: quem recebeu vê', (await ve(zt, semana[0])) === 1);
  // com pintura: o que o primeiro pintou continua, e o celular dele sem sinal ainda entrega
  const lugar = 'zz-passa', pint = crypto.randomUUID();
  await req('/rest/v1/maps_items', { t: ed, method: 'POST', body: { empresa: A, kind: 'fields', id: lugar, data: { id: lugar, number: '98', geometry: { type: 'Polygon', coordinates: [[[-55, -12], [-55.002, -12], [-55.002, -12.002], [-55, -12]]] } } } });
  const monta = await call(ed, 'ordem_programar', { p_id: pint, p_editar: false, p_enviar: true, p_servico: { id: crypto.randomUUID(), tipo: 'preparo', largura: 3, operador: oper }, p: { etapa: 'aberta', campo: lugar, safra: 'zz-s1', tipo: 'Gradagem', data: dia, funcionario: quem, bracal: true, prioridade: 1, produtos: [] } }), sp = (await dono(pint))?.id;
  if (sp) {
    await sql(`update public.servicos set bracal = false, largura = 3 where id = '${sp}'; select 1`);
    const f1 = crypto.randomUUID(), pinta = (t, folha, txt, n) => call(t, 'servico_enviar', { p_id: sp, p_pintura: txt, p_feito: n, p_estado: 'andando', p_lng: -47, p_lat: -22, p_folha: folha }), tudo = async () => (await sql(`select coalesce(string_agg(pintura, ',' order by pintura), '') t from public.servicos_pintura where servico = '${sp}'`))[0].t;
    await pinta(tec, f1, 'L|AgAA|', 30); const passou = await transfere(ed, zeca, pint), d = await dono(pint);
    check('transferir: a pintura e a porcentagem ficam, e o serviço para', passou.s < 300 && d.operador === zeca && d.feito === 30 && d.status === 'parado' && (await tudo()).includes('L|AgAA|') && !(await req(`/rest/v1/servicos_posicao?select=por&servico=eq.${sp}`, { t: ed })).j.length, [passou, d, await tudo()]);
    check('transferir: o celular antigo sem sinal entrega o que pintou, e não retoma', (await pinta(tec, f1, 'L|BgAA|', 90)).j === 'outro' && (await tudo()).includes('L|BgAA|') && (await dono(pint)).status === 'parado' && (await dono(pint)).operador === zeca, [await tudo(), await dono(pint)]);
    check('transferir: quem recebeu continua', (await pinta(zt, crypto.randomUUID(), 'L|CgAA|', 40)).s < 300 && (await dono(pint)).status === 'andando' && (await dono(pint)).feito === 40, await dono(pint));
  } else check('transferir: montou a ordem com talhão', false, [monta, lugar]);
  // o histórico do operador: só as dele, só finalizadas, com relatório e sem custo
  const minhas = async (t) => { const x = await call(t, 'minhas_ordens', {}); return Array.isArray(x.j) ? x.j : [x]; }, emite = (t, ids) => call(t, 'relatorio_emitir', { p_ids: ids, p_filtros: 'zz', p_custos: true }), outro = await newcomer(ed, A, 'zzoutro'), ot = await signIn(A, 'zzoutro', S);
  // uma ordem só para isto: finalizada, ela não se apaga sem a chefia
  const hist = crypto.randomUUID(); await guarda(ed, hist); await call(ed, 'ordens_enviar', { p_ids: [hist] }); await transfere(ed, zeca, hist);
  check('meu histórico: aberta ainda não aparece', !(await minhas(zt)).includes(hist));
  await call(zt, 'servico_enviar', { p_id: (await dono(hist)).id, p_pintura: '', p_feito: 100, p_estado: 'parado' }); const fechou = await call(ed, 'ordem_fechar', { p_id: hist, p: { data_final: dia, horas: 2 } });
  check('meu histórico: finalizada aparece para quem fez, e para mais ninguém', fechou.s < 300 && (await minhas(zt)).includes(hist) && !(await minhas(ot)).includes(hist) && !(await minhas(vis)).includes(hist) && !(await minhas(edB)).includes(hist), [fechou, await minhas(zt), await minhas(ot)]);
  const dele = await emite(zt, [hist]), total = (await sql(`select total from public.relatorios where codigo = '${dele.j?.codigo ?? ''}'`))[0]?.total;
  check('meu histórico: ele emite o relatório da dele, e o custo não entra', dele.s < 300 && !!dele.j?.codigo && total === null && !(await req(`/rest/v1/ordens_custos?select=ordem&ordem=eq.${hist}`, { t: zt })).j.length, [dele, total]);
  check('meu histórico: ninguém emite a de outro, nem misturada com a sua', (await emite(ot, [hist])).s >= 400 && (await emite(zt, [hist, semana[1]])).s >= 400 && (await emite(vis, [hist])).s >= 400 && (await emite(edB, [hist])).s >= 400);
  await call(ed, 'ordem_excluir', { p_id: pint });
  }
  for (const id of semana) await call(ed, 'ordem_excluir', { p_id: id });
  check('cronograma: excluir tira do celular', (await recebeu()) === 0);
  await call(ed, 'colheita_excluir', { p_id: col });
  check('colheita: Escritório exclui', (await silo(adm)) === 0);
  // Lista de serviços: por dia, e o operador abre a própria ordem
  {
    const jeito = (t, j) => call(t, 'definir_jeito', { p_empresa: A, p_jeito: j }), minha = (t, i, p) => call(t, 'ordem_minha', { p_id: i, p: { oque: 'Vaca atolada', local: 'Curral de baixo', safra: 's1', servico: crypto.randomUUID(), ...p } }), n1 = crypto.randomUUID(), le = async (i, c) => (await req(`/rest/v1/ordens?select=${c}&id=eq.${i}`, { t: adm })).j[0];
    check('lista: no cronograma o operador não abre OS', (await minha(tec, n1, {})).s >= 400);
    check('lista: só o suporte troca o jeito de trabalhar', (await jeito(adm, 'lista')).s >= 400 && (await jeito(ed, 'lista')).s >= 400 && (await jeito(sup, 'lista')).s < 300 && (await rpc('meu_perfil', tec)).j.jeito === 'lista');
    const abriu = await minha(tec, n1, { feito: true });
    check('lista: o operador abre a própria OS, já feita, e só uma vez', abriu.s < 300 && (await minha(tec, n1, { feito: true })).j === abriu.j && (await minha(vis, crypto.randomUUID(), {})).s >= 400 && (await minha(edB, crypto.randomUUID(), {})).s >= 400 && (await le(n1, 'aberta_por_operador,por_dia')).aberta_por_operador === true);
    check('lista: finaliza sem cobrar hora', (await call(tec, 'ordem_fechar', { p_id: n1, p: {} })).s >= 400 && (await call(ed, 'ordem_fechar', { p_id: n1, p: {} })).s < 300 && (await le(n1, 'aberta,horas,conferida_por')).aberta === false && (await le(n1, 'horas')).horas === null);
    const rot = crypto.randomUUID(), hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
    check('lista: rotina em um toque, e outra empresa não vê', (await call(tec, 'rotina_salvar', { p_id: rot, p: { nome: 'Ovos' } })).s >= 400 && (await call(ed, 'rotina_salvar', { p_id: rot, p: { nome: 'Ovos' } })).s < 300 && (await call(tec, 'rotina_marcar', { p_rotina: rot, p_dia: hoje, p_feita: true })).s < 300 && (await req('/rest/v1/rotinas_feitas?select=feita', { t: tec })).j.length === 1 && (await req('/rest/v1/rotinas?select=id', { t: edB })).j.length === 0 && (await req('/rest/v1/rotinas?select=id', { t: vis })).j.length === 0 && (await req('/rest/v1/ordens_dias?select=dia', { t: ed })).s >= 400);
    check('lista: apoio sem preço nem saldo', !/saldo|custo/.test(JSON.stringify((await call(tec, 'lista_apoio', {})).j)));
    await jeito(sup, 'cronograma');
    await call(ed, 'ordem_pedir_exclusao', { p_id: n1, p_motivo: 'teste' }); await call(adm, 'ordem_decidir_exclusao', { p_id: n1, p_sim: true });
  }
  check('OS: a tabela antiga está fechada', (await req('/rest/v1/solo_tratos', { t: adm, method: 'POST', body: { campo: 'zz-solo', tipo: 'Gradagem', data: '2026-02-01' } })).s >= 400);
  await req(`/rest/v1/solo_laudos?id=eq.${laudo}`, { t: tec, method: 'DELETE' });
  check('solo: operador não exclui', (await list(adm, 'solo_laudos')) === 1);
  await req(`/rest/v1/solo_laudos?id=eq.${laudo}`, { t: adm, method: 'DELETE' });
  check('solo: excluir leva PDF e resultado', (await sees(adm)) === '0,0,0');
  check('solo: fica na auditoria', (await req('/rest/v1/auditoria?select=tipo&alvo=ilike.*solo*', { t: adm })).j.map((x) => x.tipo).sort().join().includes('criou,excluiu'));
  // TV: chave própria, só leitura, e só depois que o ADM aprova
  const tv = async (name, body, t) => (await call(t, name, body)).j, look = (segredo, versao = '') => tv('tv_dados', { p_segredo: segredo, p_versao: versao });
  const ask = await tv('tv_pedir', {}), set = { cenas: ['mapa', 'novidades'], fundo: 'branco' };
  check('TV: recebe código e segredo sem login', /^[A-Z2-9]{6}$/.test(ask.codigo) && ask.segredo?.length === 64, ask);
  check('TV: antes da aprovação não vê nada', JSON.stringify(await look(ask.segredo)) === '{"estado":"espera"}');
  check('TV: segredo inventado não abre', (await look('x'.repeat(64))).estado === 'fim' && (await look('')).estado === 'fim');
  check('TV: sem o plugin o Escritório não liga', /TV_ACESSO/.test((await tv('tv_ligar', { p_codigo: ask.codigo, p_nome: 'Sala', p_ajustes: set }, ed)).message));
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'tv', ativo: true });
  check('TV: operador não liga', /TV_ACESSO/.test((await tv('tv_ligar', { p_codigo: ask.codigo, p_nome: 'Sala', p_ajustes: set }, tec)).message));
  check('TV: sem login ninguém liga', (await call(undefined, 'tv_ligar', { p_codigo: ask.codigo, p_nome: 'x', p_ajustes: set })).s >= 400);
  check('TV: código errado', /TV_CODIGO/.test((await tv('tv_ligar', { p_codigo: 'ZZZZZZ', p_nome: 'Sala', p_ajustes: set }, ed)).message));
  const tela = await tv('tv_ligar', { p_codigo: ask.codigo.toLowerCase().replace(/^(...)/, '$1 '), p_nome: 'Sala', p_ajustes: set }, ed);
  check('TV: ADM liga, aceitando minúscula e espaço', typeof tela === 'string', tela);
  check('TV: o código não vale duas vezes', /TV_CODIGO/.test((await tv('tv_ligar', { p_codigo: ask.codigo, p_nome: 'Sala', p_ajustes: set }, ed)).message));
  const seen1 = await look(ask.segredo), text = JSON.stringify(seen1);
  check('TV: vê os mapas da empresa dela e de mais ninguém', seen1.estado === 'ok' && text.includes('zz-solo') && !text.includes('zz-alheio'));
  check('TV: sem mudança, resposta curta', JSON.stringify(await look(ask.segredo, seen1.versao)) === '{"estado":"igual"}');
  await sql(`update public.maps_items set data = data || '{"name":"ao vivo"}' where empresa = '${A}' and id = 'zz-solo'; select 1`);
  // fazenda principal: o nome é com o suporte, e o resto da fazenda muda
  {
    const F = (i, d, t = ed) => req('/rest/v1/maps_items', { t, method: 'POST', body: { empresa: A, kind: 'farms', id: i, data: { id: i, ...d }, deleted: false }, prefer: 'resolution=merge-duplicates' }), nome = async (i) => (await sql(`select data ->> 'name' n, deleted d from public.maps_items where empresa = '${A}' and kind = 'farms' and id = '${i}'`))[0];
    const antes = await sql(`select data from public.maps_items where empresa = '${A}' and kind = 'farms'`), p = (await sql(`select principal p from public.empresas where codigo = '${A}'`))[0].p;
    if (!p) await F('zz-f1', { name: 'Zz Sede' });
    const P = p ?? 'zz-f1', certo = (await nome(P)).n;
    await F(P, { name: 'Zz Outra', route: [] });
    check('fazenda principal: o Escritório não muda o nome nem exclui', (await nome(P)).n === certo && ((await req(`/rest/v1/maps_items?kind=eq.farms&id=eq.${P}`, { t: ed, method: 'PATCH', body: { deleted: true, data: {} } })), (await nome(P)).d === false), await nome(P));
    check('fazenda principal: o suporte muda', (await rpc('principal_mudar', ed, { p_empresa: A, p_fazenda: P, p_nome: 'x' })).s >= 400 && (await rpc('principal_mudar', sup, { p_empresa: A, p_fazenda: P, p_nome: 'Zz Nova Sede' })).s < 300 && (await nome(P)).n === 'Zz Nova Sede' && (await rpc('fazendas_da_empresa', sup, { p_empresa: A })).j.length >= 1 && (await rpc('fazendas_da_empresa', adm, { p_empresa: A })).j.length === 0);
    if (!antes.length) await sql(`delete from public.maps_items where empresa = '${A}' and kind = 'farms' and id = 'zz-f1'; select 1`);
  }
  check('TV: mudança no mapa chega', JSON.stringify(await look(ask.segredo, seen1.versao)).includes('ao vivo'));
  check('TV: o que as pessoas fazem no sistema não vai para a tela', !seen1.novidades.length && !/Herbicida|Salário|Tratorista/.test(text));
  const vivo = (versao = '', tem = [], segredo = ask.segredo) => tv('tv_servicos', { p_segredo: segredo, p_versao: versao, p_tem: tem });
  check('TV: sem o Acompanhamento, ou com segredo errado, não há pintura', (await vivo('', [], 'x'.repeat(64))).estado === 'desligado');
  const jornal = await req('/functions/v1/noticias');
  check('TV: notícias públicas chegam com título, fonte e data', jornal.s === 200 && Array.isArray(jornal.j) && jornal.j.every((n) => n.titulo && n.fonte && /^\d{4}-\d\d-\d\d$/.test(n.data)), jornal);
  check('TV: ninguém escreve notícia', (await req('/rest/v1/noticias', { t: adm, method: 'POST', body: { link: 'x', titulo: 'x', fonte: 'x', data: '2026-01-01' } })).s >= 400);
  check('TV: ADM não lê segredo nem código', (await req('/rest/v1/tvs?select=segredo', { t: adm })).s >= 400 && (await req('/rest/v1/tvs?select=id,nome', { t: adm })).j.length === 1);
  check('TV: operador, outra empresa e visitante da internet não veem a lista', (await Promise.all([tec, admB].map((t) => req('/rest/v1/tvs?select=id', { t })))).every((r) => r.j.length === 0) && (await req('/rest/v1/tvs?select=id')).s >= 400);
  // agenda e tonéis: só com a chave, só o que foi marcado, e nunca com nome ou custo
  const agendaTv = async (segredo = ask.segredo, versao = '') => tv('tv_semana', { p_segredo: segredo, p_versao: versao }), nada = await agendaTv();
  await tv('tv_ajustar', { p_id: tela, p_nome: 'Sala', p_ajustes: { ...set, cenas: ['mapa', 'agenda', 'resumo', 'toneis'] } }, ed);
  const tudo = await agendaTv();
  check('TV: agenda só sai se foi marcada', nada.estado === 'ok' && !nada.ordens.length && !nada.toneis.length && tudo.estado === 'ok' && tudo.ordens.length + tudo.toneis.length > 0);
  check('TV: agenda sem nome, sem custo e sem quem lançou', !/funcionario|por_nome|operador|equipe|custo|liberados|entram|preco/.test(JSON.stringify(tudo)));
  check('TV: chave errada não vê a agenda, e sem mudança não vem de novo', (await agendaTv('x'.repeat(40))).estado === 'desligado' && (await agendaTv(ask.segredo, tudo.versao)).estado === 'igual');
  // ficha da empresa, descarte, leite, contas e anotação do visitante
  {
    const F = crypto.randomUUID(), L = crypto.randomUUID(), mov = [1, 2, 3].map(() => crypto.randomUUID()), dia = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), le = async (t, x) => { const r = await req(`/rest/v1/${x}`, { t }); return Array.isArray(r.j) ? r.j.length : -1; };
    const firma = (t, x = {}) => rpc('empresa_salvar', t, { p_id: F, p: { nome: 'Zz Laticínio', tipo: 'laticinio', documento: '11.222.333/0001-81', ...x } });
    check('empresa: só com CNPJ certo, e só o Escritório', (await firma(ed, { documento: '11.222.333/0001-80' })).s >= 400 && (await firma(tec)).s >= 400 && (await firma(ed)).s < 300 && (await le(tec, 'armazens_fichas?select=armazem')) === 0 && (await le(admB, 'armazens_fichas?select=armazem')) === 0 && (await le(adm, 'armazens_fichas?select=armazem')) === 1);
    await req('/rest/v1/toneis', { t: ed, method: 'POST', body: { id: L, nome: 'Zz tanque', tipo: 'leite', capacidade: 9000, origem: 'manual' } });
    await rpc('tonel_mover', ed, { p_id: mov[0], p_tonel: L, p_tipo: 'entrada', p_quilos: 5150, p_data: dia, p_origem: 'Ordenha' });
    await rpc('tonel_mover', ed, { p_id: mov[1], p_tonel: L, p_tipo: 'saida', p_quilos: 2039.4, p_data: dia, p_armazem: F });
    check('leite: preço só do Escritório', (await rpc('tonel_vender', tec, { p_id: mov[1], p_preco: 2.3 })).s >= 400 && (await rpc('tonel_vender', ed, { p_id: mov[1], p_preco: 2.3 })).s < 300 && (await le(tec, 'tonel_vendas?select=movimento')) === 0);
    const joga = (t, m) => rpc('tonel_descartar', t, { p_id: mov[2], p_tonel: L, p_quilos: 824, p_data: dia, p_motivo: m, p_observacao: '' });
    check('descarte: com motivo, e nunca por quem não foi liberado', (await joga(tec, 'Azedou')).s >= 400 && (await joga(ed, '')).s >= 400 && (await joga(ed, 'Azedou')).s < 300);
    const perdas = (await rpc('perdas', adm, { p_ano: +dia.slice(0, 4) })).j;
    check('perdas: 800 litros no preço de venda', perdas.linhas?.some((x) => +x.qtd === 800 && +x.valor === 1840) && (await rpc('perdas', tec, { p_ano: 2026 })).s >= 400, perdas);
    const conta = (t, x = {}) => rpc('contas_salvar', t, { p: [{ id: crypto.randomUUID(), campo: null, fazenda: null, data: dia, descricao: 'Zz energia', valor: 312.4, ...x }] }), talhao = (await req('/rest/v1/maps_items?select=id&kind=eq.fields&deleted=eq.false&limit=1', { t: ed })).j[0].id;
    check('conta: Escritório lança, operador e outra empresa não leem', (await conta(ed)).s >= 400 && (await conta(ed, { campo: talhao })).j === 1 && (await conta(tec, { campo: talhao })).s >= 400 && (await le(tec, 'contas?select=id')) === 0 && (await le(admB, 'contas?select=id')) === 0 && (await le(adm, 'contas?select=id')) === 1);
    const N = crypto.randomUUID(), anota = (t) => rpc('anotacao_salvar', t, { p_id: N, p_campo: talhao, p_texto: 'Ferrugem' }), arq = (t, i) => rpc('anotacao_arquivo', t, { p_id: crypto.randomUUID(), p_anotacao: N, p_tipo: 'foto', p_ordem: i, p_nome: 'a', p_paginas: null, p_dados: 'data:image/jpeg;base64,AAAA' });
    const nota = await anota(vis);
    check('anotação: só o visitante escreve', nota.j === N && (await anota(tec)).s >= 400 && (await arq(tec, 0)).s >= 400 && (await arq(vis, 0)).s < 300, nota);
    check('anotação: Escritório e chefia leem, operador e outra empresa não', (await le(ed, 'anotacoes?select=id')) === 1 && (await le(adm, 'anotacoes_arquivos?select=id')) === 1 && (await le(tec, 'anotacoes?select=id')) === 0 && (await le(admB, 'anotacoes_arquivos?select=id')) === 0);
    check('anotação: guardar é do Escritório', (await rpc('anotacao_guardar', adm, { p_id: N })).s >= 400 && (await rpc('anotacao_guardar', ed, { p_id: N })).s < 300 && !!(await req('/rest/v1/anotacoes?select=guardada_em', { t: ed })).j[0]?.guardada_em);
    await req(`/rest/v1/toneis?id=eq.${L}`, { t: ed, method: 'DELETE' });
  }
  await tv('tv_desligar', { p_id: tela }, admB);
  check('TV: outra empresa não desliga', (await look(ask.segredo)).estado === 'ok');
  // cada plugin funciona sem os outros, em qualquer ordem
  {
    const so = (...l) => sql(`update public.plugins set status = case when plugin in (${l.map((x) => `'${x}'`).join(',')}) then 'ativo' else 'inativo' end where empresa = '${A}'`), antes = (await req(`/rest/v1/plugins?empresa=eq.${A}&status=eq.ativo&select=plugin`, { t: sup })).j.map((x) => x.plugin);
    const rpcDe = (t, n, b = {}) => req(`/rest/v1/rpc/${n}`, { t, method: 'POST', body: b }), id = crypto.randomUUID(), maquina = { id, classe: 'maquina', tipo: 'Trator', nome: 'Zz sozinho' }, cria = () => req('/rest/v1/ordens_equipamentos', { t: ed, method: 'POST', body: maquina });
    await so('pecuaria');
    check('só Pecuária: a lista de quem lança tem os operadores', (await rpcDe(ed, 'servico_operadores')).j.length > 0);
    check('só Pecuária: máquina não se cadastra', (await cria()).s >= 400);
    await so('toneis');
    check('só Tonéis: cadastra a máquina e ela recebe diesel', (await cria()).s < 300 && (await rpcDe(ed, 'frotas')).j.some((x) => x.id === id));
    check('só Tonéis: operador não cadastra máquina', (await req('/rest/v1/ordens_equipamentos', { t: tec, method: 'POST', body: { ...maquina, id: crypto.randomUUID() } })).s >= 400);
    check('só Tonéis: funcionário e estoque continuam fechados', (await req('/rest/v1/ordens_funcionarios?select=id', { t: ed })).j.length === 0 && (await req('/rest/v1/estoque_itens?select=id', { t: ed })).j.length === 0);
    await so('ordens', 'estoque');
    check('Ordem de serviço depois: a máquina já está lá', (await req(`/rest/v1/ordens_equipamentos?id=eq.${id}&select=id`, { t: ed })).j.length === 1 && (await rpcDe(ed, 'frotas')).j.length === 0);
    await req(`/rest/v1/ordens_equipamentos?id=eq.${id}`, { t: ed, method: 'DELETE' });
    await so(...antes);
  }
  await fn(sup, { acao: 'definir_plugin', empresa: A, plugin: 'tv', ativo: false });
  check('TV: sem o plugin a tela para', (await look(ask.segredo)).estado === 'parada');
  await tv('tv_desligar', { p_id: tela }, ed);
  check('TV: desligada, a chave não abre mais', (await look(ask.segredo)).estado === 'fim');

  await soil(adm, 'zz-solo'); // fica para provar que apagar a empresa leva junto

  // limite: 2 na Coordenadoria e 4 no Escritório. A empresa A está com 1 ADM, e com 2 editores depois dos testes acima
  const add = (login, funcao, t = sup) => fn(t, { acao: 'criar_usuario', empresa: A, nome: login, login, senha: S, funcao });
  const two = await Promise.all([add('adm2', 'ADM'), add('adm3', 'ADM')]);
  check('dois ADM ao mesmo tempo: só cabe um', two.filter((r) => r.s === 200).length === 1 && /2 pessoas na Coordenadoria/.test(two.find((r) => r.s !== 200)?.j.erro), two);
  await add('ed3', 'EDITOR', adm); await add('ed4', 'EDITOR', adm);
  check('quinto editor é recusado', /4 pessoas no Escritório/.test((await add('ed5', 'EDITOR', adm)).j.erro));
  const extra = (await add('operador', 'OPERADOR', adm)).j.id;
  check('operador não vira o quinto editor', !!extra && /4 pessoas no Escritório/.test((await fn(adm, { acao: 'mudar_funcao', id: extra, funcao: 'EDITOR' })).j.erro));
  await fn(adm, { acao: 'excluir_usuario', id: id('editor') });
  check('com um editor excluído, abre vaga', (await fn(adm, { acao: 'mudar_funcao', id: extra, funcao: 'EDITOR' })).s === 200);
  check('e o excluído não volta sem vaga', /4 pessoas no Escritório/.test((await fn(adm, { acao: 'restaurar_usuario', id: id('editor') })).j.erro));
  check('cadastro novo com 5 editores é recusado inteiro', /4 pessoas no Escritório/.test((await fn(sup, { acao: 'criar_empresa', nome: `Zz Cheia ${tag}`, pessoas: ['ADM', 'EDITOR', 'EDITOR', 'EDITOR', 'EDITOR', 'EDITOR'].map((funcao, i) => ({ funcao, nome: `p${i}`, login: `p${i}`, senha: S })) })).j.erro) && (await req(`/rest/v1/empresas?codigo=like.zz-cheia*&select=codigo`, { t: sup })).j.length === 0);

  check('entra sem o começo do nome da empresa', !!(await signIn(A.replace(/^zz-/, ''), 'adm', S)));
  check('nome de empresa que não existe não entra', /nome da empresa/.test((await enter('zz-nao-existe-mesmo', 'adm', S)).j.erro ?? ''));
  // bloqueio vale na hora, mesmo com a sessão aberta
  await fn(sup, { acao: 'ativar_usuario', id: id('tecnico'), ativo: false });
  check('bloqueado não vê mais', (await req('/rest/v1/maps_items?select=id', { t: tec })).j.length === 0);
  await fn(sup, { acao: 'ativar_empresa', empresa: A, ativa: false });
  check('empresa bloqueada não vê mais', (await req('/rest/v1/maps_items?select=id', { t: adm })).j.length === 0);
  await fn(sup, { acao: 'ativar_empresa', empresa: A, ativa: true });
  check('desbloqueada volta a ver', (await req('/rest/v1/maps_items?select=id', { t: adm })).j.length === 7); // 4, o curral da pecuária, o talhão apagado do teste de arquivar e o da OS transferida

  // o suporte pode estar criando e excluindo gente agora: o que não pode é alguém sumir sem ninguém ter excluído, nem o teste encostar em fazenda real
  const robot = await sql(`select empresa, alvo from public.auditoria where por_nome = 'Teste automático' and empresa not like 'zz-%' and empresa <> 'syncronag' and em >= '${real.agora}'`);
  await clean();
  const still = (await sql(REAL))[0], ids = new Set(still.p.map((x) => x.id)), gone = real.p.filter((x) => !ids.has(x.id)), by = gone.length ? await sql(`select empresa, count(*)::int n from public.auditoria where em >= '${real.agora}' and alvo ilike '%exclu%' group by 1`) : [];
  check('empresas reais intactas', real.e.every((x) => still.e.includes(x)), [real.e, still.e]);
  check('pessoas reais intactas', gone.every((x) => by.some((b) => b.empresa === x.empresa || b.empresa === 'syncronag')), gone);
  check('o teste não encostou em fazenda real', robot.length === 0, robot);
  const after = await sql(`select (select md5(coalesce(string_agg(empresa||kind||id||data::text||deleted, '' order by empresa, kind, id), '')) from public.maps_items where empresa not like 'zz-%') m`);
  if (after[0].m !== before[0].m) console.log('aviso: algum mapa real mudou durante o teste (alguém trabalhando?)');
}
await clean();
try { await main(); } catch (e) { bad++; console.log('FALHOU', e.message); } finally { await clean(); }
console.log(bad ? `servidor: ${bad} de ${n} com problema` : `servidor: ${n} verificações, tudo certo`);
process.exit(bad ? 1 : 0);
