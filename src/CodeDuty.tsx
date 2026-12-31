import { useCallback, useEffect, useState } from 'react';
import { cloud } from './cloud';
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
/** O lembrete que fica no sino até ativar. Diretoria, Coordenadoria e Escritório têm 3 dias e continuam entrando depois; no suporte, o prazo vale. */
export function dutyText(d: Duty | null, forced: boolean): { titulo: string; texto: string; hard: boolean } | null {
  if (!d?.pede || d.tem || !d.ate) return null;
  const n = daysLeft(d.ate), left = `Faltam ${n} ${n === 1 ? 'dia' : 'dias'}`;
  if (forced) return { titulo: 'Ative a verificação em duas etapas', texto: n ? `${left}. Depois disso, a conta só abre com ela.` : 'O prazo termina hoje.', hard: n <= 3 };
  return n ? { titulo: 'Ative a verificação em duas etapas', texto: `${left} do prazo. Com ela, ninguém entra só com a sua senha.`, hard: false } : { titulo: 'Sua conta está sem a verificação em duas etapas', texto: 'Quem descobrir a sua senha consegue entrar e ver os dados da fazenda. Leva um minuto para ativar.', hard: false };
}
/** No suporte, o prazo aparece no Início, junto das outras pendências. */
export function SupportDuty({ user }: { user: User }) {
  const { duty, load } = useDuty(user), [open, setOpen] = useState(false), t = dutyText(duty, true);
  return <>{t && <p className="notice duty-line">{t.titulo}. {t.texto} <button className="primary" onClick={() => setOpen(true)}>Ativar</button></p>}{open && <Activate user={user} onClose={() => { setOpen(false); load(); }} />}</>;
}
/** A janela de celulares, para qualquer cargo que precisa do código. */
export function Activate({ user, onClose }: { user: Pick<User, 'nome' | 'login'>; onClose: () => void }) {
  const { phones, load } = usePhones();
  return phones && <PhonesDialog me={user} phones={phones} onChange={load} onClose={onClose} />;
}
