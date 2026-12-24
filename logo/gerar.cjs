// Gera os PNG do logo e os ícones do Android a partir do mesmo desenho de public/icon.svg.
// Uso: node logo/gerar.cjs (precisa do Playwright)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const TILES = '<path d="M10 14l20-4v22l-20 4z" fill="#f2c230"/><path d="M34 9l20 5v16l-20 2z" fill="#7fae2e"/><path d="M10 40l20-4v18l-16-2z" fill="#e58a1f"/><path d="M34 36l20-2-4 18-16 3z" fill="#f3ede2"/>';
const BG = '#2a2420';
const svg = (box, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inner}</svg>`;
const rect = (r) => `<rect width="64" height="64" rx="${r}" fill="${BG}"/>`;
const files = {
  'syncronag-maps-fundo-escuro': svg('0 0 64 64', rect(12) + TILES),
  'syncronag-maps-transparente': svg('8 8 48 48', TILES),
};
const res = path.join(__dirname, '../android/app/src/main/res');
(async () => {
  const b = await chromium.launch();
  const png = async (code, size, out) => {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<body style="margin:0">${code.replace('<svg', `<svg style="display:block" width="${size}" height="${size}"`)}`);
    await p.screenshot({ path: out, omitBackground: true });
    await p.close();
  };
  for (const [name, code] of Object.entries(files)) {
    fs.writeFileSync(path.join(__dirname, name + '.svg'), code);
    await png(code, 4096, path.join(__dirname, name + '-4096.png'));
  }
  await png(svg('0 0 64 64', rect(0) + TILES), 512, path.join(__dirname, 'play-store-512.png'));
  if (fs.existsSync(res)) {
    // no ícone adaptável, só o miolo de 66 dos 108 pontos nunca é cortado
    const fore = svg('-22.4 -22.4 108.8 108.8', TILES);
    for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
      const dir = path.join(res, `mipmap-${d}`);
      await png(files['syncronag-maps-fundo-escuro'], 48 * k, path.join(dir, 'ic_launcher.png'));
      await png(svg('0 0 64 64', `<circle cx="32" cy="32" r="32" fill="${BG}"/><g transform="translate(6.4 6.4) scale(.8)">${TILES}</g>`), 48 * k, path.join(dir, 'ic_launcher_round.png'));
      await png(fore, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
    }
  }
  await b.close();
})();
