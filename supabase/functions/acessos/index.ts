// Cria e bloqueia empresas e usuários. Única porta de escrita para `empresas` e `perfis`.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

class Recusa extends Error {}
const exige = (ok: unknown, msg: string) => { if (!ok) throw new Recusa(msg); };
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
// mesma regra de src/session.ts
const codigo = (v: unknown, extra = '') => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

// mesmos códigos de src/plugins.ts
const PLUGINS: Record<string, string> = { trajeto: 'Rotas', locais: 'Locais e áreas especiais' };

type Perfil = { id: string; empresa: string; papel: string; nome: string; login: string };

const FICHA = { responsavel: 80, cargo: 60, telefone: 30, email: 120, cnpj: 20, observacoes: 2000 };
const ficha = (b: any) => Object.fromEntries(Object.entries(FICHA).map(([k, max]) => [k, texto(b[k], max)]));

async function auditar(eu: Perfil, empresa: string, alvo: string, antes?: unknown, depois?: unknown) {
  const { error } = await db.from('auditoria').insert({ empresa, por: eu.id, por_nome: eu.nome, papel: eu.papel, tipo: 'acesso', alvo: alvo.slice(0, 200), antes, depois });
  if (error) console.error(error);
}

async function criarUsuario(empresa: string, papel: string, u: any) {
  const login = codigo(u?.login, '.'), nome = texto(u?.nome, 80), senha = String(u?.senha ?? '');
  exige(nome, 'Informe o nome.');
  exige(/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(login) && login.length <= 40, 'Usuário inválido. Use letras, números, ponto ou hífen.');
  exige(senha.length >= 8 && senha.length <= 72, 'A senha precisa ter de 8 a 72 caracteres.');
  const { data: ja } = await db.from('perfis').select('id').eq('empresa', empresa).eq('login', login).maybeSingle();
  exige(!ja, 'Este usuário já existe na empresa.');
  const { data, error } = await db.auth.admin.createUser({ email: `${login}@${empresa}.syncronag.app`, password: senha, email_confirm: true });
  if (error) throw error.code === 'weak_password' ? new Recusa('Senha fraca. Misture letras e números.') : error;
  const { error: e2 } = await db.from('perfis').insert({ id: data.user.id, empresa, login, nome, papel });
  if (e2) {
    await db.auth.admin.deleteUser(data.user.id);
    throw e2;
  }
  return { empresa, login, nome };
}

async function executar(eu: Perfil, b: any) {
  const suporte = eu.papel === 'SUPORTE';

  // cada um muda o próprio nome e usuário; a empresa não muda
  if (b.acao === 'minha_conta') {
    const login = codigo(b.login, '.'), nome = texto(b.nome, 80);
    exige(nome, 'Informe o seu nome.');
    exige(/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(login) && login.length <= 40, 'Usuário inválido. Use letras, números, ponto ou hífen.');
    if (login === eu.login && nome === eu.nome) return { login };
    if (login !== eu.login) {
      const { data: ja } = await db.from('perfis').select('id').eq('empresa', eu.empresa).eq('login', login).maybeSingle();
      exige(!ja, 'Este usuário já existe na empresa. Escolha outro.');
      const { error } = await db.auth.admin.updateUserById(eu.id, { email: `${login}@${eu.empresa}.syncronag.app`, email_confirm: true });
      if (error) throw error;
    }
    const { error } = await db.from('perfis').update({ login, nome }).eq('id', eu.id);
    if (error) {
      await db.auth.admin.updateUserById(eu.id, { email: `${eu.login}@${eu.empresa}.syncronag.app`, email_confirm: true });
      throw error;
    }
    await auditar(eu, eu.empresa, 'Dados da própria conta alterados', { nome: eu.nome, usuario: eu.login }, { nome, usuario: login });
    return { login };
  }
  exige(suporte || eu.papel === 'ADM', 'Você não tem permissão para isso.');

  if (b.acao === 'criar_empresa') {
    exige(suporte, 'Só o suporte libera empresas.');
    const nome = texto(b.nome, 80), cod = codigo(nome).slice(0, 60).replace(/-+$/, '');
    exige(cod, 'Informe o nome da empresa.');
    exige(!/^syncronag-?maps$/.test(cod), 'Este nome é reservado ao suporte.');
    const { error } = await db.from('empresas').insert({ codigo: cod, nome, ...ficha(b) });
    if (error) throw error.code === '23505' ? new Recusa('Já existe uma empresa com este nome. Veja também as excluídas.') : error;
    try {
      const novo = await criarUsuario(cod, 'ADM', b.adm);
      await auditar(eu, cod, `Empresa liberada, com o administrador ${novo.nome} (${novo.login})`);
      return novo;
    } catch (e) {
      await db.from('empresas').delete().eq('codigo', cod);
      throw e;
    }
  }
  if (b.acao === 'pedir_plugin') {
    exige(eu.papel === 'ADM', 'Só o administrador pede plugins.');
    const plugin = String(b.plugin), nome = PLUGINS[plugin];
    exige(nome, 'Plugin desconhecido.');
    const { data: atual } = await db.from('plugins').select('status').eq('empresa', eu.empresa).eq('plugin', plugin).maybeSingle();
    if (atual?.status === 'ativo' || atual?.status === 'pedido') return {};
    const { error } = await db.from('plugins').upsert({ empresa: eu.empresa, plugin, status: 'pedido', pedido_por: eu.nome, alterado_em: new Date().toISOString() });
    if (error) throw error;
    await auditar(eu, eu.empresa, `Pediu o plugin ${nome}`);
    return {};
  }
  if (['definir_plugin', 'ativar_empresa', 'editar_empresa', 'excluir_empresa', 'restaurar_empresa', 'enviar_aviso'].includes(b.acao)) {
    exige(suporte, 'Só o suporte pode fazer isso.');
    const { data: e } = await db.from('empresas').select('*').eq('codigo', String(b.empresa)).maybeSingle<any>();
    exige(e, 'Empresa não encontrada.');
    exige(e.codigo !== 'syncronag', 'A pasta do suporte não pode ser alterada.');

    if (b.acao === 'definir_plugin') {
      const plugin = String(b.plugin), nome = PLUGINS[plugin], ativo = b.ativo === true;
      exige(nome, 'Plugin desconhecido.');
      const { error } = await db.from('plugins').upsert({ empresa: e.codigo, plugin, status: ativo ? 'ativo' : 'inativo', alterado_em: new Date().toISOString() });
      if (error) throw error;
      await auditar(eu, e.codigo, `Plugin ${nome} ${ativo ? 'ativado' : 'desativado'}`);
      if (ativo) await db.from('avisos').insert({ empresa: e.codigo, titulo: 'Plugin ativado', texto: `O plugin ${nome} está pronto para uso. Abra o menu, Plugins.`, para: 'ADM', por_nome: eu.nome });
      return {};
    }
    if (b.acao === 'enviar_aviso') {
      const titulo = texto(b.titulo, 100), corpo = texto(b.texto, 2000), para = b.para === 'ADM' ? 'ADM' : 'TODOS';
      exige(titulo && corpo, 'Preencha o título e a mensagem.');
      const { error } = await db.from('avisos').insert({ empresa: e.codigo, titulo, texto: corpo, para, por_nome: eu.nome });
      if (error) throw error;
      await auditar(eu, e.codigo, `Notificação enviada: ${titulo}`);
      return {};
    }
    let novo: Record<string, unknown>, texto_: string;
    if (b.acao === 'ativar_empresa') [novo, texto_] = [{ ativa: b.ativa === true }, b.ativa === true ? 'Empresa desbloqueada' : 'Empresa bloqueada'];
    else if (b.acao === 'excluir_empresa') [novo, texto_] = [{ excluida: true }, 'Empresa excluída'];
    else if (b.acao === 'restaurar_empresa') [novo, texto_] = [{ excluida: false }, 'Empresa restaurada'];
    else {
      const nome = texto(b.nome, 80);
      exige(nome, 'Informe o nome da empresa.');
      [novo, texto_] = [{ nome, ...ficha(b) }, 'Informações da empresa alteradas'];
    }
    const mudou = Object.keys(novo).filter((k) => novo[k] !== e[k]);
    if (!mudou.length) return {};
    const { error } = await db.from('empresas').update(novo).eq('codigo', e.codigo);
    if (error) throw error;
    // as observações são internas do suporte e o ADM lê a auditoria: registra só que mudaram
    const lado = (o: any) => Object.fromEntries(mudou.map((k) => [k, k === 'observacoes' ? '(interno)' : o[k]]));
    await auditar(eu, e.codigo, texto_, b.acao === 'editar_empresa' ? lado(e) : undefined, b.acao === 'editar_empresa' ? lado(novo) : undefined);
    return {};
  }
  if (b.acao === 'criar_usuario') {
    const empresa = suporte ? String(b.empresa) : eu.empresa;
    const papel = empresa === 'syncronag' ? 'SUPORTE' : suporte && b.papel === 'ADM' ? 'ADM' : 'TECNICO';
    const { data } = await db.from('empresas').select('codigo').eq('codigo', empresa).maybeSingle();
    exige(data, 'Empresa não encontrada.');
    const novo = await criarUsuario(empresa, papel, b);
    await auditar(eu, empresa, `Usuário ${novo.nome} (${novo.login}) liberado como ${papel === 'TECNICO' ? 'técnico / visitante' : papel === 'ADM' ? 'administrador' : 'suporte'}`);
    return novo;
  }
  if (b.acao === 'ativar_usuario' || b.acao === 'trocar_senha') {
    const { data: alvo } = await db.from('perfis').select('id,empresa,papel,nome,login').eq('id', String(b.id)).maybeSingle<Perfil>();
    exige(alvo && (suporte || (alvo.empresa === eu.empresa && alvo.papel === 'TECNICO')), 'Usuário não encontrado.');
    exige(alvo!.id !== eu.id, 'Use "Trocar minha senha" para a sua própria conta.');
    if (b.acao === 'ativar_usuario') {
      const { error } = await db.from('perfis').update({ ativo: b.ativo === true }).eq('id', alvo!.id);
      if (error) throw error;
      await auditar(eu, alvo!.empresa, `Usuário ${alvo!.nome} (${alvo!.login}) ${b.ativo === true ? 'desbloqueado' : 'bloqueado'}`);
      return {};
    }
    const senha = String(b.senha ?? '');
    exige(senha.length >= 8 && senha.length <= 72, 'A senha precisa ter de 8 a 72 caracteres.');
    const { error } = await db.auth.admin.updateUserById(alvo!.id, { password: senha });
    if (error) throw error.code === 'weak_password' ? new Recusa('Senha fraca. Misture letras e números.') : error;
    await db.from('perfis').update({ trocar_senha: true }).eq('id', alvo!.id);
    await auditar(eu, alvo!.empresa, `Nova senha gerada para ${alvo!.nome} (${alvo!.login})`);
    return {};
  }
  throw new Recusa('Ação desconhecida.');
}

Deno.serve(async (req) => {
  const responde = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responde(405, { erro: 'Método não permitido.' });
  try {
    const { data } = await db.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''));
    if (!data?.user) return responde(401, { erro: 'Entre de novo na sua conta.' });
    const { data: eu } = await db.from('perfis').select('id,empresa,papel,nome,login,ativo,empresas(ativa,excluida)').eq('id', data.user.id).maybeSingle<any>();
    if (!eu?.ativo || !eu.empresas?.ativa || eu.empresas.excluida) return responde(403, { erro: 'Acesso bloqueado.' });
    return responde(200, await executar(eu, await req.json()));
  } catch (e) {
    if (e instanceof Recusa) return responde(400, { erro: e.message });
    console.error(e);
    return responde(500, { erro: 'Erro no servidor. Tente de novo.' });
  }
});
