import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { read, write } from '../storage';

const field = registerPlugin<{ acordado(o: { ligar: boolean }): Promise<void>; bateria(): Promise<{ livre: boolean }>; liberarBateria(): Promise<void> }>('Campo');
/** Aplicativo Android já com esta parte. */
const has = () => Capacitor.isPluginAvailable('Campo');
/** Durante o serviço, o celular continua enviando com a tela apagada. */
export const stayAwake = (on: boolean) => { if (has()) field.acordado({ ligar: on }).catch(() => {}); };

const LATER = 'syncronag-maps:bateria-depois';
/** Sem esta permissão, há celular que fecha o aplicativo no bolso para economizar bateria. O Android pergunta uma vez só. */
export function AskBattery() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!has()) return;
    const look = () => { if (document.visibilityState === 'visible') field.bateria().then(({ livre }) => setAsk(!livre && Date.now() > (Number(read(LATER)) || 0))).catch(() => {}); };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  if (!ask) return null;
  return (
    <div className="ask-alerts" role="status">
      <p>Para o serviço não parar com a tela apagada, permita que o aplicativo funcione em segundo plano.</p>
      <button className="primary" onClick={() => { setAsk(false); field.liberarBateria().catch(() => {}); }}>Permitir</button>
      <button onClick={() => { write(LATER, Date.now() + 864e5); setAsk(false); }}>Agora não</button>
    </div>
  );
}
