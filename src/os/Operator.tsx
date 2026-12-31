import { Modal } from '../Access';
import { Icon } from '../Icon';
import { roleOf, type User } from '../session';

/** Tudo o que o operador tem no lugar do menu: a conta dele. */
/** Tocar no próprio nome abre esta janela, igual para Escritório, chefia e operador, no celular e no computador. O visitante tem a barra dele. */
export function OperatorAccount({ onChanges, onHistory, user, where, onWhere, onProfile, onPassword, onForgot, onNotices, onExit, role, onAct, onClose }: { /** As ordens dele, já finalizadas. */ onHistory?: () => void; /** Histórico das mudanças de serviço dele. */ onChanges?: () => void; /** Está com a tela do operador, mas o cargo é outro. */ role?: string; /** Uma pessoa, duas funções. */ onAct?: () => void; user: User; /** Fazenda e safra abertas agora. */ where: string; onWhere: () => void; onProfile: () => void; onPassword: () => void; onForgot: () => void; onNotices: () => void; onExit: () => void; onClose: () => void }) {
  return (
    <Modal title={user.nome} onClose={onClose}>
      <p>{user.empresaNome}, {role ? `${role}, trabalhando como operador` : roleOf(user)}</p>
      <div className="op-account">{onAct && <button className="swap" onClick={onAct}><Icon name={role ? 'back' : 'play'} /><span>{role ? `Voltar para ${/Escrit/.test(role) ? 'o' : 'a'} ${role}` : 'Vou trabalhar agora'}<small>{role ? 'Mapa, ordens e aprovações' : 'Abre a tela do operador, com o mesmo login'}</small></span></button>}{onHistory && <button onClick={onHistory}><Icon name="file" /><span>Meu histórico<small>Serviços finalizados, com relatório</small></span></button>}{onChanges && <button onClick={onChanges}><Icon name="list" /><span>Mudanças do meu serviço<small>O que pediram para trocar, e quando</small></span></button>}<button className="where" onClick={onWhere}><Icon name="map" /><span>Trocar fazenda ou safra<small>{where}</small></span></button><button onClick={onProfile}><Icon name="user" />Mudar nome ou usuário</button><button onClick={onPassword}><Icon name="key" />Trocar senha</button><button onClick={onForgot}><Icon name="lock" />Esqueci a senha atual</button><button onClick={onNotices}><Icon name="bell" />Notificações</button><button onClick={onExit}><Icon name="exit" />Sair</button></div>
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
