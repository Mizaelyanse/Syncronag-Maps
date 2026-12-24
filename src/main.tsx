import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { App } from './App';
import { Boundary } from './Boundary';
import { watchErrors } from './errors';
import { isApp } from './native';

// public/compat.js: daqui em diante o navegador deu conta
(window as any).__pronto = true;
watchErrors();

createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);

if (import.meta.env.PROD && !isApp && 'serviceWorker' in navigator) {
  addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      const reg = await navigator.serviceWorker.ready;
      const loaded = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(reg.scope) && !u.endsWith('/sw.js'));
      reg.active?.postMessage([...new Set([reg.scope, new URL(workerUrl, location.href).href, ...loaded])]);
    } catch { /* sem suporte: o app só não abre offline */ }
  });
}
