import { Modal } from '../Access';
import { Icon } from '../Icon';
import type { User } from '../session';

/** Tudo o que o operador tem no lugar do menu: a conta dele. */
export function OperatorAccount({ user, onProfile, onPassword, onForgot, onNotices, onExit, onClose }: { user: User; onProfile: () => void; onPassword: () => void; onForgot: () => void; onNotices: () => void; onExit: () => void; onClose: () => void }) {
  return (
    <Modal title={user.nome} onClose={onClose}>
      <p>{user.empresaNome}, operador</p>
      <div className="op-account"><button onClick={onProfile}><Icon name="user" />Mudar nome ou usuário</button><button onClick={onPassword}><Icon name="key" />Trocar senha</button><button onClick={onForgot}><Icon name="lock" />Esqueci a senha atual</button><button onClick={onNotices}><Icon name="bell" />Notificações</button><button onClick={onExit}><Icon name="exit" />Sair</button></div>
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
