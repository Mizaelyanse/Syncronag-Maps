import { anyUnsaved } from './unsaved';
import { useEffect, useState } from 'react';
import { isApp, VERSION } from './native';

const TRIED = 'syncronag-maps:recarregou';
const after = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/** No navegador, a página aberta ficava na versão antiga até alguém recarregar. Agora confere sozinha: parada, recarrega; no meio de alguma coisa, avisa. */
export function useNewer(idle: boolean): boolean {
  const [found, setFound] = useState('');
  useEffect(() => {
    if (isApp || !import.meta.env.PROD) return;
    const look = () => { if (document.visibilityState === 'visible') fetch(`./versao.json?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v) => { if (typeof v?.version === 'string' && after(v.version, VERSION)) setFound(v.version); }).catch(() => {}); };
    look();
    const every = setInterval(look, 3 * 60000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', look); };
  }, []);
  useEffect(() => {
    if (!found || !idle) return;
    // uma vez por versão: se o navegador insistir na antiga, fica só o aviso
    const t = setTimeout(() => { if (anyUnsaved()) return; try { if (sessionStorage.getItem(TRIED) === found) return; sessionStorage.setItem(TRIED, found); } catch { return; } location.reload(); }, 4000);
    return () => clearTimeout(t);
  }, [found, idle]);
  return !!found;
}
