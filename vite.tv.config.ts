import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Segunda versão, só da tela da TV, para navegador antigo. Sai em dist/antiga; o resto do sistema não muda. */
export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [react()],
  // o motor do mapa roda à parte e precisa dos mesmos remendos
  resolve: { alias: [{ find: /^maplibre-gl\/dist\/maplibre-gl-worker\.mjs\?worker&url$/, replacement: `${import.meta.dirname}/src/tv/worker.ts?worker&url` }] },
  build: {
    outDir: 'dist/antiga', emptyOutDir: true, target: 'chrome69', cssTarget: 'chrome69', cssCodeSplit: false, chunkSizeWarningLimit: 4000,
    rollupOptions: { input: 'src/tv/antiga.tsx', output: { format: 'iife', entryFileNames: 'tv.js', assetFileNames: (a) => (a.names?.[0]?.endsWith('.css') ? 'tv.css' : '[name]-[hash][extname]') } },
  },
  // sem isto o empacotador descarta o motor do mapa, por achar que ninguém usa
  worker: { format: 'iife', plugins: () => [{ name: 'motor-do-mapa', transform: (code: string, id: string) => (id.includes('maplibre-gl') ? { code, moduleSideEffects: true } : null) }] },
});
