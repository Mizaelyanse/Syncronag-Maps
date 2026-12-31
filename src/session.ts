import { truth } from './blame';
import { leaveAlerts } from './servico/alerts';
import { dropNotes } from './anota/store';
import { dropHerd } from './pecuaria/outbox';
import { deliverLeft } from './servico/store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cloud } from './cloud';
import { isApp, isMobile, VERSION } from './native';
import { drop, keyOf, dropOrders, trailKey, read, servicesKey, soilKey, dropWork, write } from './storage';

export type Role = 'SUPORTE' | 'DEV' | 'DIRETOR' | 'ADM' | 'TI' | 'EDITOR' | 'OPERADOR' | 'TECNICO' | 'VISITANTE';
export type User = { id: string; empresa: string; empresaNome: string; login: string; nome: string; /** Chefia que ainda não aceitou os termos. */ aceitarTermos?: boolean; /** Passou do que o contrato permite. */ excesso?: import('./limits').Excess | null; /** Contrato vencido: vê e não lança. */ parada?: 'consulta' | null; /** Só para a chefia: até quando está pago, quando já venceu. */ planoAte?: string | null; /** Onde a pessoa trabalha, escolhido pelo Escritório. */ meuSetor?: 'lavoura' | 'pecuaria' | 'completo'; /** O que a empresa contratou. */ setor?: 'lavoura' | 'pecuaria' | 'completo'; /** Fim do prazo do visitante. */ venceEm?: string | null; papel: 'SUPORTE' | 'ADM' | 'EDITOR' | 'TECNICO'; funcao?: Role; /** Grava nos mapas. Quem decide é o servidor. */ editaMapa?: boolean; trocarSenha: boolean; telefone?: string | null; /** Manda e também opera: um login só. */ opera?: boolean; /** Fazenda do contrato: o nome é com o suporte. */ principal?: string | null; /** Como a empresa trabalha: por data, no cronograma, ou pela Lista de serviços. */ jeito?: 'cronograma' | 'lista'; /** A hora da fazenda. */ fuso?: string; /** Plugins ativos na empresa. */ plugins?: string[]; /** Versão do logo da empresa, se houver. */ logo?: number | null };
/** `papel` é o poder; a função é o nome de quem o tem. Mesma lista de supabase/functions/acessos. */
export const ROLE: Record<string, string> = { SUPORTE: 'Suporte', /** O cliente só vê "suporte". */ DEV: 'Suporte', DIRETOR: 'Diretoria', ADM: 'Coordenadoria', TI: 'TI', EDITOR: 'Escritório', OPERADOR: 'Operador', TECNICO: 'Técnico', VISITANTE: 'Visitante' };
export const ROLE_HINT: Record<string, string> = { DIRETOR: 'o dono: decide, acompanha e autoriza', ADM: 'mesmo poder da Diretoria', TI: 'mesmo poder da Coordenadoria', EDITOR: 'organiza e confere: mapas, ordens e operadores', OPERADOR: 'vê os mapas e navega', TECNICO: 'só visualiza', VISITANTE: 'vê e navega por até 3 dias' };
import { canEdit, seesCosts } from './roles';
export { canEdit, seesCosts };
export const roleOf = (u: User) => ROLE[u.funcao ?? u.papel];

const USER = 'syncronag-maps:user';

/** "Fazenda Boa Vista" vira "fazenda-boa-vista". Mesma regra de supabase/functions/acessos. */
export const code = (v: string, extra = '') => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(new RegExp(`[^a-z0-9${extra}]+`, 'g'), '-').replace(/^[-.]+|[-.]+$/g, '');

/** Entra com a empresa e o número do visitante. */
export async function visitIn(empresa: string, numero: string): Promise<string | null> {
  try {
    const { error } = await cloud!.auth.setSession(await access({ acao: 'entrar_visita', empresa, numero, aplicativo: isApp }));
    if (error) throw new Error('Não consegui conectar. Verifique a internet e tente de novo.');
  } catch (e: any) { return truth(e.message); }
  cloud!.rpc('registrar_entrada', { aplicativo: isApp }).then(() => {});
  return null;
}

export async function signIn(empresa: string, usuario: string, password: string): Promise<string | null> {
  // quem confere é o servidor, que limita as tentativas
  const enter = async (senha: string) => {
    const s = await access({ acao: 'entrar', empresa, usuario, senha, aplicativo: isApp });
    const { error } = await cloud!.auth.setSession(s);
    if (error) throw new Error('Não consegui conectar. Verifique a internet e tente de novo.');
  };
  try {
    await enter(password).catch((e) => {
      // senha copiada de uma mensagem costuma vir com espaço sobrando
      if (password === password.trim() || !/incorretos/.test(e.message)) throw e;
      return enter(password.trim());
    });
  } catch (e: any) { return truth(e.message); }
  cloud!.rpc('registrar_entrada', { aplicativo: isApp }).then(() => {});
  return null;
}

/** Chama a função de servidor que cria e bloqueia acessos. Lança a mensagem pronta para a tela. */
export async function access(body: Record<string, unknown>): Promise<any> {
  const { data, error } = await cloud!.functions.invoke('acessos', { body: isMobile ? { ...body, mao: true } : body });
  if (!error) { if (typeof data?.pedido === 'string') dispatchEvent(new CustomEvent('syncronag:pedido', { detail: data.pedido })); return data; }
  const reply = await (error as any).context?.json?.().catch(() => null);
  throw new Error(reply?.erro ?? 'Não consegui conectar. Verifique a internet e tente de novo.');
}

const ENDED = 'O prazo do seu acesso de visitante terminou. Peça outro número à fazenda.';
const ended = (u: User | null) => !!u?.venceEm && Date.parse(u.venceEm) <= Date.now();

/** Quem está usando o app. Guardado no aparelho para abrir sem internet. */
export function useSession() {
  const [user, setUser] = useState<User | null>(() => { const u = cloud ? (read(USER) as User | null) : null; return u?.papel === 'SUPORTE' && isMobile ? null : u; });
  const [notice, setNotice] = useState('');
  /** Senha certa, falta o código do celular. */
  const [waiting, setWaiting] = useState(false);
  /** Empresa bloqueada pelo contrato. A conta continua no aparelho: o que falta enviar segue, e a ocorrência também. */
  const [blocked, setBlocked] = useState<{ chefia: boolean; empresa: string } | null>(null);
  const now = useRef(user);
  const used = useRef(0);
  // pintura de quem saiu da conta sem sinal: segue assim que houver internet, com ou sem alguém na conta
  useEffect(() => {
    const go = () => { deliverLeft(now.current?.id); };
    const t = setTimeout(go, 3000), every = setInterval(go, 5 * 60e3);
    addEventListener('online', go);
    return () => { clearTimeout(t); clearInterval(every); removeEventListener('online', go); };
  }, [user?.id]);

  const set = (u: User | null) => {
    now.current = u;
    u ? write(USER, u) : drop(USER);
    setUser((old) => (JSON.stringify(old) === JSON.stringify(u) ? old : u));
  };

  /** Relê papel e bloqueio no servidor. */
  /** O suporte entra só pelo computador: no celular a conta sai do aparelho, com o motivo na tela. */
  const onlyDesk = async () => { await cloud!.auth.signOut({ scope: 'local' }); set(null); setWaiting(false); setNotice('A conta de suporte entra só pelo computador.'); };
  const refresh = useCallback(async () => {
    const { data: auth } = await cloud!.auth.getSession();
    if (!auth.session) return;
    const { data, error } = await cloud!.rpc('meu_perfil');
    if (error) return;
    if (data && (data as User).papel === 'SUPORTE' && isMobile) return onlyDesk();
    if (data) {
      setNotice('');
      setBlocked(null);
      setWaiting(false);
      // o suporte vê quais empresas pararam de usar
      if (Date.now() - used.current > 6 * 36e5) { used.current = Date.now(); cloud!.rpc('registrar_uso', { p_versao: VERSION, p_aplicativo: isApp }).then(() => {}); }
      return set(data as User);
    }
    // sessão encerrada em outro aparelho, por troca de senha ou por ativar o código: volta para o login, sem aviso de bloqueio
    if ((await cloud!.auth.getUser()).error) return;
    const { data: code, error: e2 } = await cloud!.rpc('falta_codigo');
    if (e2) return;
    if (code && (await cloud!.rpc('suporte_no_celular')).data === true) return onlyDesk();
    if (code) {
      setNotice('');
      set(null);
      return setWaiting(true);
    }
    const { data: stage, error: e3 } = await cloud!.rpc('minha_etapa');
    if (stage) return setBlocked(stage as { chefia: boolean; empresa: string });
    // o servidor antigo ainda não conhece a pergunta; sem internet, não decide nada
    if (e3 && !e3.code) return;
    const old = now.current;
    await cloud!.auth.signOut({ scope: 'local' });
    // quem só consulta não fica com cópia; quem edita pode ter alterações não enviadas
    if (old) { drop(soilKey(old.id)); dropOrders(old.id); drop(servicesKey(old.id)); dropWork(old.id); dropHerd(old.id); }
    if (old && !canEdit(old)) { drop(keyOf(old.id)); drop(trailKey(old.id)); }
    set(null);
    setNotice(ended(old) ? ENDED : 'Acesso bloqueado. Fale com a Diretoria ou Coordenadoria da empresa, ou com o suporte.');
  }, []);

  useEffect(() => {
    if (!cloud) return;
    const { data } = cloud.auth.onAuthStateChange((event, session) => {
      // adiado: o Supabase não permite novas chamadas dentro deste aviso
      setTimeout(() => {
        // a conexão ao vivo também precisa saber que o código foi digitado
        if (event === 'MFA_CHALLENGE_VERIFIED') cloud!.realtime.setAuth();
        if (session) refresh();
        else if (event === 'SIGNED_OUT') { set(null); setBlocked(null); setWaiting(false); }
      });
    });
    // o prazo vale também sem internet: o mapa guardado sai do aparelho
    const expire = () => {
      const old = now.current;
      if (!ended(old)) return false;
      drop(keyOf(old!.id)); drop(trailKey(old!.id)); drop(soilKey(old!.id)); dropOrders(old!.id); drop(servicesKey(old!.id));
      set(null);
      setNotice(ENDED);
      cloud!.auth.signOut({ scope: 'local' }).catch(() => {});
      return true;
    };
    const wake = () => { if (document.visibilityState === 'visible' && !expire()) refresh(); };
    expire();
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
    await leaveAlerts();
    const { error } = await cloud!.auth.signOut({ scope: 'local' });
    if (error) throw error;
    if (id) { drop(keyOf(id)); drop(trailKey(id)); drop(soilKey(id)); dropOrders(id); drop(servicesKey(id)); dropWork(id); dropHerd(id); await dropNotes(id); }
    set(null);
  }, []);

  return { user, notice, waiting, blocked, refresh, signOut };
}
