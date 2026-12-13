// Upgrading from a previously cached build (R2-1). Run from the repo root: node apps/platform/e2e/upgrade.mjs
// 1. A visitor opens build A; the service worker caches it.
// 2. Build B is deployed. The visitor returns (reload): the cached A loads first, then the app must switch
//    to B on its own, with no hard reload.
// 3. Build C is deployed while a form is open: the app must NOT switch by itself; it shows "Refresh",
//    and switches when the person taps it.
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(`${execSync('npm root -g').toString().trim()}/playwright`); }
const APP = new URL('../', import.meta.url).pathname;
const TMP = join(APP, '.upgrade-test');
rmSync(TMP, { recursive: true, force: true });

function build(id) {
  execSync('npx vite build --mode emulator', { cwd: APP, stdio: 'ignore', env: { ...process.env, SCE_BUILD_ID: id } });
  cpSync(join(APP, 'dist'), join(TMP, id), { recursive: true });
}
console.log('building A, B, C…');
build('build-A'); build('build-B'); build('build-C');

let root = join(TMP, 'build-A');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
const server = createServer((rq, rs) => {
  const path = decodeURIComponent(new URL(rq.url, 'http://x').pathname);
  let file = join(root, path);
  if (!existsSync(file) || path.endsWith('/')) file = join(root, 'index.html');
  rs.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  rs.setHeader('Cache-Control', /index\.html|sw\.js|registerSW|manifest/.test(file) ? 'no-cache' : 'public, max-age=31536000, immutable');
  rs.end(readFileSync(file));
});
await new Promise((r) => server.listen(5181, '127.0.0.1', r));
const URL_ = 'http://127.0.0.1:5181/';

const browser = await pw.chromium.launch();
const fail = (m) => { throw new Error(m); };
try {
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'] });
  const page = await ctx.newPage();
  const build = () => page.evaluate(() => document.documentElement.dataset.build);
  const waitBuild = async (id, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if ((await build().catch(() => null)) === id) return true; await page.waitForTimeout(250); } return false; };

  await page.goto(URL_);
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await waitBuild('build-A', 10000))) fail(`expected build-A, got ${await build()}`);
  await page.reload();     // make sure the page is controlled by the service worker
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  console.log('step 1 ok: build-A cached and controlling');

  root = join(TMP, 'build-B');
  await page.reload();     // returning visitor
  const firstPaint = await build();
  if (!(await waitBuild('build-B', 30000))) fail(`returning visitor stayed on ${await build()}`);
  console.log(`step 2 ok: returning visitor first saw ${firstPaint}, switched to build-B automatically`);

  root = join(TMP, 'build-C');
  await page.addInitScript(() => {     // simulate a form being open while the update arrives
    document.addEventListener('DOMContentLoaded', () => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.id = 'fake-form'; document.body.appendChild(d); });
  });
  await page.reload();
  await page.locator('.update-notice').waitFor({ timeout: 30000 }).catch(() => fail('no Refresh notice while a form was open'));
  if ((await build()) !== 'build-B') fail(`switched while a form was open: ${await build()}`);
  console.log('step 3a ok: update waited while a form was open, notice shown');
  await page.evaluate(() => document.getElementById('fake-form')?.remove());
  await page.locator('.update-notice').getByRole('button', { name: 'Refresh' }).click();
  if (!(await waitBuild('build-C', 20000))) fail(`Refresh did not switch: ${await build()}`);
  console.log('step 3b ok: Refresh switched to build-C');
  console.log('UPGRADE TEST PASSED');
} finally {
  await browser.close(); server.close(); rmSync(TMP, { recursive: true, force: true });
}
