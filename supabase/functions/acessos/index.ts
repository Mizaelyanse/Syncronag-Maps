// Única porta de escrita para empresas, perfis, plugins, avisos, pedidos e selos.
// Três camadas: qualquer usuário cuida da própria conta; o ADM (ou TI) cuida da empresa; o suporte cuida de tudo.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

class Recusa extends Error {}
const exige = (ok: unknown, msg: string) => { if (!ok) throw new Recusa(msg); };
const certo = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
// mesma regra de src/session.ts
const codigo = (v: unknown, extra = '') => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

// mesmos códigos de src/pluginCatalog.ts
const PLUGINS: Record<string, string> = { trajeto: 'Rotas', locais: 'Locais e áreas especiais' };
// função é o nome; papel é o poder. Mesma lista de src/session.ts
const FUNCOES: Record<string, { papel: string; nome: string }> = {
  ADM: { papel: 'ADM', nome: 'administrador' }, TI: { papel: 'ADM', nome: 'TI' },
  TECNICO: { papel: 'TECNICO', nome: 'técnico' }, VISITANTE: { papel: 'TECNICO', nome: 'visitante' },
  SUPORTE: { papel: 'SUPORTE', nome: 'suporte' },
};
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

async function criarUsuario(empresa: string, funcao: string, u: any) {
  const { login, nome } = conferirPessoa(u), senha = senhaValida(u?.senha), papel = FUNCOES[funcao].papel;
  const { data: ja } = await db.from('perfis').select('id').eq('empresa', empresa).eq('login', login).maybeSingle();
  exige(!ja, `O usuário ${login} já existe na empresa.`);
  const { data, error } = await db.auth.admin.createUser({ email: `${login}@${empresa}.syncronag.app`, password: senha, email_confirm: true });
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
    const { login, nome } = conferirPessoa(b);
    if (login === eu.login && nome === eu.nome) return { login };
    if (login !== eu.login) {
      const { data: ja } = await db.from('perfis').select('id').eq('empresa', eu.empresa).eq('login', login).maybeSingle();
      exige(!ja, 'Este usuário já existe na empresa. Escolha outro.');
      certo(await db.auth.admin.updateUserById(eu.id, { email: `${login}@${eu.empresa}.syncronag.app`, email_confirm: true }));
    }
    const { error } = await db.from('perfis').update({ login, nome }).eq('id', eu.id);
    if (error) {
      await db.auth.admin.updateUserById(eu.id, { email: `${eu.login}@${eu.empresa}.syncronag.app`, email_confirm: true });
      throw error;
    }
    await auditar(eu, eu.empresa, 'Dados da própria conta alterados', { nome: eu.nome, usuario: eu.login }, { nome, usuario: login });
    return { login };
  }
  if (b.acao === 'pedir_exclusao') {
    exige(eu.papel !== 'SUPORTE', 'O suporte exclui direto pela pasta da empresa.');
    const motivo = texto(b.motivo, 500);
    if (b.tipo === 'empresa') {
      exige(eu.papel === 'ADM', 'Só o administrador pede a exclusão da empresa.');
      const { data: ja } = await db.from('pedidos').select('id').match({ empresa: eu.empresa, tipo: 'excluir_empresa', status: 'aberto' }).limit(1);
      if (ja?.length) return {};
      await pedir(eu, { tipo: 'excluir_empresa', motivo });
      await auditar(eu, eu.empresa, 'Pediu a exclusão da empresa');
      return {};
    }
    const id = String(b.id ?? eu.id);
    exige(id === eu.id || eu.papel === 'ADM', 'Você só pode pedir a exclusão do seu perfil.');
    const { data: alvo } = await db.from('perfis').select(`${COLUNAS},excluir_em`).eq('id', id).eq('empresa', eu.empresa).maybeSingle<any>();
    exige(alvo && !alvo.excluir_em, 'Usuário não encontrado.');
    const { data: ja } = await db.from('pedidos').select('id').match({ tipo: 'excluir_perfil', perfil: id, status: 'aberto' }).limit(1);
    if (ja?.length) return {};
    await pedir(eu, { tipo: 'excluir_perfil', perfil: id, perfil_nome: marca(alvo), motivo });
    await auditar(eu, eu.empresa, `Pediu a exclusão do perfil de ${marca(alvo)}`);
    return {};
  }
}

// ---------- 2. ADM e TI: a própria empresa ----------
async function daEmpresa(eu: Perfil, b: any) {
  if (b.acao === 'pedir_plugin') {
    const plugin = String(b.plugin), nome = PLUGINS[plugin];
    exige(nome, 'Plugin desconhecido.');
    const { data: atual } = await db.from('plugins').select('status').eq('empresa', eu.empresa).eq('plugin', plugin).maybeSingle();
    if (atual?.status === 'ativo' || atual?.status === 'pedido') return {};
    await pedir(eu, { tipo: 'plugin', plugin });
    certo(await db.from('plugins').upsert({ empresa: eu.empresa, plugin, status: 'pedido', pedido_por: eu.nome, alterado_em: new Date().toISOString() }));
    await auditar(eu, eu.empresa, `Pediu o plugin ${nome}`);
    return {};
  }
  if (b.acao === 'pedir_selo') {
    const { de, ate } = periodo(b);
    const { data: ja } = await db.from('pedidos').select('id').match({ empresa: eu.empresa, tipo: 'selo', de, ate, status: 'aberto' }).limit(1);
    if (ja?.length) return {};
    await pedir(eu, { tipo: 'selo', de, ate, motivo: texto(b.motivo, 500) });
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
    exige(FUNCOES[funcao] && (funcao === 'SUPORTE') === (empresa === 'syncronag'), 'Função inválida.');
    exige(suporte || FUNCOES[funcao].papel === 'TECNICO', 'Administradores e TI são criados pelo suporte.');
    const { data } = await db.from('empresas').select('excluida').eq('codigo', empresa).maybeSingle();
    exige(data && !data.excluida, 'Empresa não encontrada.');
    const novo = await criarUsuario(empresa, funcao, b);
    await auditar(eu, empresa, `Usuário ${marca(novo)} liberado como ${FUNCOES[funcao].nome}`);
    return novo;
  }
  const { data: alvo } = await db.from('perfis').select(`${COLUNAS},excluir_em`).eq('id', String(b.id)).maybeSingle<any>();
  exige(alvo && (suporte || (alvo.empresa === eu.empresa && alvo.papel === 'TECNICO')), 'Usuário não encontrado.');
  exige(alvo.id !== eu.id, 'Use "Minha conta" para mudar o seu próprio acesso.');
  exige(!alvo.excluir_em || b.acao === 'restaurar_usuario', 'Este perfil está em exclusão. Desfaça a exclusão antes.');

  if (b.acao === 'ativar_usuario') {
    certo(await db.from('perfis').update({ ativo: b.ativo === true }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Usuário ${marca(alvo)} ${b.ativo === true ? 'desbloqueado' : 'bloqueado'}`);
    return {};
  }
  if (b.acao === 'trocar_senha') {
    const { error } = await db.auth.admin.updateUserById(alvo.id, { password: senhaValida(b.senha) });
    if (error) throw fraca(error);
    certo(await db.from('perfis').update({ trocar_senha: true }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Nova senha gerada para ${marca(alvo)}`);
    return {};
  }
  exige(suporte, 'Só o suporte pode fazer isso.');
  const outroAdm = async () => {
    const { count } = await db.from('perfis').select('id', { count: 'exact', head: true }).eq('empresa', alvo.empresa).eq('papel', alvo.papel).eq('ativo', true).neq('id', alvo.id);
    return (count ?? 0) > 0;
  };
  if (b.acao === 'mudar_funcao') {
    const funcao = String(b.funcao);
    exige(FUNCOES[funcao] && funcao !== 'SUPORTE' && alvo.papel !== 'SUPORTE', 'Função inválida.');
    if (funcao === alvo.funcao) return {};
    exige(alvo.papel !== 'ADM' || FUNCOES[funcao].papel === 'ADM' || (await outroAdm()), 'É a única pessoa com acesso de administrador. Libere outra antes.');
    certo(await db.from('perfis').update({ funcao, papel: FUNCOES[funcao].papel }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Função de ${marca(alvo)} alterada de ${FUNCOES[alvo.funcao].nome} para ${FUNCOES[funcao].nome}`);
    return {};
  }
  if (b.acao === 'excluir_usuario') {
    exige(alvo.papel === 'TECNICO' || (await outroAdm()), alvo.papel === 'ADM' ? 'É a única pessoa com acesso de administrador. Libere outra antes, ou exclua a empresa.' : 'É a única pessoa do suporte.');
    const quando = new Date(Date.now() + DIAS * 864e5);
    certo(await db.from('perfis').update({ ativo: false, excluir_em: quando.toISOString() }).eq('id', alvo.id));
    await baixar(eu, { tipo: 'excluir_perfil', perfil: alvo.id });
    await auditar(eu, alvo.empresa, `Perfil de ${marca(alvo)} excluído. Os dados saem em ${DIAS} dias`);
    if (alvo.papel !== 'SUPORTE') await avisarAdm(eu, alvo.empresa, 'Perfil excluído', `O perfil de ${alvo.nome} foi excluído e já não entra no sistema. Os dados pessoais saem de vez em ${quando.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Até lá, o suporte pode desfazer.`);
    return {};
  }
  if (b.acao === 'restaurar_usuario') {
    certo(await db.from('perfis').update({ ativo: true, excluir_em: null }).eq('id', alvo.id));
    await auditar(eu, alvo.empresa, `Exclusão do perfil de ${marca(alvo)} desfeita`);
    return {};
  }
}

// ---------- 3. Suporte ----------
async function criarEmpresa(eu: Perfil, b: any) {
  const nome = texto(b.nome, 80), cod = codigo(nome).slice(0, 60).replace(/-+$/, '');
  exige(cod, 'Informe o nome da empresa.');
  exige(!/^syncronag-?maps$/.test(cod), 'Este nome é reservado ao suporte.');
  const pessoas: any[] = Array.isArray(b.pessoas) ? b.pessoas : [{ ...b.adm, funcao: 'ADM' }];
  exige(pessoas.length >= 1 && pessoas.length <= 20, 'Cadastre de 1 a 20 pessoas.');
  exige(pessoas.every((p) => FUNCOES[p?.funcao] && p.funcao !== 'SUPORTE'), 'Escolha a função de cada pessoa.');
  exige(pessoas.some((p) => FUNCOES[p.funcao].papel === 'ADM'), 'Cadastre pelo menos um administrador ou TI.');
  // confere tudo antes de gravar qualquer coisa
  const logins = pessoas.map((p) => { senhaValida(p.senha); return conferirPessoa(p).login; });
  exige(new Set(logins).size === logins.length, 'Há duas pessoas com o mesmo usuário.');

  const dados = ficha(b);
  dados.responsavel ||= texto(pessoas.find((p) => FUNCOES[p.funcao].papel === 'ADM').nome, 80);
  const { error } = await db.from('empresas').insert({ codigo: cod, nome, ...dados });
  if (error) throw error.code === '23505' ? new Recusa('Já existe uma empresa com este nome. Veja também as excluídas.') : error;
  const feitas: Awaited<ReturnType<typeof criarUsuario>>[] = [];
  try {
    for (const p of pessoas) feitas.push(await criarUsuario(cod, p.funcao, p));
  } catch (e) {
    for (const f of feitas) await db.auth.admin.deleteUser(f.id);
    await db.from('empresas').delete().eq('codigo', cod);
    throw e;
  }
  await auditar(eu, cod, 'Empresa liberada');
  for (const f of feitas) await auditar(eu, cod, `Usuário ${marca(f)} liberado como ${FUNCOES[f.funcao].nome}`);
  return { empresa: cod, login: feitas[0].login, pessoas: feitas.map(({ login, nome, funcao }) => ({ login, nome, funcao })) };
}

async function doSuporte(eu: Perfil, b: any) {
  if (b.acao === 'criar_empresa') return await criarEmpresa(eu, b);

  if (b.acao === 'recusar_pedido') {
    const { data: p } = await db.from('pedidos').select('*').eq('id', String(b.id)).eq('status', 'aberto').maybeSingle<any>();
    exige(p, 'Este pedido já foi respondido.');
    const resposta = texto(b.resposta, 500);
    exige(resposta, 'Escreva o motivo da recusa. O cliente vai receber.');
    await baixar(eu, { id: p.id }, 'recusado', resposta);
    if (p.tipo === 'plugin') certo(await db.from('plugins').update({ status: 'inativo', alterado_em: new Date().toISOString() }).match({ empresa: p.empresa, plugin: p.plugin, status: 'pedido' }));
    const oque = { plugin: `plugin ${PLUGINS[p.plugin] ?? ''}`, excluir_perfil: `exclusão do perfil de ${p.perfil_nome}`, excluir_empresa: 'exclusão da empresa', selo: 'auditoria com selo' }[p.tipo as string];
    await auditar(eu, p.empresa, `Pedido recusado: ${oque}`);
    await avisarAdm(eu, p.empresa, 'Pedido não atendido', `Seu pedido de ${oque} não foi atendido. Motivo: ${resposta}`);
    return {};
  }

  const { data: e } = await db.from('empresas').select('*').eq('codigo', String(b.empresa)).maybeSingle<any>();
  exige(e, 'Empresa não encontrada.');

  if (b.acao === 'emitir_selo') {
    const { de, ate } = periodo(b);
    const { data, error } = await db.rpc('selar_auditoria', { p_empresa: e.codigo, p_de: `${de}T00:00:00-03:00`, p_ate: `${ate}T23:59:59.999-03:00`, p_por: eu.nome });
    if (error) throw /VAZIO/.test(error.message) ? new Recusa('Não há registros nesse período. Os dos últimos 6 minutos ainda não podem ser selados.') : error;
    if (b.pedido) await baixar(eu, { id: String(b.pedido), empresa: e.codigo, tipo: 'selo' });
    await auditar(eu, e.codigo, `Auditoria com selo ${data.codigo} emitida, de ${br(de)} a ${br(ate)}, ${data.qtd} registros`);
    if (e.codigo !== 'syncronag') await avisarAdm(eu, e.codigo, 'Auditoria com selo pronta', `A auditoria de ${br(de)} a ${br(ate)} foi emitida com o selo ${data.codigo}. Abra o menu, Auditoria, para ver e imprimir.`);
    return data;
  }

  exige(e.codigo !== 'syncronag', 'A pasta do suporte não pode ser alterada.');
  if (b.acao === 'definir_plugin') {
    const plugin = String(b.plugin), nome = PLUGINS[plugin], ativo = b.ativo === true;
    exige(nome, 'Plugin desconhecido.');
    certo(await db.from('plugins').upsert({ empresa: e.codigo, plugin, status: ativo ? 'ativo' : 'inativo', alterado_em: new Date().toISOString() }));
    if (ativo) await baixar(eu, { empresa: e.codigo, tipo: 'plugin', plugin });
    await auditar(eu, e.codigo, `Plugin ${nome} ${ativo ? 'ativado' : 'desativado'}`);
    if (ativo) await avisarAdm(eu, e.codigo, 'Plugin ativado', `O plugin ${nome} está pronto para uso. Abra o menu, Plugins.`);
    return {};
  }
  if (b.acao === 'enviar_aviso') {
    const titulo = texto(b.titulo, 100), corpo = texto(b.texto, 2000);
    exige(titulo && corpo, 'Preencha o título e a mensagem.');
    certo(await db.from('avisos').insert({ empresa: e.codigo, titulo, texto: corpo, para: b.para === 'ADM' ? 'ADM' : 'TODOS', categoria: CATEGORIAS.includes(b.categoria) ? b.categoria : 'geral', por_nome: eu.nome }));
    await auditar(eu, e.codigo, `Notificação enviada: ${titulo}`);
    return {};
  }

  let novo: Record<string, unknown>, feito: string;
  if (b.acao === 'ativar_empresa') [novo, feito] = [{ ativa: b.ativa === true }, b.ativa === true ? 'Empresa desbloqueada' : 'Empresa bloqueada'];
  else if (b.acao === 'excluir_empresa') [novo, feito] = [{ excluida: true, excluir_em: new Date(Date.now() + DIAS * 864e5).toISOString() }, `Empresa excluída. Os dados saem em ${DIAS} dias`];
  else if (b.acao === 'restaurar_empresa') [novo, feito] = [{ excluida: false, excluir_em: null }, 'Exclusão da empresa desfeita'];
  else if (b.acao === 'editar_empresa') {
    const nome = texto(b.nome, 80);
    exige(nome, 'Informe o nome da empresa.');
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
  const { data: e } = await db.from('empresas').select('codigo').eq('codigo', empresa).maybeSingle();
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

// ---------- Código no celular (só contas de suporte) ----------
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
  await desligar(eu, este!.id);
  if (lista.length === 1) certo(await db.from('codigos_reserva').delete().eq('usuario', eu.id));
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
const USUARIOS = ['criar_usuario', 'ativar_usuario', 'trocar_senha', 'mudar_funcao', 'excluir_usuario', 'restaurar_usuario'];

async function executar(eu: Perfil, b: any) {
  const acao = String(b?.acao ?? '');
  let r: unknown;
  if (CONTA.includes(acao)) r = await daConta(eu, b);
  else if (CELULAR.includes(acao)) {
    exige(eu.papel === 'SUPORTE', 'O código no celular é só para o suporte.');
    r = await doCodigo(eu, b);
  }
  else if (EMPRESA.includes(acao)) {
    exige(eu.papel === 'ADM', 'Só o administrador da empresa pode fazer isso.');
    r = await daEmpresa(eu, b);
  } else if (acao === 'definir_logo') {
    exige(eu.papel === 'ADM' || eu.papel === 'SUPORTE', 'Só o administrador da empresa pode fazer isso.');
    r = await definirLogo(eu, b);
  } else if (USUARIOS.includes(acao)) {
    exige(eu.papel === 'ADM' || eu.papel === 'SUPORTE', 'Você não tem permissão para isso.');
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
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
    const { data } = await db.auth.getUser(token);
    if (!data?.user) return responde(401, { erro: 'Entre de novo na sua conta.' });
    const { data: eu } = await db.from('perfis').select(`${COLUNAS},ativo,empresas(ativa,excluida)`).eq('id', data.user.id).maybeSingle<any>();
    if (!eu?.ativo || !eu.empresas?.ativa || eu.empresas.excluida) return responde(403, { erro: 'Acesso bloqueado.' });
    const b = await req.json();
    if (nivel(token) !== 'aal2' && (await celulares(eu.id)).length) {
      if (b?.acao === 'usar_codigo_reserva') return responde(200, await usarReserva(eu, b));
      return responde(403, { erro: 'Digite o código do celular.' });
    }
    return responde(200, await executar(eu, b));
  } catch (e) {
    if (e instanceof Recusa) return responde(400, { erro: e.message });
    console.error(e);
    return responde(500, { erro: 'Erro no servidor. Tente de novo.' });
  }
});
