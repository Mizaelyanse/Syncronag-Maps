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
          `connect-src 'self' data: blob: ${supabase} ${supabase.replace('https', 'wss')} https://server.arcgisonline.com https://ibasemaps-api.arcgis.com https://static-map-tiles-api.arcgis.com https://nominatim.openstreetmap.org`,
          "img-src 'self' data: blob: https://server.arcgisonline.com https://ibasemaps-api.arcgis.com https://static-map-tiles-api.arcgis.com",
        ].join('; '),
      },
    }],
  },
});

// base relativa: o mesmo build serve no GitHub Pages, em domínio próprio e no Android (Capacitor)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), policy(loadEnv(mode, process.cwd()).VITE_SUPABASE_URL ?? '')],
  build: { chunkSizeWarningLimit: 2500 },
}));
