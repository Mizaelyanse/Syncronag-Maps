import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { App } from './App';
import { Boundary } from './Boundary';
import { watchErrors } from './errors';
import { fetchAll, fetchMap } from './later';
import { isApp } from './native';
import { read } from './storage';

// public/compat.js: daqui em diante o navegador deu conta
(window as any).__pronto = true;
watchErrors();

// quem já entrou uma vez vai direto para o mapa: ele começa a chegar junto com o resto
if (read('syncronag-maps:user')) fetchMap();
createRoot(document.getElementById('root')!).render(<Boundary><App /></Boundary>);

/** As outras telas chegam depois, sem atrapalhar a que está aberta. */
addEventListener('load', () => setTimeout(fetchAll, 2500));
if (import.meta.env.PROD && !isApp && 'serviceWorker' in navigator) {
  addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      const reg = await navigator.serviceWorker.ready;
      // todas as telas, mesmo as que ninguém abriu ainda: sem internet, elas têm de estar aqui
      const parts: string[] = await fetch('./telas.json').then((r) => r.json()).catch(() => []);
      const loaded = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(reg.scope) && !u.endsWith('/sw.js'));
      reg.active?.postMessage([...new Set([reg.scope, new URL(workerUrl, location.href).href, ...parts.map((p) => new URL(p, reg.scope).href), ...loaded])]);
    } catch { /* sem suporte: o app só não abre offline */ }
  });
}
