import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Endereços com que o site pode falar: um código estranho não tem para onde mandar dados.
 * Vale só para o site. ferramentas/publicar.sh tira do APK, onde o Capacitor injeta a ponte com o Android na página.
 */
const policy = (supabase: string): Plugin => ({
  name: 'enderecos-permitidos',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: () => [{
      tag: 'meta', injectTo: 'head-prepend', attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: [
          "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
          `connect-src 'self' data: blob: ${supabase} ${supabase.replace('https', 'wss')} https://ibasemaps-api.arcgis.com https://static-map-tiles-api.arcgis.com`,
          "img-src 'self' data: blob: https://ibasemaps-api.arcgis.com https://static-map-tiles-api.arcgis.com",
        ].join('; '),
      },
    }],
  },
});

/** A lista de telas, para o site guardar todas e abrir sem internet. Leitura de PDF e impressão ficam de fora: são pesadas e só servem com internet. */
const screens = (): Plugin => ({
  name: 'lista-de-telas',
  apply: 'build',
  generateBundle(_, bundle) {
    const names = Object.values(bundle).filter((f) => /\.(js|css)$/.test(f.fileName) && !/pdf|html2canvas|purify|index\.es/.test(f.fileName)).map((f) => `./${f.fileName}`);
    this.emitFile({ type: 'asset', fileName: 'telas.json', source: JSON.stringify(names) });
  },
});

// base relativa: o mesmo build serve no GitHub Pages, em domínio próprio e no Android (Capacitor)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), policy(loadEnv(mode, process.cwd()).VITE_SUPABASE_URL ?? ''), screens()],
  build: { chunkSizeWarningLimit: 2500 },
}));
