// Live browser test of the DEPLOYED demo (runs on GitHub after a demo app deploy).
// iPhone (WebKit, Safari's engine) and Android (Chromium): one tap opens a private demo
// with fictional data, with no account, invitation or password. Then Start over cleans up.
// Usage: node deploy/live-e2e.mjs [url]
import { chromium, webkit, devices } from 'playwright';
const URL_ = process.argv[2] ?? 'https://sce-demo-2026.web.app';
const runs = [['iPhone 13 (WebKit)', webkit, devices['iPhone 13']], ['Pixel 7 (Chromium)', chromium, devices['Pixel 7']]];
let failed = false;
for (const [name, engine, device] of runs) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ ...device });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(e.message));
  const t = {};
  try {
    let t0 = Date.now();
    await page.goto(URL_);
    await page.getByRole('button', { name: 'Explore the demo' }).waitFor({ timeout: 30000 });
    t.firstScreenMs = Date.now() - t0;
    t0 = Date.now();
    await page.getByRole('button', { name: 'Explore the demo' }).click();
    await page.getByText('Lily Whitfield on Pepper').waitFor({ timeout: 90000 });
    t.tapToFilledTodayMs = Date.now() - t0;
    await page.screenshot({ path: `live-${name.split(' ')[0]}-today.png`, fullPage: true });
    t0 = Date.now();
    await page.locator('nav.tabbar').getByRole('link', { name: 'Clients' }).click();
    await page.getByRole('link', { name: /Grace Bennett/ }).filter({ hasText: '$75.00' }).waitFor({ timeout: 20000 });
    await page.getByRole('link', { name: /Sophie Delgado/ }).filter({ hasText: '$730.00' }).waitFor({ timeout: 20000 });
    t.clientsMs = Date.now() - t0;
    t0 = Date.now();
    await page.reload();   // still on Clients: the same private demo comes back
    await page.getByRole('link', { name: /Grace Bennett/ }).filter({ hasText: '$75.00' }).waitFor({ timeout: 30000 });
    t.reloadMs = Date.now() - t0;
    // Second review (R2): the same unpaid figure on Finances; Barn Care on Today; the Add Lesson form with
    // several trainers and lesson types shows every picker (R2-7.5); the feed chart as cards on a phone.
    const base = URL_.replace(/\/$/, '');
    await page.goto(`${base}/finances`);
    await page.getByTestId('fin-unpaid').getByText('$1,555.00').waitFor({ timeout: 20000 });
    await page.goto(`${base}/`);
    await page.getByTestId('care-upcoming').getByText(/Farrier/).waitFor({ timeout: 20000 });
    await page.goto(`${base}/lessons/new`);
    const types = page.getByRole('radiogroup', { name: 'Lesson type' }).getByRole('radio');
    await types.first().waitFor({ timeout: 20000 });
    const trainerOpts = await page.getByLabel('Trainer', { exact: true }).locator('option').allTextContents();
    if ((await types.count()) < 2 || !trainerOpts.includes('Esther') || !trainerOpts.includes('Sample assistant trainer')) throw new Error(`Add Lesson pickers incomplete: ${await types.count()} types, trainers ${trainerOpts.join('/')}`);
    t.lessonTypes = await types.count();
    await page.goto(`${base}/horses/feed-chart`);
    await page.getByTestId('feed-cards').getByText(/Omeprazole/).waitFor({ timeout: 20000 });
    await page.goto(`${base}/clients`);
    await page.getByRole('link', { name: /Grace Bennett/ }).waitFor({ timeout: 20000 });
    // Storage proof of concept (D60): the demo's security policy lets Google's sign-in script load,
    // and the website photo test runs against the real Hosting edge cache and Firestore.
    if (errors.length) throw new Error(`console errors: ${errors.join(' | ')}`);
    // Storage proof of concept (D60), in its own tab of the same visitor: the demo's security policy lets
    // Google's sign-in script load, and the website photo test runs against the real Hosting and Firestore.
    {
      const lab = await ctx.newPage();
      const labErrors = [];
      lab.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/.test(m.text())) labErrors.push(m.text().slice(0, 200)); });
      await lab.goto(`${URL_}/lab/storage`);
      await lab.getByLabel('Google client ID').fill('000000000000-livecheck.apps.googleusercontent.com');
      const popup = ctx.waitForEvent('page', { timeout: 20000 });
      await lab.getByRole('button', { name: 'Connect Google Drive' }).click();
      const gp = await popup;                    // only opens if the script loaded under the policy
      t.googleWindow = new URL(gp.url() || 'https://accounts.google.com').hostname;
      await gp.close();
      await lab.getByRole('button', { name: 'Run the website photo test' }).click();
      await lab.getByText(/Firestore \(median of 3\)/).first().waitFor({ timeout: 60000 });
      t.websitePhotoTest = (await lab.locator('.card', { hasText: 'Website photo speed' }).locator('li').allInnerTexts()).filter((x) => /ms$/.test(x)).join(' | ');
      if (labErrors.length) throw new Error(`blocked by the security policy: ${labErrors.join(' | ')}`);
      await lab.close();
    }
    // Clean up: Start over deletes this visitor's sign-in and opens a fresh demo.
    await page.locator('header.topbar').getByRole('link', { name: 'More' }).click();
    page.once('dialog', (d) => d.accept());   // it asks first (UR-4.4)
    await page.getByRole('button', { name: 'Start over with fresh sample data' }).click();
    await page.getByText('Lily Whitfield on Pepper').waitFor({ timeout: 90000 });
    // (The fresh demo left behind is removed by the daily cleanup.)
    if (errors.length) throw new Error(`console errors: ${errors.join(' | ')}`);
    console.log(`PASS ${name} ${JSON.stringify(t)}`);
  } catch (e) {
    failed = true;
    await page.screenshot({ path: `live-${name.split(' ')[0]}-failure.png`, fullPage: true }).catch(() => {});
    console.log(`Screen at failure (${page.url()}):\n${(await page.locator('body').innerText().catch(() => '')).slice(0, 1500)}`);
    if (errors.length) console.log(`Browser errors:\n${errors.join('\n')}`);
    console.log(`FAIL ${name}: ${e.message.split('\n')[0]} ${JSON.stringify(t)}`);
  }
  await browser.close();
}
process.exit(failed ? 1 : 0);
