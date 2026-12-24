import { useEffect, useState } from 'react';
import { Modal } from './Access';
import { isApp, SITE, VERSION } from './native';

const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
const recording = () => { try { return Object.keys(localStorage).some((k) => k.startsWith('syncronag-maps:gravacao:')); } catch { return false; } };

/**
 * Avisa no aplicativo instalado por APK que há versão nova.
 * Tirar ao publicar na Play Store: lá quem atualiza é a loja, e ela não aceita app que se atualiza por fora.
 */
export function UpdateNotice() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!isApp) return;
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 6 * 3600e3 || recording()) return;
      try {
        const r = await fetch(`${SITE}versao.json?t=${Date.now()}`, { cache: 'no-store' });
        const v = (await r.json())?.version;
        last = Date.now();
        if (typeof v === 'string' && newer(v, VERSION)) setVersion(v);
      } catch { /* sem internet: tenta na próxima abertura */ }
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  if (!version) return null;
  const close = () => setVersion(null);
  return (
    <Modal title="Nova versão disponível" onClose={close}>
      <p>A versão {version} do Syncronag Maps está pronta. Você usa a {VERSION}. Baixe e instale por cima: seus dados e seu acesso continuam.</p>
      <div className="row"><a className="button primary" href={`${SITE}syncronag-maps.apk`} target="_blank" rel="noreferrer" onClick={close}>Atualizar</a><button onClick={close}>Depois</button></div>
    </Modal>
  );
}
