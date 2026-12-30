import { Modal } from './Access';
import { Icon, type IconName } from './Icon';

export type EditTool = { icon: IconName; label: string; text: string; run: () => void; disabled?: boolean; /** No celular, avisa que é melhor no computador. */ desk?: boolean };

/** Ferramentas do Escritório no celular: botões grandes, cada um dizendo o que faz. */
export function EditSheet({ tools, undo, redo, steps, onClose }: { tools: EditTool[]; undo?: () => void; redo?: () => void; steps?: () => void; onClose: () => void }) {
  return (
    <Modal title="Editar mapa" onClose={onClose}>
      <ul className="edit-tools">
        {tools.map((t) => <li key={t.label}><button disabled={t.disabled} onClick={() => { onClose(); t.run(); }}><Icon name={t.icon} /><span><b>{t.label}</b>{t.text}</span></button></li>)}
      </ul>
      <p>Para mudar um talhão ou um local que já existe, toque nele no mapa.</p>
      <div className="row"><button disabled={!undo} onClick={undo}>Desfazer</button><button disabled={!redo} onClick={redo}>Refazer</button><button disabled={!steps} onClick={steps}>Últimas 7</button><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
