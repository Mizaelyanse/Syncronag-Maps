import { Modal } from './Access';
import type { Step } from './steps';

const ago = (at: number) => { const m = Math.round((Date.now() - at) / 6e4); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} ${m === 1 ? 'minuto' : 'minutos'}` : m < 1440 ? `há ${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? 'hora' : 'horas'}` : `há ${Math.round(m / 1440)} ${Math.round(m / 1440) === 1 ? 'dia' : 'dias'}`; };
/** As últimas ações da pessoa. Escolher uma volta até antes dela, porque as de cima vieram depois. */
export function StepsDialog({ steps, onBack, onClose }: { steps: Step[]; onBack: (n: number) => void; onClose: () => void }) {
  return (
    <Modal title="Suas últimas ações" onClose={onClose}>
      {steps.length ? <><p>Toque em uma para desfazer. As que estão acima dela também voltam, porque vieram depois.</p>
        <ol className="steps">{steps.map((s, i) => <li key={s.at + s.name + i}><button onClick={() => onBack(i + 1)}><b>{i + 1}. {s.name}</b><small>{ago(s.at)}</small></button></li>)}</ol></> : <p>Nada para desfazer ainda.</p>}
      <p className="solo-soft">Até 7. Continua valendo se a página for fechada.</p>
      <div className="row"><button onClick={onClose}>Fechar</button></div>
    </Modal>
  );
}
