import { useCallback, useEffect, useRef, useState } from 'react';
import { cloud } from './cloud';
import { isApp } from './native';
import { drop, keyOf, read, write } from './storage';

export type Role = 'SUPORTE' | 'ADM' | 'TI' | 'TECNICO' | 'VISITANTE';
export type User = { id: string; empresa: string; empresaNome: string; login: string; nome: string; papel: 'SUPORTE' | 'ADM' | 'TECNICO'; funcao?: Role; trocarSenha: boolean; /** Plugins ativos na empresa. */ plugins?: string[] };
/** `papel` é o poder; a função é o nome de quem o tem. Mesma lista de supabase/functions/acessos. */
export const ROLE: Record<string, string> = { SUPORTE: 'Suporte', ADM: 'Administrador', TI: 'TI', TECNICO: 'Técnico', VISITANTE: 'Visitante' };
export const ROLE_HINT: Record<string, string> = { ADM: 'desenha, cadastra e libera pessoas', TI: 'mesmo acesso do administrador', TECNICO: 'só visualiza', VISITANTE: 'só visualiza' };
export const roleOf = (u: User) => ROLE[u.funcao ?? u.papel];

const USER = 'syncronag-maps:user';

/** "Fazenda Boa Vista" vira "fazenda-boa-vista". Mesma regra de supabase/functions/acessos. */
export const code = (v: string, extra = '') => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

export async function signIn(empresa: string, login: string, password: string): Promise<string | null> {
  // o suporte pode entrar como "Syncronag" ou "Syncronag Maps"
  const company = code(empresa).replace(/^syncronag-?maps$/, 'syncronag');
  const email = `${code(login, '.')}@${company}.syncronag.app`;
  let { error } = await cloud!.auth.signInWithPassword({ email, password });
  // senha copiada de uma mensagem costuma vir com espaço sobrando
  if (error?.code === 'invalid_credentials' && password !== password.trim()) ({ error } = await cloud!.auth.signInWithPassword({ email, password: password.trim() }));
  if (!error) {
    cloud!.rpc('registrar_entrada', { aplicativo: isApp }).then(() => {});
    return null;
  }
  if (error.code === 'over_request_rate_limit') return 'Muitas tentativas. Espere alguns minutos.';
  if (error.code === 'invalid_credentials' || error.code === 'validation_failed') return 'Empresa, usuário ou senha incorretos.';
  return 'Não consegui conectar. Verifique a internet e tente de novo.';
}

/** Chama a função de servidor que cria e bloqueia acessos. Lança a mensagem pronta para a tela. */
export async function access(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await cloud!.functions.invoke('acessos', { body });
  if (!error) return data;
  const reply = await (error as any).context?.json?.().catch(() => null);
  throw new Error(reply?.erro ?? 'Não consegui conectar. Verifique a internet e tente de novo.');
}

/** Quem está usando o app. Guardado no aparelho para abrir sem internet. */
export function useSession() {
  const [user, setUser] = useState<User | null>(() => (cloud ? read(USER) : null));
  const [notice, setNotice] = useState('');
  const now = useRef(user);

  const set = (u: User | null) => {
    now.current = u;
    u ? write(USER, u) : drop(USER);
    setUser((old) => (JSON.stringify(old) === JSON.stringify(u) ? old : u));
  };

  /** Relê papel e bloqueio no servidor. */
  const refresh = useCallback(async () => {
    const { data: auth } = await cloud!.auth.getSession();
    if (!auth.session) return;
    const { data, error } = await cloud!.rpc('meu_perfil');
    if (error) return;
    if (data) {
      setNotice('');
      return set(data as User);
    }
    const old = now.current;
    await cloud!.auth.signOut({ scope: 'local' });
    // quem só consulta não fica com cópia; o ADM pode ter alterações não enviadas
    if (old && old.papel !== 'ADM') drop(keyOf(old.id));
    set(null);
    setNotice('Acesso bloqueado. Fale com o administrador da empresa ou com o suporte.');
  }, []);

  useEffect(() => {
    if (!cloud) return;
    const { data } = cloud.auth.onAuthStateChange((event, session) => {
      // adiado: o Supabase não permite novas chamadas dentro deste aviso
      setTimeout(() => {
        if (session) refresh();
        else if (event === 'SIGNED_OUT') set(null);
      });
    });
    const wake = () => { if (document.visibilityState === 'visible') refresh(); };
    const every = setInterval(wake, 60000);
    addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      data.subscription.unsubscribe();
      clearInterval(every);
      removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  const signOut = useCallback(async () => {
    const id = now.current?.id;
    const { error } = await cloud!.auth.signOut({ scope: 'local' });
    if (error) throw error;
    if (id) drop(keyOf(id));
    set(null);
  }, []);

  return { user, notice, refresh, signOut };
}
