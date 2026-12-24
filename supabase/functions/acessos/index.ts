// Cria e bloqueia empresas e usuários. Única porta de escrita para `empresas` e `perfis`.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

class Recusa extends Error {}
const exige = (ok: unknown, msg: string) => { if (!ok) throw new Recusa(msg); };
const texto = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
// mesma regra de src/session.ts
const codigo = (v: unknown, extra = '') => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

type Perfil = { id: string; empresa: string; papel: string };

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
  return { empresa, login };
}

async function executar(eu: Perfil, b: any) {
  const suporte = eu.papel === 'SUPORTE';
  exige(suporte || eu.papel === 'ADM', 'Você não tem permissão para isso.');

  if (b.acao === 'criar_empresa') {
    exige(suporte, 'Só o suporte libera empresas.');
    const nome = texto(b.nome, 80), cod = codigo(nome).slice(0, 60).replace(/-+$/, '');
    exige(cod, 'Informe o nome da empresa.');
    exige(!/^syncronag-?maps$/.test(cod), 'Este nome é reservado ao suporte.');
    const { error } = await db.from('empresas').insert({ codigo: cod, nome, responsavel: texto(b.responsavel, 80), telefone: texto(b.telefone, 30) });
    if (error) throw error.code === '23505' ? new Recusa('Já existe uma empresa com este nome.') : error;
    try {
      return await criarUsuario(cod, 'ADM', b.adm);
    } catch (e) {
      await db.from('empresas').delete().eq('codigo', cod);
      throw e;
    }
  }
  if (b.acao === 'ativar_empresa') {
    exige(suporte, 'Só o suporte bloqueia empresas.');
    exige(b.empresa !== 'syncronag', 'A empresa do suporte não pode ser bloqueada.');
    const { error } = await db.from('empresas').update({ ativa: b.ativa === true }).eq('codigo', String(b.empresa));
    if (error) throw error;
    return {};
  }
  if (b.acao === 'criar_usuario') {
    const empresa = suporte ? String(b.empresa) : eu.empresa;
    const papel = empresa === 'syncronag' ? 'SUPORTE' : suporte && b.papel === 'ADM' ? 'ADM' : 'TECNICO';
    const { data } = await db.from('empresas').select('codigo').eq('codigo', empresa).maybeSingle();
    exige(data, 'Empresa não encontrada.');
    return await criarUsuario(empresa, papel, b);
  }
  if (b.acao === 'ativar_usuario' || b.acao === 'trocar_senha') {
    const { data: alvo } = await db.from('perfis').select('id,empresa,papel').eq('id', String(b.id)).maybeSingle<Perfil>();
    exige(alvo && (suporte || (alvo.empresa === eu.empresa && alvo.papel === 'TECNICO')), 'Usuário não encontrado.');
    exige(alvo!.id !== eu.id, 'Use "Trocar minha senha" para a sua própria conta.');
    if (b.acao === 'ativar_usuario') {
      const { error } = await db.from('perfis').update({ ativo: b.ativo === true }).eq('id', alvo!.id);
      if (error) throw error;
      return {};
    }
    const senha = String(b.senha ?? '');
    exige(senha.length >= 8 && senha.length <= 72, 'A senha precisa ter de 8 a 72 caracteres.');
    const { error } = await db.auth.admin.updateUserById(alvo!.id, { password: senha });
    if (error) throw error.code === 'weak_password' ? new Recusa('Senha fraca. Misture letras e números.') : error;
    await db.from('perfis').update({ trocar_senha: true }).eq('id', alvo!.id);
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
    const { data: eu } = await db.from('perfis').select('id,empresa,papel,ativo,empresas(ativa)').eq('id', data.user.id).maybeSingle<any>();
    if (!eu?.ativo || !eu.empresas?.ativa) return responde(403, { erro: 'Acesso bloqueado.' });
    return responde(200, await executar(eu, await req.json()));
  } catch (e) {
    if (e instanceof Recusa) return responde(400, { erro: e.message });
    console.error(e);
    return responde(500, { erro: 'Erro no servidor. Tente de novo.' });
  }
});
