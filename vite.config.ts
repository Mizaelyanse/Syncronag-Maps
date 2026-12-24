import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

// base relativa: o mesmo build serve no GitHub Pages, em domínio próprio e no Android (Capacitor)
export default defineConfig({
  base: './',
  plugins: [
    react(),
    // o aplicativo lê este arquivo no site para saber se há versão nova
    { name: 'versao', generateBundle() { this.emitFile({ type: 'asset', fileName: 'versao.json', source: JSON.stringify({ version }) }); } },
  ],
  build: { chunkSizeWarningLimit: 2500 },
});
