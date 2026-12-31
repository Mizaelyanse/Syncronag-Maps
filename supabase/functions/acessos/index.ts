// Única porta de escrita para empresas, perfis, plugins, avisos, pedidos e selos.
// Três camadas: qualquer usuário cuida da própria conta; o ADM (ou TI) cuida da empresa; o suporte cuida de tudo.
import { createClient } from 'npm:@supabase/supabase-js@2';

const BASE = Deno.env.get('SUPABASE_URL')!, PUBLICA = Deno.env.get('SUPABASE_ANON_KEY')!;
const db = createClient(BASE, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

class Recusa extends Error {}
const exige = (ok: unknown, msg: string) => { if (!ok) throw new Recusa(msg); };
const certo = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };
/** Procura que pode não achar. Pedido malfeito é "não achei"; banco fora do ar é falha, e não pode virar "senha incorreta". */
const achar = <T>({ data, error }: { data: T; error: any }) => { if (error && !/^(22|PGRST116)/.test(String(error.code ?? ''))) throw error; return data; };
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
// mesma regra de src/session.ts
/** "1.234,50", "149,90" e "149.90". Ponto só separa milhar quando vêm três números depois. */
const emReais = (v: unknown) => { const t = String(v).trim(); return Number(t.includes(',') || /^[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t); };
const codigo = (v: unknown, extra = '') => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

// mesmos códigos de src/pluginCatalog.ts
// sem os nomes que todo objeto herda, como "constructor": o que chega de fora é procurado aqui
const lista = <T>(v: Record<string, T>): Record<string, T> => Object.assign(Object.create(null), v);
const PLUGINS = lista({ trajeto: 'Rotas', locais: 'Locais e áreas especiais', solo: 'Análise de solo', tv: 'TV da fazenda', ordens: 'Ordem de serviço', estoque: 'Estoque', servico: 'Acompanhamento de serviço', toneis: 'Silos e tonéis', pecuaria: 'Pecuária' });
// um não funciona sem o outro: são pedidos, ativados e desativados juntos
const PAR = lista({ ordens: 'estoque', estoque: 'ordens' });
const juntos = (plugin: string) => [plugin, PAR[plugin]].filter(Boolean);
const nomeDe = (plugin: string) => (PAR[plugin] ? `${PLUGINS.ordens} e ${PLUGINS.estoque}` : PLUGINS[plugin]);
// função é o nome; papel é o poder. Mesma lista de src/session.ts
const FUNCOES = lista<{ papel: string; nome: string }>({
  DIRETOR: { papel: 'ADM', nome: 'Diretoria' }, ADM: { papel: 'ADM', nome: 'Coordenadoria' }, TI: { papel: 'ADM', nome: 'TI' },
  EDITOR: { papel: 'EDITOR', nome: 'escritório' },
  OPERADOR: { papel: 'TECNICO', nome: 'operador' }, TECNICO: { papel: 'TECNICO', nome: 'técnico' }, VISITANTE: { papel: 'TECNICO', nome: 'visitante' },
  SUPORTE: { papel: 'SUPORTE', nome: 'suporte' }, DEV: { papel: 'SUPORTE', nome: 'suporte' },
});
/** O nível acima do suporte. Só existe um, e nenhuma tela cria outro. */
const dev = (eu: Perfil) => eu.papel === 'SUPORTE' && eu.funcao === 'DEV';
const SO_DEV = 'Só o Desenvolvedor faz isto.';
/** Dias de teste que o ajudante dá sozinho. */
const TESTE_AJUDANTE = 15;
/** Regras do banco, em 018_visitante_operador.sql. */
const CHEIO: Record<string, string> = { DIRETOR: '2 pessoas na Diretoria', ADM: '2 pessoas na Coordenadoria', EDITOR: '4 pessoas no Escritório', VISITANTE: '4 visitantes com acesso valendo', OPERADOR: '80 operadores' };
/** Quem cada um cria, bloqueia, muda e exclui. Diretoria e Coordenadoria cuidam do Escritório e dos operadores; o Escritório, só de operador e visitante. A chefia é com o suporte. */
const DA_EMPRESA = ['EDITOR', 'TECNICO'];
const cuida = (eu: Perfil, papel: string) => eu.papel === 'SUPORTE' || (eu.papel === 'ADM' && DA_EMPRESA.includes(papel)) || (eu.papel === 'EDITOR' && papel === 'TECNICO');
const SO_CHEFIA = 'Pessoas do Escritório são com a Diretoria ou Coordenadoria. Diretoria e Coordenadoria, com o suporte.';
/** Quem já é TI continua; não se cria mais. */
const SEM_TI = 'A função TI não existe mais. Use Coordenadoria ou Escritório.';
const CATEGORIAS = ['geral', 'pagamento', 'manutencao', 'urgente'];
const DIAS = 30;

type Perfil = { id: string; empresa: string; papel: string; funcao: string; nome: string; login: string };
const COLUNAS = 'id,empresa,papel,funcao,nome,login';
const marca = (p: { nome: string; login: string }) => `${p.nome} (${p.login})`;

const FICHA = { responsavel: 80, proprietario: 80, cargo: 60, telefone: 30, email: 120, cnpj: 20, endereco: 160, cidade: 80, uf: 2, observacoes: 2000 };
/** Só os campos que vieram: quem não manda um campo não o apaga. */
function ficha(b: any) {
  const f = Object.fromEntries(Object.entries(FICHA).filter(([k]) => k in b).map(([k, max]) => [k, texto(b[k], max)]));
  if ('uf' in f) f.uf = /^[A-Za-z]{2}$/.test(f.uf) ? f.uf.toUpperCase() : '';
  return f;
}

/** CNPJ (com letras, desde julho de 2026) ou CPF, pelos dígitos do fim. Mesma conta de src/doc.ts. */
function documentoCerto(v: string) {
  const d = v.toUpperCase().replace(/[^0-9A-Z]/g, ''), dig = (p: string, w: number[]) => { const r = [...p].reduce((s, c, i) => s + (c.charCodeAt(0) - 48) * w[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  if (new Set(d).size < 2) return false;
  if (/^\d{11}$/.test(d)) { const w = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]; return d.endsWith(`${dig(d.slice(0, 9), w.slice(1))}${dig(d.slice(0, 10), w)}`); }
  if (/^[0-9A-Z]{12}\d{2}$/.test(d)) { const w = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; return d.endsWith(`${dig(d.slice(0, 12), w.slice(1))}${dig(d.slice(0, 13), w)}`); }
  return false;
}
/** O documento é de verdade, e nenhum outro cliente usa o mesmo. */
async function conferirDocumento(cnpj: string, menos: string) {
  if (!cnpj) return;
  exige(documentoCerto(cnpj), 'CNPJ ou CPF inválido. Confira os números.');
  const so = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, ''), lista = certo(await db.from('empresas').select('codigo,nome,cnpj').neq('cnpj', '')) as { codigo: string; nome: string; cnpj: string }[];
  const outra = lista.find((e) => e.codigo !== menos && so(e.cnpj) === so(cnpj));
  exige(!outra, `Este CNPJ ou CPF já é do cliente ${outra?.nome}.`);
}
/** Um aviso igual para vários clientes, agora ou com data para sair. */
async function avisoGrupo(eu: Perfil, b: any) {
  const titulo = texto(b.titulo, 100), corpo = texto(b.texto, 2000), pedidas = [...new Set((Array.isArray(b.empresas) ? b.empresas : []).map(String))].filter((c) => c !== 'syncronag').slice(0, 500);
  exige(titulo && corpo, 'Preencha o título e a mensagem.');
  const categoria = CATEGORIAS.includes(b.categoria) ? b.categoria : 'geral', sai = b.sai_em ? new Date(String(b.sai_em)) : null;
  exige(!sai || (!Number.isNaN(sai.getTime()) && sai.getTime() < Date.now() + 366 * 864e5), 'Data de envio inválida.');
  const vao = certo(await db.from('empresas').select('codigo').in('codigo', pedidas).eq('excluida', false)) as { codigo: string }[];
  exige(vao.length, 'Escolha pelo menos um cliente.');
  const grupo = crypto.randomUUID(), depois = sai && sai.getTime() > Date.now() ? sai.toISOString() : null;
  certo(await db.from('avisos').insert(vao.map((e) => ({ empresa: e.codigo, titulo, texto: corpo, para: b.para === 'ADM' || categoria === 'pagamento' ? 'ADM' : 'TODOS', categoria, por_nome: eu.nome, grupo, ...(depois && { sai_em: depois, em: depois }) }))));
  await auditar(eu, 'syncronag', `Aviso em grupo para ${vao.length} ${vao.length === 1 ? 'cliente' : 'clientes'}: ${titulo}`);
  return { grupo, quantos: vao.length };
}

async function auditar(eu: Perfil, empresa: string, alvo: string, antes?: unknown, depois?: unknown) {
  const { error } = await db.from('auditoria').insert({ empresa, por: eu.id, por_nome: eu.nome, papel: eu.funcao, tipo: 'acesso', alvo: alvo.slice(0, 200), antes, depois });
  if (error) console.error(error);
}
async function avisarAdm(eu: Perfil, empresa: string, titulo: string, corpo: string) {
  const { error } = await db.from('avisos').insert({ empresa, titulo: titulo.slice(0, 100), texto: corpo.slice(0, 2000), para: 'ADM', por_nome: eu.nome });
  if (error) console.error(error);
}
/** Dá baixa nos pedidos abertos que combinam com o filtro. */
async function baixar(eu: Perfil, filtro: Record<string, unknown>, status = 'atendido', resposta = '') {
  certo(await db.from('pedidos').update({ status, resposta, respondido_por: eu.nome, respondido_em: new Date().toISOString() }).match({ ...filtro, status: 'aberto' }));
}
async function pedir(eu: Perfil, pedido: Record<string, unknown>) {
  const { count } = await db.from('pedidos').select('id', { count: 'exact', head: true }).eq('empresa', eu.empresa).eq('status', 'aberto');
  exige((count ?? 0) < 30, 'A empresa já tem muitos pedidos abertos. Aguarde o suporte responder.');
  certo(await db.from('pedidos').insert({ empresa: eu.empresa, por: eu.id, por_nome: eu.nome, ...pedido }));
}

const senhaValida = (v: unknown) => {
  const s = String(v ?? '');
  exige(s.length >= 8 && s.length <= 72, 'A senha precisa ter de 8 a 72 caracteres.');
  return s;
};
const fraca = (e: any) => (e?.code === 'weak_password' ? new Recusa('Senha fraca. Misture letras e números.') : e);
function conferirPessoa(u: any) {
  const login = codigo(u?.login, '.'), nome = texto(u?.nome, 80);
  exige(nome, 'Informe o nome da pessoa.');
  exige(/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(login) && login.length <= 40, `Usuário inválido para ${nome}. Use letras, números, ponto ou hífen.`);
  return { login, nome };
}

// ---------- Entrar ----------
/** O login usa por trás um e-mail interno aleatório: sem conhecê-lo, não dá para tentar senhas direto no Supabase, sem passar pelo limite daqui. */
const emailInterno = () => [...crypto.getRandomValues(new Uint8Array(12))].map((n) => n.toString(16).padStart(2, '0')).join('') + '@u.syncronag.app';
/** Ligar só para voltar a aceitar entrada por versões anteriores à 1.11, que usavam um e-mail previsível. */
const TRANSICAO = false;
const emailDe = (login: string, empresa: string) => (TRANSICAO ? `${login}@${empresa}.syncronag.app` : emailInterno());
const ERRADO = 'Empresa, usuário ou senha incorretos. Confira também o nome da empresa.';
/** "São Caetano" vale por "Fazenda São Caetano", se só houver uma assim. */
async function acharEmpresa(digitado: string) {
  if (digitado.length < 4) return digitado;
  const igual = achar(await db.from('empresas').select('codigo,excluida').eq('codigo', digitado).maybeSingle());
  // uma excluída não pode ficar no caminho de outra parecida, que está valendo
  if (igual && !igual.excluida) return digitado;
  const curto = digitado.replace(/^(fazenda|sitio|chacara|estancia|haras|agropecuaria)-/, '');
  const data = achar(await db.from('empresas').select('codigo').or(`codigo.eq.${curto},codigo.like.*-${curto}`).eq('excluida', false).limit(2));
  return data?.length === 1 ? data[0].codigo : digitado;
}
const zerarFalhas = async (id: string) => { certo(await db.from('tentativas').update({ falhas: 0, espera_ate: null }).eq('usuario', id)); };

/** Avisa no celular da equipe de suporte. Falhar não atrapalha quem está entrando. */
function alertar(titulo: string, corpo: string) {
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  (globalThis as any).EdgeRuntime?.waitUntil(fetch(`${BASE}/functions/v1/avisar`, { method: 'POST', headers: { Authorization: `Bearer ${chave}`, apikey: chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ alerta: { titulo, texto: corpo } }), signal: AbortSignal.timeout(15000) }).then(() => {}, (e) => console.error('alerta', e)));
}

/** Confere a senha, contando os erros. Devolve a sessão nova, ou recusa com o motivo. */
async function conferirSenha(p: Perfil, senha: unknown, agente: string, errado = ERRADO) {
  const t = achar(await db.from('tentativas').select('espera_ate').eq('usuario', p.id).maybeSingle());
  const travado = 'Acesso travado por muitas senhas erradas. Peça para liberar: o Escritório libera os operadores, a Diretoria ou Coordenadoria libera o Escritório, e o suporte libera a Diretoria e a Coordenadoria.';
  const espera = (ate: string) => { const min = Math.max(1, Math.ceil((Date.parse(ate) - Date.now()) / 60000)); return `Muitas tentativas. Espere ${min} ${min === 1 ? 'minuto' : 'minutos'}.`; };
  if (t?.espera_ate === 'infinity') throw new Recusa(travado);
  if (t?.espera_ate && Date.parse(t.espera_ate) > Date.now()) throw new Recusa(espera(t.espera_ate));
  const { data: u, error: falha } = await db.auth.admin.getUserById(p.id);
  // o servidor de contas fora do ar não é senha errada
  if (falha && falha.status !== 404) throw falha;
  exige(u?.user?.email, errado);
  const cliente = createClient(BASE, PUBLICA, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { 'User-Agent': agente } } });
  const { data, error } = await cliente.auth.signInWithPassword({ email: u!.user!.email!, password: String(senha ?? '') });
  if (!error && data.session) {
    if (t) await zerarFalhas(p.id);
    return { sessao: data.session, email: u!.user!.email!, sair: () => cliente.auth.signOut({ scope: 'local' }) };
  }
  // muita gente entrando pela mesma internet em pouco tempo: não é defeito, e passa sozinho
  if (error?.status === 429) throw new Recusa('Muitas entradas seguidas por esta internet. Espere uns minutos e tente de novo. Quem já está dentro continua normal.');
  if (error?.code !== 'invalid_credentials') throw error ?? new Error('sem sessão');
  const f = certo(await db.rpc('registrar_falha', { p_usuario: p.id }))?.[0];
  const trava = f?.espera_ate === 'infinity';
  if (f && (f.falhas === 5 || (trava && f.falhas === 10))) {
    const alvo = `${f.falhas} senhas erradas seguidas para ${marca(p)}${trava ? '. Acesso travado' : ''}`;
    await db.from('auditoria').insert({ empresa: p.empresa, por_nome: 'Sistema', papel: 'SUPORTE', tipo: 'acesso', alvo });
    alertar('Alerta de segurança', `${alvo}, na empresa ${p.empresa}.`);
  }
  throw new Recusa(trava ? travado : f?.espera_ate ? `${errado} ${espera(f.espera_ate)}` : errado);
}

/** O suporte abre os dados de todos os clientes: entra só pelo computador. A mesma regra está no banco, em `aparelho_de_mao`. */
const SO_PC = 'A conta de suporte entra só pelo computador.';
const deMao = (b: any, agente: string) => b?.mao === true || /android|iphone|ipad|ipod|mobile|tablet|silk|kindle|syncronagmapsapp|dalvik|okhttp|cfnetwork/i.test(agente);
async function entrar(b: any, agente: string) {
  // o suporte pode entrar como "Syncronag" ou "Syncronag Maps". Mesma regra de src/session.ts
  const empresa = await acharEmpresa(codigo(b.empresa).replace(/^syncronag-?maps$/, 'syncronag')), login = codigo(b.usuario, '.');
  const p = achar(await db.from('perfis').select(COLUNAS).eq('empresa', empresa).eq('login', login).maybeSingle<Perfil>());
  if (!p) throw new Recusa(ERRADO);
  const { sessao, email } = await conferirSenha(p, b.senha, agente);
  if (!TRANSICAO && !email.endsWith('@u.syncronag.app')) {
    const { error } = await db.auth.admin.updateUserById(p.id, { email: emailInterno(), email_confirm: true });
    if (error) console.error(error);
  }
  // só depois da senha certa: quem erra não descobre que a conta é do suporte
  if (p.papel === 'SUPORTE' && deMao(b, agente)) {
    await db.auth.admin.signOut(sessao.access_token, 'local');
    alertar('Suporte pelo celular, recusado', `${p.nome} digitou a senha certa em um celular ou tablet, e a entrada foi recusada. Se não foi essa pessoa, troque a senha.`);
    throw new Recusa(SO_PC);
  }
  if (p.papel === 'SUPORTE') alertar('Entrada no suporte', `${p.nome} digitou a senha certa agora. Se não foi essa pessoa, troque a senha.`);
  return { access_token: sessao.access_token, refresh_token: sessao.refresh_token };
}

// ---------- Recuperar acesso ----------
/** Pedido feito na tela de entrada, por quem não está logado. A resposta é sempre a mesma: não diz se a empresa ou a pessoa existem. */
async function recuperar(b: any, ip: string) {
  const d = { empresa_digitada: texto(b.empresa, 80), nome: texto(b.nome, 80), cargo: texto(b.cargo, 60), usuario: texto(b.usuario, 40), whatsapp: String(b.whatsapp ?? '').replace(/\D/g, '').replace(/^0+/, ''), email: texto(b.email, 120).toLowerCase() };
  exige(d.empresa_digitada && d.nome && d.cargo, 'Informe a empresa, o seu nome completo e o cargo.');
  exige(d.nome.split(/\s+/).length >= 2, 'Escreva o nome completo, com sobrenome.');
  exige(/^[1-9]\d{9,12}$/.test(d.whatsapp), 'WhatsApp inválido. Informe com o DDD.');
  exige(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email), 'E-mail inválido.');

  const origem = await resumo(`${ip.replace(/[.:]/g, 'Z')}|recuperar`), desde = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
  const quantos = async (q: any) => (await q).count ?? 0;
  const base = () => db.from('recuperacoes').select('id', { count: 'exact', head: true });
  const [daOrigem, abertos] = await Promise.all([quantos(base().eq('origem', origem).gte('em', desde(1))), quantos(base().eq('status', 'aberto'))]);
  exige(daOrigem < 5 && abertos < 300, 'Muitos pedidos agora. Espere uma hora ou fale com o suporte.');

  const cod = codigo(d.empresa_digitada).replace(/^syncronag-?maps$/, 'syncronag');
  let { data: e } = await db.from('empresas').select('codigo').eq('codigo', cod).maybeSingle();
  // depois de renomeada, a empresa continua com o código antigo
  if (!e) e = (certo(await db.from('empresas').select('codigo,nome')) ?? []).find((x: any) => codigo(x.nome) === cod) ?? null;
  let perfil: string | null = null;
  if (e) {
    const gente = certo(await db.from('perfis').select('id,login,nome').eq('empresa', e.codigo)) ?? [];
    const iguais = gente.filter((p: any) => (d.usuario ? p.login === codigo(d.usuario, '.') : codigo(p.nome) === codigo(d.nome)));
    if (iguais.length === 1) perfil = iguais[0].id;
  }
  // pedir de novo atualiza o pedido aberto, em vez de encher a caixa
  const igual = achar(await db.from('recuperacoes').select('id,vezes').match({ status: 'aberto', whatsapp: d.whatsapp, empresa_digitada: d.empresa_digitada }).limit(1));
  if (igual?.length) certo(await db.from('recuperacoes').update({ ...d, empresa: e?.codigo ?? null, perfil, em: new Date().toISOString(), vezes: igual[0].vezes + 1 }).eq('id', igual[0].id));
  else certo(await db.from('recuperacoes').insert({ ...d, empresa: e?.codigo ?? null, perfil, origem }));
  return {};
}

/** Troca a própria senha. No primeiro acesso a provisória acabou de ser digitada; depois, a atual é pedida. Os outros aparelhos saem. */
async function trocarMinhaSenha(eu: Perfil, b: any, token: string, agente: string) {
  exige(eu.funcao !== 'VISITANTE', 'Visitante não tem senha.');
  const nova = senhaValida(b.nova);
  const { data: p } = await db.from('perfis').select('trocar_senha').eq('id', eu.id).single();
  if (!p?.trocar_senha) {
    const { sair } = await conferirSenha(eu, b.atual, agente, 'Senha atual incorreta.');
    await sair();
  }
  const r = await fetch(`${BASE}/auth/v1/user`, { method: 'PUT', headers: { apikey: PUBLICA, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: nova }) });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    if (e.error_code === 'same_password') throw new Recusa('Escolha uma senha diferente da atual.');
    throw fraca({ ...e, code: e.error_code });
  }
  certo(await db.from('perfis').update({ trocar_senha: false }).eq('id', eu.id));
  await zerarFalhas(eu.id);
  await auditar(eu, eu.empresa, 'Trocou a própria senha');
  return {};
}

// ---------- Visitante: entra só com a empresa e um número de 8 dígitos ----------
const resumoVisita = (empresa: string, numero: string) => resumo(`${empresa}|${numero}|visita`);
const senhaVisita = (numero: string) => `Visita-${numero}`;
const sorteio = () => String(crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => (s * 4294967296 + n) % 1e8, 0)).padStart(8, '0');
/** Número que ninguém mais da empresa tem. Fica guardado só o resumo. */
async function numerar(perfil: string, empresa: string) {
  for (let i = 0; i < 5; i++) {
    const numero = sorteio(), { error } = await db.from('visitas').upsert({ perfil, empresa, numero: await resumoVisita(empresa, numero) });
    if (!error) return numero;
    if (error.code !== '23505') throw error;
  }
  throw new Error('sem número');
}
async function criarVisita(empresa: string, u: any) {
  const nome = texto(u?.nome, 80), horas = Math.min(72, Math.max(1, Number(u?.horas) || 72));
  exige(nome, 'Informe o nome do visitante.');
  // o usuário interno nunca aparece: o visitante não digita
  const login = `visita-${crypto.randomUUID().slice(0, 13)}`;
  const { data, error } = await db.auth.admin.createUser({ email: emailDe(login, empresa), password: `${crypto.randomUUID()}Aa1`, email_confirm: true });
  if (error) throw error;
  try {
    const vence_em = new Date(Date.now() + horas * 36e5).toISOString();
    certo(await db.from('perfis').insert({ id: data.user.id, empresa, login, nome, papel: 'TECNICO', funcao: 'VISITANTE', trocar_senha: false, vence_em }));
    const numero = await numerar(data.user.id, empresa);
    const { error: e2 } = await db.auth.admin.updateUserById(data.user.id, { password: senhaVisita(numero) });
    if (e2) throw e2;
    return { id: data.user.id, empresa, login, nome, funcao: 'VISITANTE', numero, vence_em };
  } catch (e) {
    await db.auth.admin.deleteUser(data.user.id);
    throw e;
  }
}
async function entrarVisita(b: any, agente: string, ip: string) {
  const numero = String(b.numero ?? '').replace(/\D/g, ''), errado = 'Empresa ou número incorretos. Confira a mensagem que você recebeu.';
  let cod = codigo(b.empresa);
  exige(cod && numero.length === 8, 'Informe a empresa e o número de 8 dígitos.');
  // depois de renomeada, a empresa continua com o código antigo
  const e = achar(await db.from('empresas').select('codigo').eq('codigo', cod).maybeSingle());
  if (!e) cod = (certo(await db.from('empresas').select('codigo,nome')) ?? []).find((x: any) => codigo(x.nome) === cod)?.codigo ?? (await acharEmpresa(cod));
  const origem = await resumo(`${ip.replace(/[.:]/g, 'Z')}|visita`), hora = new Date(Date.now() - 36e5).toISOString();
  const erros = async (campo: string, v: string) => (await db.from('visitas_erros').select('em', { count: 'exact', head: true }).eq(campo, v).gte('em', hora)).count ?? 0;
  const [daqui, dela] = await Promise.all([erros('origem', origem), erros('empresa', cod)]);
  exige(daqui < 10 && dela < 60, 'Muitas tentativas. Espere uma hora ou peça outro número à fazenda.');
  const v = achar(await db.from('visitas').select(`perfis(${COLUNAS},ativo,vence_em)`).eq('empresa', cod).eq('numero', await resumoVisita(cod, numero)).maybeSingle<any>());
  const p = v?.perfis;
  if (!p) {
    await db.from('visitas_erros').insert({ origem, empresa: cod });
    await db.from('visitas_erros').delete().lt('em', new Date(Date.now() - 864e5).toISOString());
    throw new Recusa(errado);
  }
  exige(Date.parse(p.vence_em) > Date.now(), 'O prazo deste acesso terminou. Peça outro número à fazenda.');
  exige(p.ativo, 'Este acesso está bloqueado. Fale com a fazenda.');
  const { data: u } = await db.auth.admin.getUserById(p.id);
  const cliente = createClient(BASE, PUBLICA, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { 'User-Agent': agente } } });
  const { data, error } = await cliente.auth.signInWithPassword({ email: u!.user!.email!, password: senhaVisita(numero) });
  if (error || !data.session) throw error ?? new Error('sem sessão');
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}

/** Sugere um usuário livre: "carlos" ocupado vira "carlos.silva" ou "carlos2". */
async function livre(empresa: string, login: string, nome: string) {
  const usados = new Set((certo(await db.from('perfis').select('login').eq('empresa', empresa)) ?? []).map((x: any) => x.login));
  const partes = codigo(nome).split('-').filter(Boolean), ultimo = partes.length > 1 ? `${partes[0]}.${partes.at(-1)}` : '';
  return [ultimo, ...Array.from({ length: 98 }, (_, i) => `${login}${i + 2}`)].filter((l) => l && l.length <= 40 && !usados.has(l))[0] ?? '';
}
async function criarUsuario(empresa: string, funcao: string, u: any): Promise<{ id: string; empresa: string; login: string; nome: string; funcao: string; numero?: string; vence_em?: string }> {
  if (funcao === 'VISITANTE') return await criarVisita(empresa, u);
  exige(funcao !== 'TI', SEM_TI);
  const { login, nome } = conferirPessoa(u), senha = senhaValida(u?.senha), papel = FUNCOES[funcao].papel;
  const ja = achar(await db.from('perfis').select('id').eq('empresa', empresa).eq('login', login).maybeSingle());
  if (ja) throw new Recusa(`Já existe um usuário ${login} nesta empresa. Use outro, como ${await livre(empresa, login, nome)}.`);
  const { data, error } = await db.auth.admin.createUser({ email: emailDe(login, empresa), password: senha, email_confirm: true });
  if (error) throw fraca(error);
  const { error: e2 } = await db.from('perfis').insert({ id: data.user.id, empresa, login, nome, papel, funcao });
  if (e2) {
    await db.auth.admin.deleteUser(data.user.id);
    throw e2;
  }
  return { id: data.user.id, empresa, login, nome, funcao };
}

// ---------- 1. Qualquer usuário: a própria conta ----------
async function daConta(eu: Perfil, b: any) {
  if (b.acao === 'minha_conta') {
    exige(eu.funcao !== 'VISITANTE', 'Os dados do visitante são mudados pelo Escritório da fazenda.');
    const { login, nome } = conferirPessoa(b);
    if (login === eu.login && nome === eu.nome) return { login };
    if (login !== eu.login) {
      const ja = achar(await db.from('perfis').select('id').eq('empresa', eu.empresa).eq('login', login).maybeSingle());
      exige(!ja, 'Este usuário já existe na empresa. Escolha outro.');
      const { error } = await db.auth.admin.updateUserById(eu.id, { email: emailDe(login, eu.empresa), email_confirm: true });
      if (error) throw error;
    }
    const { error } = await db.from('perfis').update({ login, nome }).eq('id', eu.id);
    if (error) throw error;
    await auditar(eu, eu.empresa, 'Dados da própria conta alterados', { nome: eu.nome, usuario: eu.login }, { nome, usuario: login });
    return { login };
  }
  if (b.acao === 'pedir_exclusao') {
    exige(eu.papel !== 'SUPORTE', 'O suporte exclui direto pela pasta da empresa.');
    const motivo = texto(b.motivo, 500);
    if (b.tipo === 'empresa') {
      exige(eu.papel === 'ADM', 'Só a Diretoria ou Coordenadoria pede a exclusão da empresa.');
      const ja = achar(await db.from('pedidos').select('id').match({ empresa: eu.empresa, tipo: 'excluir_empresa', status: 'aberto' }).limit(1));
      if (ja?.length) return {};
      await pedir(eu, { tipo: 'excluir_empresa', motivo });
      await auditar(eu, eu.empresa, 'Pediu a exclusão da empresa');
      return {};
    }
    const id = String(b.id ?? eu.id);
    exige(id === eu.id || eu.papel === 'ADM', 'Você só pode pedir a exclusão do seu perfil.');
    const alvo = achar(await db.from('perfis').select(`${COLUNAS},excluir_em`).eq('id', id).eq('empresa', eu.empresa).maybeSingle<any>());
    exige(alvo && !alvo.excluir_em, 'Usuário não encontrado.');
    const ja = achar(await db.from('pedidos').select('id').match({ tipo: 'excluir_perfil', perfil: id, status: 'aberto' }).limit(1));
    if (ja?.length) return {};
    await pedir(eu, { tipo: 'excluir_perfil', perfil: id, perfil_nome: marca(alvo), motivo });
    await auditar(eu, eu.empresa, `Pediu a exclusão do perfil de ${marca(alvo)}`);
    return {};
  }
}

// ---------- 2. ADM e TI: a própria empresa ----------
async function daEmpresa(eu: Perfil, b: any) {
  if (b.acao === 'pedir_plugin') {
    const plugin = String(b.plugin), nome = nomeDe(plugin);
    exige(nome, 'Plugin desconhecido.');
    const atual = achar(await db.from('plugins').select('status').eq('empresa', eu.empresa).eq('plugin', plugin).maybeSingle());
    if (atual?.status === 'ativo' || atual?.status === 'pedido') return {};
    await pedir(eu, { tipo: 'plugin', plugin });
    certo(await db.from('plugins').upsert(juntos(plugin).map((x) => ({ empresa: eu.empresa, plugin: x, status: 'pedido', pedido_por: eu.nome, alterado_em: new Date().toISOString() }))));
    await auditar(eu, eu.empresa, `Pediu o plugin ${nome}`);
    return {};
  }
  if (b.acao === 'pedir_selo') {
    const { de, ate } = periodo(b);
    const ja = achar(await db.from('pedidos').select('id').match({ empresa: eu.empresa, tipo: 'selo', de, ate, status: 'aberto' }).limit(1));
    if (ja?.length) return {};
    const whatsapp = String(b.whatsapp ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    exige(!whatsapp || /^[1-9]\d{9,10}$/.test(whatsapp), 'WhatsApp inválido. Informe com o DDD.');
    await pedir(eu, { tipo: 'selo', de, ate, motivo: texto(b.motivo, 500), whatsapp });
    await auditar(eu, eu.empresa, `Pediu auditoria com selo, de ${br(de)} a ${br(ate)}`);
    return {};
  }
}

const br = (d: string) => d.split('-').reverse().join('/');
function periodo(b: any) {
  const de = String(b.de ?? ''), ate = String(b.ate ?? '');
  exige([de, ate].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))), 'Informe o período.');
  exige(de <= ate, 'A data inicial é depois da final.');
  return { de, ate };
}

// ---------- Usuários: o ADM cuida de técnicos e visitantes; o suporte, de todos ----------
async function dosUsuarios(eu: Perfil, b: any) {
  const suporte = eu.papel === 'SUPORTE';
  if (b.acao === 'criar_usuario') {
    const empresa = suporte ? String(b.empresa) : eu.empresa;
    let funcao = String(b.funcao ?? b.papel ?? 'TECNICO');
    if (empresa === 'syncronag') funcao = 'SUPORTE';
    exige(FUNCOES[funcao] && funcao !== 'DEV' && (funcao === 'SUPORTE') === (empresa === 'syncronag'), 'Função inválida.');
    exige(empresa !== 'syncronag' || dev(eu), 'Só o Desenvolvedor cria e exclui pessoas do suporte.');
    exige(cuida(eu, FUNCOES[funcao].papel), SO_CHEFIA);
    const data = achar(await db.from('empresas').select('excluida').eq('codigo', empresa).maybeSingle());
    exige(data && !data.excluida, 'Empresa não encontrada.');
    // versões antigas mostrariam uma senha que o visitante não usa mais
    exige(funcao !== 'VISITANTE' || b.horas, 'O visitante agora entra com um número. Atualize o aplicativo, ou recarregue a página, para criar.');
    const novo = await criarUsuario(empresa, funcao, b);
    await auditar(eu, empresa, funcao === 'VISITANTE' ? `Visitante ${novo.nome} liberado por ${Math.round((Date.parse(novo.vence_em!) - Date.now()) / 36e5)} horas` : `Usuário ${marca(novo)} liberado como ${FUNCOES[funcao].nome}`);
    return novo;
  }
  const alvo = achar(await db.from('perfis').select(`${COLUNAS},excluir_em,vence_em`).eq('id', String(b.id)).maybeSingle<any>());
  exige(alvo && (suporte || (alvo.empresa === eu.empresa && cuida(eu, alvo.papel))), 'Usuário não encontrado.');
  exige(alvo.id !== eu.id, 'Use "Minha conta" para mudar o seu próprio acesso.');
  exige(alvo.funcao !== 'DEV', 'Ninguém muda, bloqueia nem exclui o Desenvolvedor.');
  exige(alvo.papel !== 'SUPORTE' || dev(eu), 'Só o Desenvolvedor cuida das pessoas do suporte.');
  exige(!alvo.excluir_em || b.acao === 'restaurar_usuario', 'Este perfil está em exclusão. Desfaça a exclusão antes.');

  if (b.acao === 'ativar_usuario') {
    certo(await db.from('perfis').update({ ativo: b.ativo === true }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Usuário ${marca(alvo)} ${b.ativo === true ? 'desbloqueado' : 'bloqueado'}`);
    return {};
  }
  if (b.acao === 'liberar_acesso') {
    await zerarFalhas(alvo.id);
    await auditar(eu, alvo.empresa, `Acesso de ${marca(alvo)} liberado depois de senhas erradas`);
    return {};
  }
  if (b.acao === 'zerar_codigo') {
    const motivo = texto(b.motivo, 200);
    exige(motivo, 'Escreva o motivo.');
    exige(!suporte || (b.telefone === true && b.dados === true), 'Marque o que você conferiu antes de zerar.');
    for (const f of (certo(await db.auth.admin.mfa.listFactors({ userId: alvo.id })) as any).factors) certo(await db.auth.admin.mfa.deleteFactor({ id: f.id, userId: alvo.id }));
    certo(await db.from('codigos_reserva').delete().eq('usuario', alvo.id));
    // ao entrar de novo, o sistema pede outro. Só no suporte ele é obrigatório
    certo(await db.from('perfis').update({ codigo_ate: new Date().toISOString() }).eq('id', alvo.id));
    certo(await db.rpc('sessoes_encerrar', { p_id: alvo.id }));
    await auditar(eu, alvo.empresa, `Código no celular de ${marca(alvo)} zerado${suporte ? ', depois de ligar para o telefone do cadastro e conferir dados da fazenda' : ''}. Motivo: ${motivo}`);
    if (alvo.papel !== 'SUPORTE') await avisarAdm(eu, alvo.empresa, 'Código no celular zerado', `O código de ${alvo.nome} foi zerado ${suporte ? 'pelo suporte' : `por ${eu.nome}`}. Motivo: ${motivo}. Ao entrar, o sistema pede para ativar outro. Se ninguém daí pediu, fale com o suporte agora.`);
    return {};
  }
  if (b.acao === 'trocar_senha' && alvo.funcao === 'VISITANTE') {
    const numero = await numerar(alvo.id, alvo.empresa), { error } = await db.auth.admin.updateUserById(alvo.id, { password: senhaVisita(numero) });
    if (error) throw error;
    await auditar(eu, alvo.empresa, `Número novo para o visitante ${alvo.nome}`);
    return { numero, vence_em: alvo.vence_em };
  }
  if (b.acao === 'trocar_senha') {
    const { error } = await db.auth.admin.updateUserById(alvo.id, { password: senhaValida(b.senha) });
    if (error) throw fraca(error);
    certo(await db.from('perfis').update({ trocar_senha: true }).eq('id', alvo.id));
    await zerarFalhas(alvo.id);
    await auditar(eu, alvo.empresa, `Nova senha gerada para ${marca(alvo)}`);
    return {};
  }
  const outroAdm = async () => {
    const { count } = await db.from('perfis').select('id', { count: 'exact', head: true }).eq('empresa', alvo.empresa).eq('papel', alvo.papel).eq('ativo', true).neq('id', alvo.id);
    return (count ?? 0) > 0;
  };
  if (b.acao === 'mudar_funcao') {
    const funcao = String(b.funcao);
    exige(FUNCOES[funcao] && FUNCOES[funcao].papel !== 'SUPORTE' && alvo.papel !== 'SUPORTE', 'Função inválida.');
    exige(funcao !== 'TI' || alvo.funcao === 'TI', SEM_TI);
    exige(cuida(eu, FUNCOES[funcao].papel), SO_CHEFIA);
    if (funcao === alvo.funcao) return {};
    exige(funcao !== 'VISITANTE' && alvo.funcao !== 'VISITANTE', 'Visitante tem prazo e não muda de função. Crie outro acesso.');
    exige(alvo.papel !== 'ADM' || FUNCOES[funcao].papel === 'ADM' || (await outroAdm()), 'É a única pessoa na Diretoria e na Coordenadoria. Libere outra antes.');
    certo(await db.from('perfis').update({ funcao, papel: FUNCOES[funcao].papel }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Função de ${marca(alvo)} alterada de ${FUNCOES[alvo.funcao].nome} para ${FUNCOES[funcao].nome}`);
    return {};
  }
  if (b.acao === 'excluir_usuario') {
    exige(DA_EMPRESA.includes(alvo.papel) || (await outroAdm()), alvo.papel === 'ADM' ? 'É a única pessoa na Diretoria e na Coordenadoria. Libere outra antes, ou exclua a empresa.' : 'É a única pessoa do suporte.');
    if (alvo.funcao === 'VISITANTE') {
      await auditar(eu, alvo.empresa, 'Visitante excluído antes do prazo');
      const { error } = await db.auth.admin.deleteUser(alvo.id);
      if (error) throw error;
      return {};
    }
    const quando = new Date(Date.now() + DIAS * 864e5);
    certo(await db.from('perfis').update({ ativo: false, excluir_em: quando.toISOString() }).eq('id', alvo.id));
    await baixar(eu, { tipo: 'excluir_perfil', perfil: alvo.id });
    await auditar(eu, alvo.empresa, `Perfil de ${marca(alvo)} excluído. Os dados saem em ${DIAS} dias`);
    if (suporte && alvo.papel !== 'SUPORTE') await avisarAdm(eu, alvo.empresa, 'Perfil excluído', `O perfil de ${alvo.nome} foi excluído e já não entra no sistema. Os dados pessoais saem de vez em ${quando.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Até lá, o suporte pode desfazer.`);
    return {};
  }
  if (b.acao === 'restaurar_usuario') {
    certo(await db.from('perfis').update({ ativo: true, excluir_em: null }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Exclusão do perfil de ${marca(alvo)} desfeita`);
    return {};
  }
}

// ---------- Página de vendas ----------
const AREAS = ['ate-100', '100-500', '500-2000', 'mais-2000'];
/** Pedido de acesso, por quem não está logado. Só grava: não devolve nada do que existe. */
async function pedirAcesso(b: any, ip: string) {
  // campo que ninguém vê na página: só robô preenche. A resposta é igual, para ele não aprender
  if (texto(b.site, 200)) return {};
  const d = { nome: texto(b.nome, 80), telefone: String(b.telefone ?? '').replace(/\D/g, '').replace(/^0+/, ''), fazenda: texto(b.fazenda, 80), cidade: texto(b.cidade, 80), area: String(b.area ?? ''), mensagem: texto(b.mensagem, 600) };
  exige(d.nome && d.fazenda && d.cidade, 'Preencha o seu nome, a fazenda e a cidade.');
  exige(/^[1-9]\d{9,12}$/.test(d.telefone), 'Telefone inválido. Informe com o DDD.');
  exige(AREAS.includes(d.area), 'Escolha a área aproximada.');
  const origem = await resumo(`${ip.replace(/[.:]/g, 'Z')}|acesso`), base = () => db.from('interessados').select('id', { count: 'exact', head: true });
  const [daOrigem, naHora, abertos] = await Promise.all([base().eq('origem', origem).gte('em', new Date(Date.now() - 36e5).toISOString()), base().gte('em', new Date(Date.now() - 36e5).toISOString()), base().eq('status', 'aberto')]);
  exige((daOrigem.count ?? 0) < 4 && (naHora.count ?? 0) < 60 && (abertos.count ?? 0) < 500, 'Muitos pedidos agora. Tente de novo em uma hora.');
  // pedir de novo atualiza o pedido aberto
  const igual = achar(await db.from('interessados').select('id,vezes').match({ status: 'aberto', telefone: d.telefone }).limit(1));
  if (igual?.length) certo(await db.from('interessados').update({ ...d, em: new Date().toISOString(), vezes: igual[0].vezes + 1 }).eq('id', igual[0].id));
  else certo(await db.from('interessados').insert({ ...d, origem }));
  return {};
}
/** O dia de hoje em Brasília, mais alguns. */
const diaEm = (n: number, de?: string | null) => { const hoje = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10), base = de && de > hoje ? de : hoje; return new Date(Date.parse(base) + n * 864e5).toISOString().slice(0, 10); };
const prazo = (v: unknown) => { const n = Number(v); exige(Number.isInteger(n) && n >= 1 && n <= 90, 'O prazo de teste vai de 1 a 90 dias.'); return n; };

// ---------- 3. Suporte ----------
async function criarEmpresa(eu: Perfil, b: any) {
  const nome = texto(b.nome, 80), cod = codigo(nome).slice(0, 60).replace(/-+$/, '');
  exige(cod, 'Informe o nome da empresa.');
  exige(!/^syncronag-?maps$/.test(cod), 'Este nome é reservado ao suporte.');
  const pessoas: any[] = Array.isArray(b.pessoas) ? b.pessoas : [{ ...b.adm, funcao: 'ADM' }];
  exige(pessoas.length >= 1 && pessoas.length <= 20, 'Cadastre de 1 a 20 pessoas.');
  exige(pessoas.every((p) => FUNCOES[p?.funcao] && FUNCOES[p.funcao].papel !== 'SUPORTE'), 'Escolha a função de cada pessoa.');
  exige(pessoas.some((p) => FUNCOES[p.funcao].papel === 'ADM'), 'Cadastre pelo menos uma pessoa na Diretoria ou na Coordenadoria.');
  // confere tudo antes de gravar qualquer coisa
  const logins = pessoas.filter((p) => p.funcao !== 'VISITANTE').map((p) => { senhaValida(p.senha); return conferirPessoa(p).login; });
  const igual = logins.find((l, i) => logins.indexOf(l) !== i);
  exige(!igual, `Há duas pessoas com o usuário ${igual}. Mude um deles, com o sobrenome ou um número.`);

  exige(dev(eu) || !b.teste || prazo(b.teste) <= TESTE_AJUDANTE, `Você pode dar até ${TESTE_AJUDANTE} dias de teste. Para mais, peça ao Desenvolvedor.`);
  const teste = b.teste ? diaEm(prazo(b.teste)) : null;
  const dados = ficha(b);
  await conferirDocumento(String(dados.cnpj ?? ''), '');
  const setor = ['lavoura', 'pecuaria', 'completo'].includes(b.setor) ? b.setor : null, jeito = b.jeito === 'lista' ? 'lista' : 'cronograma';
  // quem paga tem ficha inteira. No teste, basta o nome, o dono e o telefone
  if (setor) exige((teste ? ['proprietario', 'telefone'] : ['cnpj', 'proprietario', 'telefone', 'email', 'cidade']).every((k) => dados[k]), teste ? 'Preencha o dono e o telefone.' : 'Cliente que paga precisa de CNPJ ou CPF, dono, telefone, e-mail da cobrança e cidade.');
  if (setor && jeito === 'lista') exige(b.ciente === true, 'Confirme que o dono sabe: na Lista, o operador abre e encerra a própria OS.');
  dados.responsavel ||= texto(pessoas.find((p) => FUNCOES[p.funcao].papel === 'ADM').nome, 80);
  const { error } = await db.from('empresas').insert({ codigo: cod, nome, ...dados, teste_ate: teste, ...(setor && { setor, jeito }) });
  if (error) throw error.code === '23505' ? new Recusa('Já existe uma empresa com este nome. Veja também as excluídas.') : error;
  const feitas: Awaited<ReturnType<typeof criarUsuario>>[] = [];
  try {
    for (const p of pessoas) feitas.push(await criarUsuario(cod, p.funcao, p));
    if (setor) {
      certo(await db.rpc('setor_ligar', { p_empresa: cod, p_setor: setor }));
      if (b.tv === true) certo(await db.from('plugins').upsert({ empresa: cod, plugin: 'tv', status: 'ativo', alterado_em: new Date().toISOString() }));
    }
    certo(await db.from('clientes').insert({ empresa: cod, veio_por: texto(b.veio_por, 80), porte: texto(b.porte, 60) || null, cuida: eu.id }));
  } catch (e) {
    for (const f of feitas) await db.auth.admin.deleteUser(f.id);
    await db.from('empresas').delete().eq('codigo', cod);
    throw e;
  }
  await auditar(eu, cod, teste ? `Empresa liberada para teste até ${br(teste)}` : 'Empresa liberada');
  if (b.interessado) await db.from('interessados').update({ status: 'atendido', empresa: cod, respondido_por: eu.nome, respondido_em: new Date().toISOString() }).eq('id', String(b.interessado)).eq('status', 'aberto');
  for (const f of feitas) await auditar(eu, cod, `Usuário ${marca(f)} liberado como ${FUNCOES[f.funcao].nome}`);
  return { empresa: cod, login: feitas[0].login, pessoas: feitas.map(({ login, nome, funcao, numero, vence_em }) => ({ login, nome, funcao, numero, vence_em })) };
}

async function doSuporte(eu: Perfil, b: any) {
  if (b.acao === 'criar_empresa') return await criarEmpresa(eu, b);
  if (b.acao === 'aviso_grupo') return await avisoGrupo(eu, b);
  if (b.acao === 'responder_interessado') {
    const feito = certo(await db.from('interessados').update({ status: b.recusar === true ? 'recusado' : 'atendido', respondido_por: eu.nome, respondido_em: new Date().toISOString() }).eq('id', String(b.id)).eq('status', 'aberto').select('id'));
    exige(feito?.length, 'Este pedido já foi respondido.');
    return {};
  }

  if (b.acao === 'salvar_satelite') {
    const chave = String(b.chave ?? '').trim(), vence = String(b.vence ?? ''), dias = (Date.parse(vence) - Date.now()) / 864e5;
    exige(/^[\w.~-]{20,2000}$/.test(chave), 'Esta chave não parece completa. Copie de novo, inteira.');
    exige(/^\d{4}-\d{2}-\d{2}$/.test(vence) && dias > 0 && dias < 370, 'Confira a data: ela precisa ser no futuro e de no máximo um ano.');
    // pergunta pelo mapa de satélite como se fosse cada endereço: o servidor de fotos nem sempre confere a chave, este confere
    const pede = async (de: string) => {
      const r = await fetch(`https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/imagery/standard?token=${encodeURIComponent(chave)}`, { headers: { Referer: de }, signal: AbortSignal.timeout(12000) }).catch(() => null);
      exige(r && r.status < 500, 'A Esri não respondeu. Tente de novo em alguns minutos.');
      return r!.ok && 'sources' in (await r!.json().catch(() => ({})));
    };
    const [site, app, outro] = await Promise.all(['https://mizaelyanse.github.io/', 'https://localhost/', 'https://example.com/'].map(pede));
    exige(site, 'A Esri recusou esta chave para o nosso site. Confira se copiou inteira, se Basemaps está ligado e se https://mizaelyanse.github.io está nas URLs de referência.');
    const avisos = [
      ...(app ? [] : ['O aplicativo Android ainda não vai mostrar o satélite: falta https://localhost nas URLs de referência.']),
      ...(outro ? ['Esta chave funciona em qualquer site. Na conta da Esri, preencha as URLs de referência para ninguém gastar a sua cota.'] : []),
    ];
    certo(await db.from('satelite').upsert({ unica: true, chave, vence, salva_em: new Date().toISOString(), por_nome: eu.nome }));
    await auditar(eu, 'syncronag', 'Chave do satélite trocada');
    return { avisos };
  }

  if (b.acao === 'recusar_pedido') {
    const p = achar(await db.from('pedidos').select('*').eq('id', String(b.id)).eq('status', 'aberto').maybeSingle<any>());
    exige(p, 'Este pedido já foi respondido.');
    const resposta = texto(b.resposta, 500);
    exige(resposta, 'Escreva o motivo da recusa. O cliente vai receber.');
    await baixar(eu, { id: p.id }, 'recusado', resposta);
    if (p.tipo === 'plugin') certo(await db.from('plugins').update({ status: 'inativo', alterado_em: new Date().toISOString() }).match({ empresa: p.empresa, status: 'pedido' }).in('plugin', juntos(p.plugin)));
    const oque = { plugin: `plugin ${nomeDe(p.plugin) ?? ''}`, excluir_perfil: `exclusão do perfil de ${p.perfil_nome}`, excluir_empresa: 'exclusão da empresa', selo: 'auditoria com selo' }[p.tipo as string];
    await auditar(eu, p.empresa, `Pedido recusado: ${oque}`);
    await avisarAdm(eu, p.empresa, 'Pedido não atendido', `Seu pedido de ${oque} não foi atendido. Motivo: ${resposta}`);
    return {};
  }

  if (b.acao === 'atender_recuperacao') {
    const r = achar(await db.from('recuperacoes').select('*').eq('id', String(b.id)).eq('status', 'aberto').maybeSingle<any>());
    exige(r, 'Este pedido já foi respondido.');
    const fecha = (status: string) => db.from('recuperacoes').update({ status, respondido_por: eu.nome, respondido_em: new Date().toISOString() }).eq('id', r.id);
    if (b.recusar === true) { certo(await fecha('recusado')); return {}; }
    const p = achar(await db.from('perfis').select(`${COLUNAS},ativo,excluir_em`).eq('id', String(b.perfil)).maybeSingle<any>());
    exige(p && p.id !== eu.id, 'Escolha de quem é o acesso.');
    exige(p.papel !== 'SUPORTE' || (dev(eu) && p.funcao !== 'DEV'), 'Só o Desenvolvedor cuida das pessoas do suporte.');
    exige(p.funcao !== 'VISITANTE', 'Visitante não tem senha. O Escritório cria outro número.');
    exige(p.ativo && !p.excluir_em, 'Este acesso está bloqueado ou excluído. Libere na pasta da empresa antes de enviar uma senha nova.');
    const { error } = await db.auth.admin.updateUserById(p.id, { password: senhaValida(b.senha) });
    if (error) throw fraca(error);
    certo(await db.from('perfis').update({ trocar_senha: true }).eq('id', p.id));
    await zerarFalhas(p.id);
    certo(await db.from('recuperacoes').update({ perfil: p.id, empresa: p.empresa }).eq('id', r.id));
    certo(await fecha('atendido'));
    await auditar(eu, p.empresa, `Acesso recuperado: nova senha para ${marca(p)}, a pedido feito na tela de entrada`);
    if (p.papel !== 'SUPORTE') await avisarAdm(eu, p.empresa, 'Acesso recuperado', `${p.nome} pediu para recuperar o acesso e recebeu uma senha nova. Se não foi essa pessoa que pediu, fale com o suporte.`);
    return { login: p.login, nome: p.nome, funcao: p.funcao, empresa: p.empresa };
  }

  const e = achar(await db.from('empresas').select('*').eq('codigo', String(b.empresa)).maybeSingle<any>());
  exige(e, 'Empresa não encontrada.');

  if (b.acao === 'avisar_selo') {
    const s = achar(await db.from('auditoria_selos').select('codigo,de,ate').eq('codigo', String(b.codigo)).eq('empresa', e.codigo).maybeSingle<any>());
    exige(s, 'Selo não encontrado.');
    const n = String(b.whatsapp ?? '').replace(/\D/g, '');
    exige(/^[1-9]\d{9,10}$/.test(n), 'WhatsApp inválido. Informe com o DDD.');
    const dia = (d: string) => new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }), corte = n.length - 4;
    if (b.pedido) await baixar(eu, { id: String(b.pedido), empresa: e.codigo, tipo: 'selo' });
    // na auditoria fica só o final do número
    await auditar(eu, e.codigo, `Auditoria com selo ${s.codigo} enviada pelo WhatsApp de final ${n.slice(corte)}`);
    await avisarAdm(eu, e.codigo, 'Auditoria enviada no seu WhatsApp', `Enviamos em PDF a auditoria de ${dia(s.de)} a ${dia(s.ate)} para o WhatsApp (${n.slice(0, 2)}) ${n.slice(2, corte)}-${n.slice(corte)}. Ela também está no menu, Auditoria.`);
    return {};
  }
  if (b.acao === 'emitir_selo') {
    const { de, ate } = periodo(b);
    const { data, error } = await db.rpc('selar_auditoria', { p_empresa: e.codigo, p_de: `${de}T00:00:00-03:00`, p_ate: `${ate}T23:59:59.999-03:00`, p_por: eu.nome });
    if (error) throw /VAZIO/.test(error.message) ? new Recusa('Não há registros nesse período. Os dos últimos 6 minutos ainda não podem ser selados.') : error;
    // o pedido só termina, e o cliente só é avisado, quando o suporte disser que enviou
    if (b.enviar === true) {
      if (b.pedido) certo(await db.from('pedidos').update({ selo: data.codigo }).match({ id: String(b.pedido), empresa: e.codigo, tipo: 'selo' }));
      await auditar(eu, e.codigo, `Auditoria com selo ${data.codigo} emitida, de ${br(de)} a ${br(ate)}, ${data.qtd} registros`);
      return data;
    }
    if (b.pedido) await baixar(eu, { id: String(b.pedido), empresa: e.codigo, tipo: 'selo' });
    await auditar(eu, e.codigo, `Auditoria com selo ${data.codigo} emitida, de ${br(de)} a ${br(ate)}, ${data.qtd} registros`);
    if (e.codigo !== 'syncronag') await avisarAdm(eu, e.codigo, 'Auditoria com selo pronta', `A auditoria de ${br(de)} a ${br(ate)} foi emitida com o selo ${data.codigo}. Abra o menu, Auditoria, para ver o documento.`);
    return data;
  }

  exige(e.codigo !== 'syncronag', 'A pasta do suporte não pode ser alterada.');

  if (b.acao === 'copiar_agora') {
    exige(certo(await db.rpc('copiar_mapas', { p_empresa: e.codigo, p_motivo: 'pedida' })), 'Esta empresa ainda não tem mapas para copiar.');
    return {};
  }
  if (b.acao === 'voltar_copia') {
    const c = achar(await db.from('copias').select('id,ate').eq('id', Number(b.copia)).eq('empresa', e.codigo).maybeSingle<any>());
    exige(c, 'Esta cópia não existe mais.');
    const mudou = certo(await db.rpc('voltar_copia', { p_id: c.id }));
    const quando = new Date(c.ate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    await auditar(eu, e.codigo, `Mapas voltaram para a cópia de ${quando}`);
    await avisarAdm(eu, e.codigo, 'Mapas restaurados', `Os mapas da empresa voltaram para como estavam em ${quando}. Se notar algo errado, fale com o suporte.`);
    return { mudou };
  }
  // o ADM lê a auditoria da empresa: o que é do financeiro fica registrado na pasta do suporte
  if (b.acao === 'salvar_financeiro') {
    const valor = String(b.valor ?? '').trim() === '' ? null : emReais(b.valor);
    exige(valor === null || (Number.isFinite(valor) && valor >= 0 && valor < 1e9), 'Valor inválido. Exemplo: 149,90.');
    const vence = String(b.vence_em ?? '');
    exige(!vence || (/^\d{4}-\d{2}-\d{2}$/.test(vence) && !Number.isNaN(Date.parse(vence))), 'Data de vencimento inválida.');
    const dias = [...new Set((Array.isArray(b.dias) ? b.dias : []).map(Number))].filter((d) => Number.isInteger(d) && d >= -30 && d <= 60).slice(0, 10).sort((x, y) => x - y);
    exige(!b.avisar || (vence && dias.length), 'Para avisar sozinho, informe o vencimento e escolha pelo menos um dia.');
    certo(await db.from('financeiro').upsert({ empresa: e.codigo, plano: texto(b.plano, 60), valor, periodo: b.periodo === 'anual' ? 'anual' : 'mensal', vence_em: vence || null, dia: vence ? Number(vence.slice(8)) : null, avisar: b.avisar === true, dias }));
    await auditar(eu, 'syncronag', `Financeiro de ${e.nome} alterado`);
    return {};
  }
  if (b.acao === 'registrar_pagamento') {
    const f = achar(await db.from('financeiro').select('*').eq('empresa', e.codigo).maybeSingle<any>());
    exige(f?.vence_em, 'Informe o vencimento antes de registrar um pagamento.');
    // clicar duas vezes não pode pular um mês
    exige(b.referente === f.vence_em, 'Este vencimento já foi registrado como pago.');
    const [ano, mes] = f.vence_em.split('-').map(Number), total = ano * 12 + mes - 1 + (f.periodo === 'anual' ? 12 : 1);
    const a = Math.floor(total / 12), m = (total % 12) + 1, ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    const proximo = `${a}-${String(m).padStart(2, '0')}-${String(Math.min(f.dia ?? 1, ultimo)).padStart(2, '0')}`;
    const ok = achar(await db.from('financeiro').update({ vence_em: proximo, ultimo_aviso: null }).match({ empresa: e.codigo, vence_em: f.vence_em }).select('empresa'));
    exige(ok?.length, 'Este vencimento já foi registrado como pago.');
    certo(await db.from('pagamentos').insert({ empresa: e.codigo, referente: f.vence_em, valor: f.valor, por_nome: eu.nome }));
    await auditar(eu, 'syncronag', `Pagamento de ${e.nome} registrado, vencimento ${br(f.vence_em)}`);
    return { proximo };
  }
  if (b.acao === 'definir_plugin') {
    const plugin = String(b.plugin), nome = nomeDe(plugin), ativo = b.ativo === true;
    exige(nome, 'Plugin desconhecido.');
    certo(await db.from('plugins').upsert(juntos(plugin).map((x) => ({ empresa: e.codigo, plugin: x, status: ativo ? 'ativo' : 'inativo', alterado_em: new Date().toISOString() }))));
    if (ativo) for (const x of juntos(plugin)) await baixar(eu, { empresa: e.codigo, tipo: 'plugin', plugin: x });
    await auditar(eu, e.codigo, `Plugin ${nome} ${ativo ? 'ativado' : 'desativado'}`);
    if (ativo) await avisarAdm(eu, e.codigo, 'Função nova liberada', `${nome} está pronto para uso. Abra o menu.`);
    return {};
  }
  if (b.acao === 'enviar_aviso') {
    const titulo = texto(b.titulo, 100), corpo = texto(b.texto, 2000);
    exige(titulo && corpo, 'Preencha o título e a mensagem.');
    certo(await db.from('avisos').insert({ empresa: e.codigo, titulo, texto: corpo, para: b.para === 'ADM' || b.categoria === 'pagamento' ? 'ADM' : 'TODOS', categoria: CATEGORIAS.includes(b.categoria) ? b.categoria : 'geral', por_nome: eu.nome }));
    await auditar(eu, e.codigo, `Notificação enviada: ${titulo}`);
    return {};
  }

  let novo: Record<string, unknown>, feito: string;
  // desbloquear depois do prazo: sem tirar o teste vencido, ela seria bloqueada de novo
  if (b.acao === 'ativar_empresa') [novo, feito] = [{ ativa: b.ativa === true, ...(b.ativa === true && e.teste_ate && e.teste_ate < diaEm(0) && { teste_ate: null }), ...(b.ativa === true && e.etapa === 'bloqueado' && { etapa: '', etapa_desde: null }) }, b.ativa === true ? 'Empresa desbloqueada' : 'Empresa bloqueada'];
  else if (b.acao === 'definir_teste') {
    exige(e.codigo !== 'syncronag' && !e.excluida, 'Esta empresa não pode ficar em teste.');
    const ate = b.dias === null ? null : diaEm(prazo(b.dias), e.teste_ate);
    exige(dev(eu) || !ate || ate <= diaEm(TESTE_AJUDANTE), `Você pode dar até ${TESTE_AJUDANTE} dias de teste, contando de hoje. Para mais, peça ao Desenvolvedor.`);
    [novo, feito] = [{ teste_ate: ate, ativa: true }, ate ? `Teste até ${br(ate)}` : 'Virou cliente, sem prazo de teste'];
  }
  else if (b.acao === 'excluir_empresa') [novo, feito] = [{ excluida: true, excluir_em: new Date(Date.now() + DIAS * 864e5).toISOString() }, `Empresa excluída. Os dados saem em ${DIAS} dias`];
  else if (b.acao === 'restaurar_empresa') [novo, feito] = [{ excluida: false, excluir_em: null }, 'Exclusão da empresa desfeita'];
  else if (b.acao === 'editar_empresa') {
    const nome = texto(b.nome, 80);
    exige(nome, 'Informe o nome da empresa.');
    if ('cnpj' in b && texto(b.cnpj, 30) !== e.cnpj) await conferirDocumento(texto(b.cnpj, 30), e.codigo);
    [novo, feito] = [{ nome, ...ficha(b) }, 'Informações da empresa alteradas'];
  } else return;
  if (b.acao === 'excluir_empresa' && e.excluida) return {};
  const mudou = Object.keys(novo).filter((k) => novo[k] !== e[k]);
  if (!mudou.length) return {};
  certo(await db.from('empresas').update(novo).eq('codigo', e.codigo));
  if (b.acao === 'excluir_empresa') await baixar(eu, { empresa: e.codigo, tipo: 'excluir_empresa' });
  // as observações são internas do suporte e o ADM lê a auditoria: registra só que mudaram
  const lado = (o: any) => Object.fromEntries(mudou.map((k) => [k, k === 'observacoes' ? '(interno)' : o[k]]));
  const editou = b.acao === 'editar_empresa';
  await auditar(eu, e.codigo, feito, editou ? lado(e) : undefined, editou ? lado(novo) : undefined);
  return {};
}

/** Logo da empresa: o ADM (ou TI) cuida da sua; o suporte, da de qualquer cliente. O app já manda a imagem reduzida. */
async function definirLogo(eu: Perfil, b: any) {
  const empresa = eu.papel === 'SUPORTE' ? String(b.empresa ?? '') : eu.empresa;
  const e = achar(await db.from('empresas').select('codigo').eq('codigo', empresa).maybeSingle());
  exige(e, 'Empresa não encontrada.');
  if (!b.imagem) certo(await db.from('empresas_logo').delete().eq('empresa', empresa));
  else {
    const imagem = String(b.imagem);
    exige(imagem.length <= 120000 && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(imagem), 'Não foi possível usar esta imagem. Tente outra, em PNG ou JPG.');
    certo(await db.from('empresas_logo').upsert({ empresa, imagem, alterado_em: new Date().toISOString() }));
  }
  await auditar(eu, empresa, b.imagem ? 'Logo da empresa alterado' : 'Logo da empresa removido');
  return {};
}

// ---------- Código no celular: suporte, Diretoria, Coordenadoria e Escritório ----------
const resumo = async (v: unknown) => {
  const limpo = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(limpo)))].map((n) => n.toString(16).padStart(2, '0')).join('');
};
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
async function novosCodigos(eu: Perfil) {
  const codigos = Array.from({ length: 8 }, () => {
    const s = [...crypto.getRandomValues(new Uint32Array(10))].map((n) => LETRAS[n % LETRAS.length]).join('');
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });
  certo(await db.from('codigos_reserva').delete().eq('usuario', eu.id));
  certo(await db.from('codigos_reserva').insert(await Promise.all(codigos.map(async (c) => ({ usuario: eu.id, resumo: await resumo(c) })))));
  return codigos;
}
const celulares = async (id: string) => certo(await db.auth.admin.mfa.listFactors({ userId: id }))!.factors.filter((f) => f.status === 'verified');
const desligar = async (eu: Perfil, id: string) => { certo(await db.auth.admin.mfa.deleteFactor({ id, userId: eu.id })); };

async function doCodigo(eu: Perfil, b: any) {
  const lista = await celulares(eu.id), este = lista.find((f) => f.id === b.id);
  if (b.acao === 'ativar_celular') {
    exige(este, 'Este celular ainda não foi confirmado.');
    await auditar(eu, eu.empresa, `Código no celular ativado para ${marca(eu)}: ${este!.friendly_name}`);
    const { count } = await db.from('codigos_reserva').select('resumo', { count: 'exact', head: true }).eq('usuario', eu.id);
    return { codigos: count && lista.length > 1 ? null : await novosCodigos(eu) };
  }
  if (b.acao === 'novos_codigos') {
    exige(lista.length, 'Ative primeiro o código no celular.');
    const codigos = await novosCodigos(eu);
    await auditar(eu, eu.empresa, `Novos códigos reserva para ${marca(eu)}`);
    return { codigos };
  }
  exige(este, 'Este celular já foi removido.');
  exige(lista.length > 1, 'O código no celular é obrigatório para você. Adicione outro celular antes de remover este.');
  await desligar(eu, este!.id);
  await auditar(eu, eu.empresa, `Código no celular removido de ${marca(eu)}: ${este!.friendly_name}`);
  return {};
}
/** Sem o celular: um código guardado desliga a exigência, e a pessoa ativa de novo. */
async function usarReserva(eu: Perfil, b: any) {
  const usado = certo(await db.from('codigos_reserva').delete().eq('usuario', eu.id).eq('resumo', await resumo(b.codigo)).select('resumo'));
  exige(usado?.length, 'Código reserva incorreto ou já usado.');
  for (const f of await celulares(eu.id)) await desligar(eu, f.id);
  certo(await db.from('codigos_reserva').delete().eq('usuario', eu.id));
  await auditar(eu, eu.empresa, `${marca(eu)} entrou com código reserva. Código no celular desativado`);
  return {};
}
/** Nível da sessão, de dentro do token que getUser já conferiu. */
const nivel = (token: string) => {
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal; } catch { return 'aal1'; }
};

const CONTA = ['minha_conta', 'pedir_exclusao'];
const CELULAR = ['ativar_celular', 'novos_codigos', 'remover_celular'];
const EMPRESA = ['pedir_plugin', 'pedir_selo'];
const USUARIOS = ['criar_usuario', 'ativar_usuario', 'liberar_acesso', 'trocar_senha', 'mudar_funcao', 'excluir_usuario', 'restaurar_usuario', 'zerar_codigo'];

/** O que o ajudante não decide sozinho. Vazio: pode fazer. */
async function pedeAutorizacao(eu: Perfil, b: any): Promise<{ empresa: string | null; descricao: string } | null> {
  if (eu.papel !== 'SUPORTE' || dev(eu)) return null;
  const acao = String(b?.acao ?? ''), empresa = async (c: unknown) => { const { data } = await db.from('empresas').select('codigo,nome').eq('codigo', String(c)).maybeSingle<any>(); exige(data && data.codigo !== 'syncronag', 'Empresa não encontrada.'); return data; };
  exige(!['salvar_satelite', 'salvar_financeiro', 'registrar_pagamento'].includes(acao), SO_DEV);
  if (acao === 'excluir_empresa' || (acao === 'ativar_empresa' && b.ativa !== true)) { const e = await empresa(b.empresa); return { empresa: e.codigo, descricao: `${acao === 'excluir_empresa' ? 'Excluir' : 'Bloquear'} ${e.nome}` }; }
  if (acao === 'aviso_grupo') { const n = Array.isArray(b.empresas) ? b.empresas.length : 0; exige(n && texto(b.titulo, 100) && texto(b.texto, 2000), 'Escolha os clientes e preencha a mensagem.'); return { empresa: null, descricao: `Aviso em grupo para ${n} ${n === 1 ? 'cliente' : 'clientes'}: ${texto(b.titulo, 100)}` }; }
  if (acao === 'voltar_copia') {
    const e = await empresa(b.empresa), { data: c } = await db.from('copias').select('ate').eq('id', Number(b.copia)).eq('empresa', e.codigo).maybeSingle<any>();
    exige(c, 'Esta cópia não existe mais.');
    return { empresa: e.codigo, descricao: `Voltar os mapas de ${e.nome} para a cópia de ${new Date(c.ate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })}` };
  }
  if (acao === 'zerar_codigo') {
    const p = achar(await db.from('perfis').select(COLUNAS).eq('id', String(b.id)).maybeSingle<Perfil>());
    if (p?.papel !== 'ADM') return null;
    exige(b.telefone === true && b.dados === true && texto(b.motivo, 200), 'Marque o que você conferiu e escreva o motivo.');
    const e = await empresa(p.empresa);
    return { empresa: e.codigo, descricao: `Zerar o código de ${marca(p)}, ${FUNCOES[p.funcao].nome} de ${e.nome}` };
  }
  return null;
}
async function pedirAutorizacao(eu: Perfil, b: any, x: { empresa: string | null; descricao: string }) {
  const ja = achar(await db.from('autorizacoes').select('id').match({ status: 'aberto', ...(x.empresa && { empresa: x.empresa }), descricao: x.descricao }).limit(1));
  if (ja?.length) return x.descricao;
  const { pedido_motivo, aplicativo: _, ...pedido } = b;
  certo(await db.from('autorizacoes').insert({ empresa: x.empresa, pedido, descricao: x.descricao.slice(0, 300), motivo: texto(pedido_motivo ?? b.motivo, 500), por: eu.id, por_nome: eu.nome }));
  await auditar(eu, 'syncronag', `Pediu autorização: ${x.descricao}`);
  alertar('Pedido de autorização', `${eu.nome}: ${x.descricao}.`);
  return x.descricao;
}
async function responderAutorizacao(eu: Perfil, b: any, token: string, agente: string) {
  exige(dev(eu), SO_DEV);
  const muda = (de: string, para: string) => db.from('autorizacoes').update({ status: para, respondido_em: para === 'aberto' ? null : new Date().toISOString(), resposta: para === 'aberto' ? '' : texto(b.resposta, 300) }).eq('id', String(b.id)).eq('status', de).select('*');
  // marca antes de fazer: dois toques não fazem duas vezes
  const p = certo(await muda('aberto', b.sim === true ? 'autorizado' : 'negado'))?.[0] as any;
  exige(p, 'Este pedido já foi respondido.');
  if (b.sim === true) try { await executar(eu, p.pedido, token, agente); } catch (e) { await muda('autorizado', 'aberto'); throw e; }
  await auditar(eu, 'syncronag', `${b.sim === true ? 'Autorizou' : 'Negou'} o pedido de ${p.por_nome}: ${p.descricao}`);
  return {};
}

async function executar(eu: Perfil, b: any, token: string, agente: string) {
  const acao = String(b?.acao ?? '');
  if (acao === 'responder_autorizacao') return await responderAutorizacao(eu, b, token, agente);
  const falta = await pedeAutorizacao(eu, b);
  if (falta) return { pedido: await pedirAutorizacao(eu, b, falta) };
  let r: unknown;
  if (CONTA.includes(acao)) r = await daConta(eu, b);
  else if (acao === 'trocar_minha_senha') r = await trocarMinhaSenha(eu, b, token, agente);
  else if (CELULAR.includes(acao)) {
    exige(eu.papel !== 'TECNICO', 'Operador e visitante não usam código no celular.');
    r = await doCodigo(eu, b);
  }
  else if (EMPRESA.includes(acao)) {
    // o plugin é pedido por quem usa: o Escritório. A auditoria com selo continua com a chefia
    exige(eu.papel === 'ADM' || (eu.papel === 'EDITOR' && acao === 'pedir_plugin'), 'Você não tem permissão para isso.');
    r = await daEmpresa(eu, b);
  } else if (acao === 'definir_logo') {
    exige(['ADM', 'EDITOR', 'SUPORTE'].includes(eu.papel), 'Você não tem permissão para isso.');
    r = await definirLogo(eu, b);
  } else if (USUARIOS.includes(acao)) {
    exige(['ADM', 'EDITOR', 'SUPORTE'].includes(eu.papel), 'Você não tem permissão para isso.');
    r = await dosUsuarios(eu, b);
  } else {
    exige(eu.papel === 'SUPORTE', 'Só o suporte pode fazer isso.');
    r = await doSuporte(eu, b);
  }
  exige(r, 'Ação desconhecida.');
  return r;
}

Deno.serve(async (req) => {
  const responde = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responde(405, { erro: 'Método não permitido.' });
  let entrando = false;
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const b = await req.json();
    entrando = b?.acao === 'entrar' || b?.acao === 'entrar_visita';
    // o nome do aparelho, para a lista de aparelhos conectados
    const agente = `${(req.headers.get('User-Agent') ?? '').slice(0, 250)}${b?.aplicativo === true ? ' SyncronagMapsApp' : ''}`;
    if (b?.acao === 'recuperar_acesso') return responde(200, await recuperar(b, req.headers.get('cf-connecting-ip') ?? (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()));
    if (b?.acao === 'pedir_acesso') return responde(200, await pedirAcesso(b, req.headers.get('cf-connecting-ip') ?? (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()));
    if (b?.acao === 'entrar_visita') return responde(200, await entrarVisita(b, agente, req.headers.get('cf-connecting-ip') ?? (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()));
    if (b?.acao === 'entrar') return responde(200, await entrar(b, agente));
    const { data, error: semConta } = await db.auth.getUser(token);
    if (semConta && (!semConta.status || semConta.status >= 500)) throw semConta;
    if (!data?.user) return responde(401, { erro: 'Entre de novo na sua conta.' });
    const eu = achar(await db.from('perfis').select(`${COLUNAS},ativo,vence_em,empresas(ativa,excluida)`).eq('id', data.user.id).maybeSingle<any>());
    if (!eu?.ativo || (eu.vence_em && Date.parse(eu.vence_em) <= Date.now()) || !eu.empresas?.ativa || eu.empresas.excluida) return responde(403, { erro: 'Acesso bloqueado.' });
    if (eu.papel === 'SUPORTE' && deMao(b, agente)) return responde(403, { erro: SO_PC });
    if (nivel(token) !== 'aal2' && ((await celulares(eu.id)).length || certo(await db.rpc('codigo_exigido', { p_id: eu.id })))) {
      if (b?.acao === 'usar_codigo_reserva') return responde(200, await usarReserva(eu, b));
      return responde(403, { erro: 'Digite o código do celular.' });
    }
    return responde(200, await executar(eu, b, token, agente));
  } catch (e) {
    if (e instanceof Recusa) return responde(400, { erro: e.message });
    const plano = /LIMITE_PLANO\|(\d+)/.exec(String((e as any)?.message ?? ''));
    if (plano) return responde(400, { erro: `O contrato vai até ${plano[1]} pessoas, sem contar visitantes. Exclua quem saiu ou peça mais ao suporte.` });
    const cheio = /LIMITE_([A-Z]+)/.exec(String((e as any)?.message ?? ''));
    if (cheio) return responde(400, { erro: `A empresa já tem ${CHEIO[cheio[1]]}, que é o limite. Exclua um antes.` });
    console.error(e);
    // antes, quem digitava a senha certa durante uma falha lia "senha incorreta"
    return responde(500, { erro: entrando ? 'O servidor não respondeu agora. Não é a sua senha: espere um minuto e tente de novo.' : 'Erro no servidor. Tente de novo.' });
  }
});
