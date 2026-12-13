// End-to-end test of the PUBLIC site (built for the emulator) against the Firestore emulator.
// Checks: holding page while private (no drafts ever shown); published content and navigation; unpublish
// returns to the holding page. Run: npm run test:site
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(`${execSync('npm root -g').toString().trim()}/playwright`); }
const { chromium, devices } = pw;

const DIST = new URL('./dist/', import.meta.url).pathname;
const FS = 'http://127.0.0.1:8080/v1/projects/demo-sce-website/databases/(default)/documents';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = join(DIST, p === '/' || !extname(p) ? 'index.html' : p);
  try { const body = await readFile(file); res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(5174);

const val = (v) => (v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, val(x)])) } });
const put = (path, data) => fetch(`${FS}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, x]) => [k, val(x)])) }) }).then((r) => { if (!r.ok) throw new Error(`seed ${path} ${r.status}`); });

const browser = await chromium.launch();
const logs = [];
let ok = false;
try {
  // A draft-like document in the wrong place must never show: the site reads only the active publication.
  await put('publications/pDraft/pages/home', { title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, sectionOrder: { s0: 'home-x' } });
  await put('publications/pDraft/sections/home-x', { type: 'text', heading: 'SECRET DRAFT' });
  await put('site/current', { mode: 'private', publicationId: null });
  for (const [name, device] of [['phone', devices['Pixel 7']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
    const ctx = await browser.newContext(device);
    const page = await ctx.newPage();
    page.on('console', (m) => console.error('console:', m.text().slice(0, 200)));
    await page.goto('http://127.0.0.1:5174/');
    await page.getByText('Our new website is on its way.').waitFor();
    if (await page.getByText('SECRET DRAFT').count()) throw new Error('draft shown while private');
    await page.goto('http://127.0.0.1:5174/riding');
    await page.getByText('Our new website is on its way.').waitFor();
    await page.screenshot({ path: `apps/site/shot-holding-${name}.png` });
    await ctx.close();
  }
  // Publish.
  await put('publications/p1', { pageCount: 2 });
  await put('publications/p1/pages/home', { title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, seoTitle: 'Southern Crown Equestrian', sectionOrder: { s0: 'home-hero', s1: 'home-news' } });
  await put('publications/p1/pages/riding', { title: 'Riding Program', navLabel: 'Riding Program', slug: 'riding', order: 1, showInNav: true, sectionOrder: { s0: 'riding-a' } });
  await put('publications/p1/sections/home-hero', { type: 'hero', heading: 'Building confident riders.', subheading: 'A family-oriented hunter-jumper program in Senoia, Georgia.', cta: { label: 'Riding program', href: '/riding' } });
  await put('publications/p1/sections/home-news', { type: 'announcement', heading: 'News from the barn', items: { i0: { title: 'Spring camp', startOn: '2099-04-01' }, i1: { title: 'Two stalls open' }, i2: { title: 'Old show', endOn: '2000-01-01' } } });
  await put('publications/p1/sections/riding-a', { type: 'text', heading: 'Lessons for every rider' });
  await put('site/current', { mode: 'published', publicationId: 'p1' });
  const ctx = await browser.newContext(devices['Pixel 7']);
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5174/');
  await page.getByRole('heading', { name: 'Building confident riders.' }).waitFor();
  await page.getByText('Two stalls open').waitFor();
  for (const hidden of ['Spring camp', 'Old show', 'SECRET DRAFT']) if (await page.getByText(hidden).count()) throw new Error(`should not show: ${hidden}`);
  if ((await page.title()) !== 'Southern Crown Equestrian') throw new Error(`title ${await page.title()}`);
  await page.locator('.sx-hero').getByRole('button', { name: 'Riding program' }).click();
  await page.getByRole('heading', { name: 'Lessons for every rider' }).waitFor();
  if (!page.url().endsWith('/riding')) throw new Error(`url ${page.url()}`);
  await page.goBack();
  await page.getByRole('heading', { name: 'Building confident riders.' }).waitFor();
  await page.goto('http://127.0.0.1:5174/riding');
  await page.getByRole('heading', { name: 'Lessons for every rider' }).waitFor();
  await page.screenshot({ path: 'apps/site/shot-published.png', fullPage: true });
  // Unpublish.
  await put('site/current', { mode: 'private', publicationId: null });
  await page.reload();
  await page.getByText('Our new website is on its way.').waitFor();
  if (await page.getByText('Lessons for every rider').count()) throw new Error('content shown after unpublish');
  ok = true;
  console.log('SITE E2E PASSED');
} catch (e) { console.error('SITE E2E FAILED:', e.message.split('\n')[0]); for (const c of browser.contexts()) for (const p of c.pages()) console.error('URL', p.url(), 'TEXT', (await p.locator('body').innerText().catch(() => '')).slice(0, 300)); }
finally { await browser.close(); server.close(); process.exitCode = ok ? 0 : 1; }
