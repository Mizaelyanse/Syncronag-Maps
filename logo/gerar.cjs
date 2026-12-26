// Gera, a partir de logo/pecas.json, tudo o que leva o logo: sistema, site, Android e os arquivos desta pasta.
// Uso: node logo/gerar.cjs (precisa do Playwright)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const p = require('./pecas.json');
const BG = '#2a2420', SAND = '#f3ede2';
/** A peça de baixo à direita é areia no fundo escuro e escura no fundo claro. */
const art = (last) => `<path d="${p.y}" fill="#f2c230"/><path d="${p.g}" fill="#7fae2e"/><path d="${p.o}" fill="#e58a1f"/><path d="${p.d}" fill="${last}"/>`;
const svg = (box, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inner}</svg>`;
const rect = (r) => `<rect width="2000" height="2000" rx="${r}" fill="${BG}"/>`;
const TIGHT = '180 180 1640 1640', at = (k) => `<g transform="translate(${1000 - 1000 * k} ${1000 - 1000 * k}) scale(${k})">${art(SAND)}</g>`;
const files = {
  'syncronag-maps-fundo-escuro': svg('0 0 2000 2000', rect(375) + art(SAND)),
  'syncronag-maps-transparente': svg(TIGHT, art(SAND)),
  'syncronag-maps-fundo-claro': svg(TIGHT, art(BG)),
};
const pub = path.join(__dirname, '../public'), site = path.join(__dirname, '../site');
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
  await png(svg('0 0 2000 2000', rect(0) + art(SAND)), 512, path.join(__dirname, 'play-store-512.png'));
  fs.writeFileSync(path.join(pub, 'icon.svg'), files['syncronag-maps-fundo-escuro']);
  fs.writeFileSync(path.join(pub, 'marca-clara.svg'), files['syncronag-maps-fundo-claro']);
  if (fs.existsSync(site)) fs.writeFileSync(path.join(site, 'icon.svg'), files['syncronag-maps-fundo-escuro']);
  // o iPhone arredonda sozinho; o Android corta em círculo, então o desenho fica no miolo
  await png(svg('0 0 2000 2000', rect(0) + at(0.94)), 180, path.join(pub, 'apple-touch-icon.png'));
  await png(files['syncronag-maps-fundo-escuro'], 192, path.join(pub, 'icon-192.png'));
  await png(svg('0 0 2000 2000', rect(0) + at(0.78)), 512, path.join(pub, 'icon-512.png'));
  if (fs.existsSync(res)) {
    // no ícone adaptável, só o miolo de 66 dos 108 pontos nunca é cortado
    const fore = svg('0 0 2000 2000', at(0.6));
    for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
      const dir = path.join(res, `mipmap-${d}`);
      await png(files['syncronag-maps-fundo-escuro'], 48 * k, path.join(dir, 'ic_launcher.png'));
      await png(svg('0 0 2000 2000', `<circle cx="1000" cy="1000" r="1000" fill="${BG}"/>${at(0.8)}`), 48 * k, path.join(dir, 'ic_launcher_round.png'));
      await png(fore, 108 * k, path.join(dir, 'ic_launcher_foreground.png'));
    }
    // uma cor só: o ícone da notificação do serviço
    fs.writeFileSync(path.join(res, 'drawable/ic_trajeto.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="2000" android:viewportHeight="2000">\n    <path android:fillColor="#FFFFFFFF" android:pathData="${[p.y, p.g, p.o, p.d].join(' ')}" />\n</vector>\n`);
  }
  await b.close();
})();
