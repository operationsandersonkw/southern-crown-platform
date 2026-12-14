// Regenerates the app icons (black #191919, royal blue #2F55D4 frame, ivory monogram, CF purple tint). Run: node deploy/make-icons.cjs
const { execSync } = require('child_process');
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const { chromium } = pw;
const path = require('path');
const font = path.resolve(__dirname, '../node_modules/@fontsource/cinzel/files/cinzel-latin-400-normal.woff2');
const html = (size, pad) => `<html><head><style>@font-face{font-family:C;src:url(file://${font})}html,body{margin:0}
.b{width:${size}px;height:${size}px;background:#191919;display:flex;align-items:center;justify-content:center;flex-direction:column}
.i{width:${size - 2 * pad}px;height:${size - 2 * pad}px;border:${Math.round(size * .02)}px solid #3F63E0;border-radius:${Math.round(size * .06)}px;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box}
.m{font-family:C;color:#F7F3EA;font-size:${Math.round((size - 2 * pad) * .42)}px;letter-spacing:.04em;line-height:1}
.s{font-family:C;color:#C29BD6;font-size:${Math.round((size - 2 * pad) * .075)}px;letter-spacing:.3em;margin-top:${Math.round(size * .03)}px}</style></head>
<body><div class="b"><div class="i"><div class="m">SC</div><div class="s">EQUESTRIAN</div></div></div></body></html>`;
(async () => {
  const b = await chromium.launch();
  for (const [name, size, pad] of [['icon-192', 192, 14], ['icon-512', 512, 36], ['icon-maskable-512', 512, 96]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(html(size, pad)); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.resolve(__dirname, '../apps/platform/public/') + `/${name}.png` });
  }
  await b.close();
})();
