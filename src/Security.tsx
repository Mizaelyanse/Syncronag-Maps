import { useCallback, useEffect, useState } from 'react';
import { when } from './auditLog';
import { cloud } from './cloud';
import { Icon } from './Icon';
import { read, write } from './storage';

export type Threat = { id: number; empresa: string; alvo: string; em: string };
const SEEN = 'syncronag-maps:alertas-vistos';

/** Senhas erradas em sequência e contas travadas, dos últimos 7 dias. O servidor registra; aqui o suporte vê. */
export function useThreats() {
  const [list, setList] = useState<Threat[]>([]);
  const [seen, setSeen] = useState<string>(() => read(SEEN) ?? '');
  const load = useCallback(async () => {
    const { data } = await cloud!.from('auditoria').select('id,empresa,alvo,em').eq('por_nome', 'Sistema').like('alvo', '%senhas erradas%').gte('em', new Date(Date.now() - 7 * 864e5).toISOString()).order('em', { ascending: false }).limit(50);
    if (data) setList(data as Threat[]);
  }, []);
  useEffect(() => {
    load();
    const wake = () => { if (document.visibilityState === 'visible') load(); }, every = setInterval(wake, 60000);
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', wake); };
  }, [load]);
  const fresh = list.filter((t) => t.em > seen);
  return { list: fresh, load, dismiss: () => { const last = fresh[0]?.em ?? ''; write(SEEN, last); setSeen(last); } };
}

export function Threats({ list, names, onOpen, onDismiss }: { list: Threat[]; names: Record<string, string>; onOpen: (codigo: string) => void; onDismiss: () => void }) {
  if (!list.length) return null;
  return (
    <section className="inbox threats" aria-label="Alertas de segurança">
      <div className="bar"><h2>Alertas de segurança<i>{list.length}</i></h2><button onClick={onDismiss}>Já vi</button></div>
      <ul>{list.map((t) => <li key={t.id}><Icon name="lock" /><div><b>{t.alvo}</b><span>{names[t.empresa] ?? t.empresa}, {when(t.em)}</span></div><button onClick={() => onOpen(t.empresa)}>Abrir empresa</button></li>)}</ul>
      <p>Pode ser só alguém que esqueceu a senha. Fale com a pessoa antes de liberar. Se ela não tentou entrar, troque a senha dela.</p>
    </section>
  );
}
