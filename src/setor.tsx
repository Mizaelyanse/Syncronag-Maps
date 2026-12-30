import { useEffect, useLayoutEffect, useState } from 'react';
import { Modal } from './Access';
import { Icon } from './Icon';
import { hasPlugin } from './pluginCatalog';
import type { User } from './session';
import { read, write } from './storage';

export type Sector = 'lavoura' | 'pecuaria';
export const SECTOR: Record<Sector, string> = { lavoura: 'Lavoura', pecuaria: 'Pecuária' };
const key = (id: string) => `syncronag-maps:setor:${id}`;
/** Em quais setores a pessoa trabalha: o que a empresa contratou e o que o Escritório marcou para ela. */
export function sectorsOf(user: User | null, denied = false): Sector[] {
  if (!user) return ['lavoura'];
  const herd = hasPlugin(user, 'pecuaria') && user.setor !== 'lavoura' && user.meuSetor !== 'lavoura' && user.funcao !== 'VISITANTE' && !denied, land = user.setor !== 'pecuaria' && (user.meuSetor !== 'pecuaria' || !herd);
  return [...(land ? ['lavoura' as const] : []), ...(herd ? ['pecuaria' as const] : [])].length ? [...(land ? ['lavoura' as const] : []), ...(herd ? ['pecuaria' as const] : [])] : ['lavoura'];
}
/** O setor aberto neste aparelho. A cor de destaque sai daqui, em um lugar só. */
export function useSector(user: User | null, denied: boolean) {
  const can = sectorsOf(user, denied), [open, setOpen] = useState<Sector>(() => (user && read(key(user.id)) === 'pecuaria' ? 'pecuaria' : 'lavoura')), now = can.includes(open) ? open : can[0];
  useLayoutEffect(() => { document.documentElement.setAttribute('data-setor', now); }, [now]);
  useEffect(() => () => document.documentElement.removeAttribute('data-setor'), []);
  return { now, both: can.length > 1, other: (now === 'lavoura' ? 'pecuaria' : 'lavoura') as Sector, go: (s: Sector) => { if (user) write(key(user.id), s); setOpen(s); } };
}
export const SectorIcon = ({ of }: { of: Sector }) => <Icon name={of === 'lavoura' ? 'route' : 'cow'} />;
/** O botão redondo da direita. Quem trabalha em um setor só não vê. */
export const SectorButton = ({ to, onClick }: { to: Sector; onClick: () => void }) => <button className={`sector-go to-${to}`} aria-label={`Ir para a ${SECTOR[to]}`} title={`Ir para a ${SECTOR[to]}`} onClick={onClick}><SectorIcon of={to} /></button>;
export function SectorAsk({ to, running, onGo, onClose }: { to: Sector; /** "O serviço do talhão 7". */ running?: string; onGo: () => void; onClose: () => void }) {
  const from: Sector = to === 'lavoura' ? 'pecuaria' : 'lavoura';
  return <Modal title={`Você está saindo da ${SECTOR[from]} e vai entrar na ${SECTOR[to]}.`} onClose={onClose}>
    {running && <p>{running} continua gravando.</p>}
    <div className="choices"><button className={`primary to-${to}`} onClick={() => { onClose(); onGo(); }}>Ir para a {SECTOR[to]}</button><button onClick={onClose}>Ficar na {SECTOR[from]}</button></div>
  </Modal>;
}
