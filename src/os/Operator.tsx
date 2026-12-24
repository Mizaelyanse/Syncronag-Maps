import { useState } from 'react';
import { Modal } from '../Access';
import { Icon } from '../Icon';
import type { User } from '../session';
import type { Data } from '../types';
import { br } from '../solo/store';
import { hours, span, today, type Orders } from './store';

/** O botão do operador, no meio embaixo. Abre as quatro opções; as que ainda não existem ficam reservadas. */
export function OperatorButton({ waiting, onOrder }: { waiting: number; onOrder: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    {open && <div className="op-shade" onClick={() => setOpen(false)} />}
    <div className={`op${open ? ' open' : ''}`}>
      {open && <div className="op-menu" role="menu">
        <button role="menuitem" onClick={() => { setOpen(false); onOrder(); }}><Icon name="tool" /><b>Registrar OS</b></button>
        <button role="menuitem" disabled><Icon name="route" /><b>Registrar navegação</b><small>Em breve</small></button>
        <button role="menuitem" disabled><Icon name="plugin" /><b>Em breve</b></button>
        <button role="menuitem" disabled><Icon name="plugin" /><b>Em breve</b></button>
      </div>}
      <button className="op-main" aria-expanded={open} aria-label={open ? 'Fechar opções' : 'Executar serviço'} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'tool'} />{waiting > 0 && !open && <i>{waiting}</i>}</button>
    </div>
  </>;
}

/** Tudo o que o operador tem no lugar do menu: a conta dele e as OS de hoje. */
export function OperatorAccount({ user, data, orders, onProfile, onPassword, onForgot, onExit, onClose }: { user: User; data: Data; orders: Orders; onProfile: () => void; onPassword: () => void; onForgot: () => void; onExit: () => void; onClose: () => void }) {
  const mine = orders.list.filter((o) => o.por === user.id && (o.data === today() || !o.numero)), total = mine.reduce((s, o) => s + hours(o), 0);
  return (
    <Modal title={user.nome} onClose={onClose}>
      <p>{user.empresaNome}, operador</p>
      <h3 className="op-today">Minhas OS de hoje, {br(today()).slice(0, 5)}</h3>
      {mine.length ? <><ul className="os-list">{mine.map((o) => <li key={o.id}><div><b>{o.numero ? `OS ${o.numero}` : o.recusada ? 'Não foi aceita' : 'Esperando a internet'}</b>{o.recusada && <p className="warn">{o.recusada} Registre de novo.</p>}<span>{o.tipo}, talhão {data.fields.find((f) => f.id === o.campo)?.number ?? 'excluído'}{o.inicio && o.fim && `, das ${o.inicio.slice(0, 5)} às ${o.fim.slice(0, 5)}`}</span></div>{o.recusada && <div className="acts"><button onClick={() => orders.discard(o.id)}>Descartar</button></div>}</li>)}</ul>{total > 0 && <p>{span(total)} no total.</p>}</> : <p>Nenhuma ainda. Toque no botão laranja, no meio da tela.</p>}
      <div className="op-account"><button onClick={onProfile}><Icon name="user" />Mudar nome ou usuário</button><button onClick={onPassword}><Icon name="key" />Trocar senha</button><button onClick={onForgot}><Icon name="bell" />Esqueci a senha atual</button><button onClick={onExit}><Icon name="exit" />Sair</button></div>
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
