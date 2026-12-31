import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
import { Icon } from './Icon';
import { PhonesDialog, usePhones } from './Phone';
import type { User } from './session';

type Duty = { pede: boolean; tem?: boolean; ate?: string; agora?: boolean };
/** Quem administra precisa do código no celular. Avisa os dias que faltam e ativa ali mesmo. */
export function useDuty(user: User | null) {
  const on = !!user && user.papel !== 'TECNICO' && !!cloud, [duty, setDuty] = useState<Duty | null>(null);
  const load = useCallback(async () => { if (!on) return; const { data, error } = await cloud!.rpc('codigo_prazo'); if (!error && data) setDuty(data as Duty); }, [on]);
  useEffect(() => { load(); addEventListener('online', load); return () => removeEventListener('online', load); }, [load]);
  return { duty: on ? duty : null, load };
}
export const daysLeft = (iso: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / 864e5));
/** Fechou: volta amanhã. */
const LATER = 'syncronag-maps:codigo-depois';
/** Três dias para ativar. Depois disso a chefia e o Escritório continuam entrando, e a faixa lembra que a conta está sem a proteção. No suporte, o prazo vale. */
export function CodeDuty({ user }: { user: User }) {
  const { duty, load } = useDuty(user), [open, setOpen] = useState(false), [later, setLater] = useState(() => Number(localStorage.getItem(LATER) ?? 0));
  if (!duty?.pede || duty.tem) return null;
  const n = daysLeft(duty.ate!), forced = user.papel === 'SUPORTE', quiet = !(forced && n <= 3) && Date.now() - later < 864e5;
  return <>
    {!quiet && !open && <div className={`code-duty${n === 0 ? ' late' : ''}`} role="status"><Icon name="lock" /><p><b>{n === 0 && !forced ? 'Sua conta está sem a verificação em duas etapas' : 'Ative a verificação em duas etapas'}</b><span>{forced ? (n === 0 ? 'O prazo termina hoje.' : `Faltam ${n} ${n === 1 ? 'dia' : 'dias'}. Depois disso, a conta só abre com ela.`) : n === 0 ? 'Quem descobrir a sua senha consegue entrar e ver os dados da fazenda. Leva um minuto para ativar.' : `Faltam ${n} ${n === 1 ? 'dia' : 'dias'} do prazo. Com ela, ninguém entra só com a sua senha.`}</span></p><div><button className="primary" onClick={() => setOpen(true)}>Ativar</button>{!(forced && n <= 3) && <button onClick={() => { localStorage.setItem(LATER, String(Date.now())); setLater(Date.now()); }}>Depois</button>}</div></div>}
    {open && <Activate user={user} onClose={() => { setOpen(false); load(); }} />}
  </>;
}
/** A janela de celulares, para qualquer cargo que precisa do código. */
export function Activate({ user, onClose }: { user: Pick<User, 'nome' | 'login'>; onClose: () => void }) {
  const { phones, load } = usePhones();
  return phones && <PhonesDialog me={user} phones={phones} onChange={load} onClose={onClose} />;
}
