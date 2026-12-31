import { Modal } from '../Access';

/** Finalizou: diz com todas as letras, na frente de tudo, e para onde a ordem foi. Antes o recado ficava atrás da tela, e parecia que o serviço tinha sumido. */
export function Closed({ title, text, onPrint, onClose }: { title: string; text: string; onPrint?: () => void; onClose: () => void }) {
  return (
    <Modal loose title={title} onClose={onClose}>
      <div className="os-done" role="status"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="25" /><path d="M14 27l8 8 16-17" /></svg><p>{text}</p>
        <div className="row"><button className="primary" autoFocus onClick={onClose}>Entendi</button>{onPrint && <button onClick={onPrint}>Ver ou imprimir</button>}</div></div>
    </Modal>
  );
}
