import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { App } from './App';
import { isApp } from './native';

createRoot(document.getElementById('root')!).render(<App />);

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
