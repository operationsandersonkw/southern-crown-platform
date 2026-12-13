// End-to-end smoke test of the real app against the Auth + Firestore emulators.
// Run from the repo root:  npm run test:e2e
// Uses a Pixel 7 profile; screenshots go to apps/platform/e2e/shots/.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
// Use the preinstalled Playwright (matching its bundled browser) if the project has none.
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(`${execSync('npm root -g').toString().trim()}/playwright`); }
const { chromium, devices } = pw;
import { seedEmulator } from './seed-emulator.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const SHOTS = `${ROOT}e2e/shots`;
mkdirSync(SHOTS, { recursive: true });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const month = today.slice(0, 7);
const prevMonthStart = (() => { const d = new Date(`${month}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 10); })();

const server = spawn('npx', ['vite', 'preview', '--mode', 'emulator', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: ROOT, stdio: 'pipe', detached: true });
const stopServer = () => { try { process.kill(-server.pid, 'SIGTERM'); } catch { /* already gone */ } };
const failed = new Set();
await new Promise((res, rej) => { server.stdout.on('data', (d) => String(d).includes('5173') && res()); server.on('exit', rej); setTimeout(() => rej(new Error('preview did not start')), 30000); });

const errors = [];
let step = 'start';
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`[${step}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[${step}] ${e.message}`));
page.on('requestfailed', (r) => failed.add(`${r.failure()?.errorText} ${r.url().slice(0, 100)}`));
const acceptDialogs = (d) => d.accept();
page.on('dialog', acceptDialogs);
const shot = (n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const S = (name) => { step = name; console.log('·', name); };
const confirmPreview = async (expectText) => {
  const sheet = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Confirm' }) });
  await sheet.waitFor();
  if (expectText) await sheet.getByText(expectText).first().waitFor({ timeout: 5000 });
  await sheet.getByRole('button', { name: 'Confirm' }).click();
  await sheet.waitFor({ state: 'detached', timeout: 10000 });
  await page.waitForTimeout(300);
  const toast = page.locator('.toast-error');
  if (await toast.count()) throw new Error(`Command failed in the app: ${await toast.first().innerText()}`);
};
const expectValue = async (loc, v) => { const got = await loc.inputValue(); if (got !== v) throw new Error(`Expected ${v}, got ${got}`); };
const nav = (name) => page.locator('nav.tabbar').getByRole('link', { name }).click();

try {
  const { email, password } = await seedEmulator();
  S('sign in');
  await page.goto('http://127.0.0.1:5173/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await shot('01-sign-in');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  S('accept invitation');
  await page.getByRole('button', { name: 'Accept invitation' }).click();

  S('welcome and first-run setup');
  await page.getByText('Welcome, Esther!').waitFor();
  await shot('02-welcome');
  // Offline first: a clear message and a retry, never an endless spinner.
  await ctx.setOffline(true);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('alert').filter({ hasText: /connection|too long/i }).waitFor({ timeout: 40000 });
  await shot('02b-welcome-offline');
  await ctx.setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText(/Good (morning|afternoon|evening), Esther/).waitFor();

  S('add family client');
  await page.goto('http://127.0.0.1:5173/clients/new');
  await page.getByRole('radio', { name: 'Family' }).click();
  await page.getByLabel(/Family name/).fill('The Parker Family');
  await page.getByLabel(/First rider/).fill('Ava Parker');
  await page.getByRole('button', { name: 'Save client' }).click();
  await page.getByRole('heading', { name: 'The Parker Family' }).waitFor();

  S('add horse owner client');
  await page.goto('http://127.0.0.1:5173/clients/new');
  await page.getByLabel('Client name', { exact: true }).fill('Jordan Lee');
  await page.getByRole('button', { name: 'Save client' }).click();
  await page.getByRole('heading', { name: 'Jordan Lee' }).waitFor();

  S('add private horse that earns horse-use credit');
  await page.goto('http://127.0.0.1:5173/horses/new');
  await page.getByLabel('Name', { exact: true }).fill('Biscuit');
  await page.getByLabel('Farm-owned', { exact: true }).uncheck();
  await page.getByLabel('Privately owned', { exact: true }).check();
  await page.getByLabel('Billed to (client)', { exact: true }).selectOption({ label: 'Jordan Lee' });
  await page.getByLabel(/Owner earns horse-use credit/).check();
  await page.getByLabel('Breed', { exact: true }).fill('Morgan');
  await page.getByLabel('Year of birth', { exact: true }).fill('2015');
  await page.getByRole('button', { name: 'Add horse' }).click();
  await page.getByRole('heading', { name: 'Biscuit' }).waitFor();
  await page.getByText('Morgan').first().waitFor();

  S('horse profile: stall, feeding, Coggins with reminder, ride log');
  await page.getByRole('button', { name: 'Edit stall and turnout' }).click();
  await page.getByLabel('Stall', { exact: true }).fill('7');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Stall & turnout saved').waitFor();
  await page.getByRole('button', { name: 'Edit feeding' }).click();
  await page.getByLabel('Morning', { exact: true }).fill('2 qt senior feed');
  await page.getByLabel('Hay', { exact: true }).fill('3 flakes');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText(/Feeding for .* saved/).waitFor();
  await page.getByRole('cell', { name: '2 qt senior feed' }).waitFor();
  await page.getByRole('radio', { name: 'Health' }).click();
  await page.getByRole('button', { name: '+ Coggins' }).click();
  const d = new Date(Date.now() - 360 * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  await page.getByLabel('Date', { exact: true }).fill(d);
  await page.getByText(/Suggested from the usual interval/).waitFor();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Coggins test saved for Biscuit').waitFor();
  await page.getByText('Coming due').waitFor();
  await page.getByText(/Due in [0-9]+ days/).first().waitFor();
  await page.getByRole('radio', { name: 'Rides' }).click();
  await page.getByRole('button', { name: '+ Log a ride' }).click();
  await page.getByLabel('How it went', { exact: true }).fill('Forward and happy.');
  await page.getByRole('radio', { name: '4 stars' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Ride logged').waitFor();
  await page.getByText('Forward and happy.').waitFor();
  await shot('05a-horse-rides');
  await nav('Today');
  await page.getByText('Horse care coming due').waitFor();
  await page.getByText('Biscuit: Coggins test').waitFor();

  S('add farm lesson horse');
  await page.goto('http://127.0.0.1:5173/horses/new');
  await page.getByLabel('Name', { exact: true }).fill('Maple');
  await page.getByLabel('Lesson horse', { exact: true }).check();
  await page.getByRole('button', { name: 'Add horse' }).click();
  await page.getByRole('heading', { name: 'Maple' }).waitFor();

  S('record a lesson that already happened (no credit → $75 charge, +$10 horse-use)');
  await page.goto('http://127.0.0.1:5173/lessons/new');
  await page.getByLabel('Client', { exact: true }).selectOption({ label: 'The Parker Family' });
  await page.getByLabel('Rider', { exact: true }).selectOption({ label: 'Ava Parker' });
  await page.getByLabel('Horse', { exact: true }).selectOption({ label: 'Biscuit (privately owned)' });
  await page.getByRole('button', { name: 'Save and complete' }).click();
  await shot('03-preview-complete-lesson');
  await confirmPreview('$75.00');

  S('schedule a lesson, then complete it from Today in two taps');
  await page.goto('http://127.0.0.1:5173/lessons/new');
  await page.getByLabel('Client', { exact: true }).selectOption({ label: 'The Parker Family' });
  await page.getByLabel('Rider', { exact: true }).selectOption({ label: 'Ava Parker' });
  await page.getByLabel('Horse', { exact: true }).selectOption({ label: 'Maple' });
  await page.getByLabel('Time (optional)', { exact: true }).fill('15:30');
  await page.getByRole('button', { name: 'Save as scheduled' }).click();
  await nav('Today');
  await page.getByRole('button', { name: 'Complete' }).first().waitFor();
  await shot('04-today');
  await page.getByRole('button', { name: 'Complete' }).first().click();      // tap 1
  await confirmPreview('$75.00');                                              // tap 2

  S('retroactive four-lesson package covers both unpaid lessons');
  await nav('Clients');
  await page.getByRole('link', { name: /The Parker Family/ }).click();
  await page.getByText('$150.00').first().waitFor();
  await page.getByRole('button', { name: 'Package', exact: true }).click();
  await page.getByLabel('Package', { exact: true }).selectOption({ label: 'Four-lesson package (4)' });
  await page.getByRole('button', { name: 'Preview' }).click();
  await page.getByText('2 earlier lessons covered by these credits').waitFor();
  await shot('05-preview-retro-package');
  await confirmPreview();
  await page.locator('.stat').getByText('$240.00').waitFor();
  await page.locator('.stat dd', { hasText: /^2$/ }).waitFor();
  await shot('06-client-after-package');

  S('invoice the package and finalize');
  await page.getByRole('link', { name: 'Create invoice' }).click();
  await page.getByRole('button', { name: /^Create invoice/ }).first().click();
  await confirmPreview();
  await page.getByRole('button', { name: /The Parker Family.*Draft, not finalized/ }).click();
  await page.getByText('Finalize gives the invoice its number').waitFor();
  await page.getByRole('button', { name: 'Finalize invoice' }).click();
  await confirmPreview(/SCE-\d{4}-0001/);
  await page.getByRole('heading', { name: /SCE-\d{4}-0001/ }).waitFor();
  await page.getByText(/Remaining Lesson Credits: 2 as of/).waitFor();
  await shot('07-invoice');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  await dl.saveAs(`${SHOTS}/invoice.pdf`);
  const pdfHead = readFileSync(`${SHOTS}/invoice.pdf`).subarray(0, 5).toString();
  if (pdfHead !== '%PDF-' || !/^SCE-\d{4}-0001\.pdf$/.test(dl.suggestedFilename())) throw new Error(`Bad invoice PDF: ${pdfHead} ${dl.suggestedFilename()}`);

  S('partial payment ($100 of $240)');
  await page.getByRole('link', { name: 'Record a partial payment' }).click();
  await page.getByLabel('Amount received', { exact: true }).fill('100');
  await page.getByLabel('Amount received', { exact: true }).blur();
  await page.getByRole('button', { name: 'Preview' }).click();
  await confirmPreview('$100.00');
  await page.locator('.stat').getByText('$140.00').waitFor();
  await page.getByText('Partly paid').waitFor();

  S('statement: closing balance matches the account, PDF downloads');
  await page.getByRole('button', { name: 'Statement', exact: true }).click();
  const stmt = page.getByRole('dialog', { name: 'Statement' });
  await stmt.getByLabel('Statement summary').getByText('$140.00').waitFor();
  const [sdl] = await Promise.all([page.waitForEvent('download'), stmt.getByRole('button', { name: 'Download PDF' }).click()]);
  await sdl.saveAs(`${SHOTS}/statement.pdf`);
  if (readFileSync(`${SHOTS}/statement.pdf`).subarray(0, 5).toString() !== '%PDF-') throw new Error('Bad statement PDF');
  await stmt.getByRole('button', { name: 'Cancel' }).click();

  S('board assignment and monthly batch with horse-use credit applied');
  await page.goto('http://127.0.0.1:5173/boarding');
  await page.getByRole('button', { name: '+ Boarder' }).click();
  await page.getByLabel('Horse', { exact: true }).selectOption({ label: 'Biscuit' });
  await page.getByLabel('Start', { exact: true }).fill(prevMonthStart);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Full board').first().waitFor();
  await page.getByRole('link', { name: 'Monthly board billing' }).click();
  await page.getByRole('button', { name: 'Review' }).click();
  await shot('08-preview-board');
  await confirmPreview('Horse-use credit applied to board');
  await page.getByText('drafted').waitFor();

  S('Barn Care: group farrier appointment, advance billing, mark done once, provider paid, closed (T7, R2-4)');
  await page.goto('http://127.0.0.1:5173/care/new');
  await page.getByRole('radio', { name: 'Farrier' }).waitFor();
  await page.getByLabel('Provider', { exact: true }).fill('Smith Farrier');
  await page.getByRole('button', { name: 'All horses' }).click();
  await page.getByRole('radio', { name: 'Each horse' }).click();
  await page.getByLabel('Service for Biscuit', { exact: true }).fill('Front shoes');
  await page.getByLabel('Amount', { exact: true }).nth(0).fill('150');
  await page.getByLabel('Service for Maple', { exact: true }).fill('Trim');
  await page.getByLabel('Amount', { exact: true }).nth(1).fill('50');
  await expectValue(page.getByLabel('Who pays for Maple', { exact: true }), 'farm');
  await page.getByRole('button', { name: 'Review appointment' }).click();
  await confirmPreview('Nothing is charged until you bill the owners.');
  await page.getByRole('button', { name: 'Bill owners in advance' }).click();
  await page.getByTestId('care-review').getByText(/Jordan Lee · \$150\.00/).waitFor();      // review before any charge
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPreview('Draft care invoice for Jordan Lee');
  await page.getByRole('button', { name: 'Mark as done' }).click();
  await page.getByLabel('Amount for Biscuit', { exact: true }).fill('165');
  await page.getByRole('button', { name: 'Add a note' }).first().click();
  await page.getByLabel('Note for Biscuit', { exact: true }).fill('Reset fronts; slight flare left fore');
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPreview('Current amount 150.00 → 165.00');
  await page.getByText(/History updated for 2 horses/).waitFor();
  await page.getByText('Provider to pay').first().waitFor();
  await page.getByRole('link', { name: 'Next appointment' }).waitFor();                     // repeats every 6 weeks
  await page.getByRole('button', { name: 'Pay provider' }).click();
  await expectValue(page.getByLabel('Amount paid', { exact: true }), '215.00');
  await page.getByRole('button', { name: 'Preview' }).click();
  await confirmPreview('Paid Smith Farrier');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await confirmPreview();
  await page.getByText('Closed', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Farrier appointment' }).waitFor();
  await shot('09a-care-reconciled');

  S('Barn Care: a horse not seen is not charged, even after advance billing; no duplicate charges (R2-4)');
  await page.goto('http://127.0.0.1:5173/care/new');
  await page.getByRole('radio', { name: 'Vaccinations' }).click();
  await page.getByLabel('Provider', { exact: true }).fill('Dr. Sample');
  await page.getByRole('button', { name: 'All horses' }).click();
  await page.getByLabel('Price per horse', { exact: true }).fill('90');
  await page.getByRole('button', { name: 'Review appointment' }).click();
  await confirmPreview();
  await page.getByRole('button', { name: 'Bill owners in advance' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPreview('Draft care invoice for Jordan Lee');
  await page.getByRole('button', { name: 'Mark as done' }).click();
  await page.getByLabel('Biscuit was seen', { exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Schedule the next appointment' }).uncheck();
  await page.getByRole('button', { name: 'Continue' }).click();
  await confirmPreview('Biscuit: not seen, nothing charged');
  await page.getByText('Not seen', { exact: true }).waitFor();
  if (await page.getByRole('button', { name: /bill owners/i }).count()) throw new Error('A horse that was not seen is still waiting to be billed');
  await shot('09b-care-exception');

  S('health: bulk vaccination update with an exception; Coggins never assumed current (R2-5)');
  await page.goto('http://127.0.0.1:5173/horses/vaccinations');
  await page.getByLabel('Which vaccines (optional)', { exact: true }).fill('Spring: EWT, West Nile, Rabies');
  await page.getByRole('checkbox', { name: 'Maple' }).uncheck();
  await page.getByRole('button', { name: 'Save for 1 horse' }).click();
  await page.getByText('Vaccinations recorded for 1 horse').waitFor();
  const overview = page.getByTestId('health-overview');
  const biscuitCard = overview.getByRole('link', { name: /Biscuit/ });
  const mapleCard = overview.getByRole('link', { name: /Maple/ });
  await biscuitCard.locator('.health-cell', { hasText: 'Vaccinations' }).getByText('Current').waitFor();
  await mapleCard.locator('.health-cell', { hasText: 'Vaccinations' }).getByText('Current').waitFor();   // from the Barn Care vaccinations completed above
  await mapleCard.locator('.health-cell', { hasText: 'Coggins' }).getByText('Not on file').waitFor();     // never assumed current
  await biscuitCard.locator('.health-cell', { hasText: 'Farrier' }).getByText(/Next/).waitFor();         // from the completed appointment
  await shot('09e-health-overview');
  await biscuitCard.click();
  await page.getByTestId('health-glance').waitFor();
  await page.getByText('Front shoes').first().waitFor();                                                  // history from Barn Care

  S('T10: turn Lessons off, history stays; turn back on');
  await page.goto('http://127.0.0.1:5173/settings/services');
  await page.getByRole('heading', { name: 'Services & Pricing' }).waitFor();
  await page.getByRole('switch', { name: 'Offer Lessons & packages' }).click();
  await page.getByText('Lessons & packages turned off. Past records are kept.').waitFor();
  await page.locator('nav.tabbar').getByRole('link', { name: 'Lessons' }).waitFor({ state: 'detached' });
  await nav('Clients');
  await page.getByRole('link', { name: /The Parker Family/ }).click();
  await page.locator('.stat').getByText('$140.00').first().waitFor();     // balances intact
  await page.goto('http://127.0.0.1:5173/settings/services');
  await page.getByRole('switch', { name: 'Offer Lessons & packages' }).click();
  await page.getByText('Lessons & packages turned on').waitFor();          // save confirmation
  await page.locator('nav.tabbar').getByRole('link', { name: 'Lessons' }).waitFor();
  await page.getByRole('button', { name: '+ Add lesson package' }).click();
  await page.getByLabel('Name').fill('Ten-lesson package');
  await page.getByLabel('Price', { exact: true }).fill('520');
  await page.getByLabel('Lessons included').fill('10');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByText('Ten-lesson package added at $520.00').waitFor();
  await page.getByText(/\$520\.00 · 10 lessons/).waitFor();
  // Rename going forward and change the price from a start date (R2-9.5); explicit Save.
  await page.getByRole('button', { name: 'Edit Ten-lesson package' }).click();
  await page.getByLabel('Name').fill('Ten-ride package');
  await page.getByText('Invoices you already have keep the old wording.').waitFor();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Ten-ride package saved').waitFor();
  const svcText = await page.locator('main').innerText();
  for (const bad of ['Proposal', 'stretch goal', 'Christmas', 'Coming soon', 'January']) if (svcText.includes(bad)) throw new Error(`Internal note visible on Services & Pricing: ${bad}`);
  await shot('09-services');

  S('repeating lesson: set up weekly, change one, change future, end (D62)');
  {
    const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    await page.goto('http://127.0.0.1:5173/lessons/new');
    await page.getByLabel('Client', { exact: true }).selectOption({ label: 'The Parker Family' });
    await page.getByLabel('Rider', { exact: true }).selectOption({ label: 'Ava Parker' });
    await page.getByLabel('Date', { exact: true }).fill(tomorrow);
    await page.getByRole('radio', { name: 'Every week' }).click();
    await page.getByLabel('Time', { exact: true }).fill('16:00');
    await page.getByText(/The next eight weeks are put on the schedule/).waitFor();
    await page.getByRole('button', { name: 'Set up repeating lesson' }).click();
    await page.getByText(/Repeating lesson set up: [0-9]+ lessons scheduled/).waitFor();
    // Setting the same repeating lesson up again is caught before anything is saved (R2-7).
    await page.goto('http://127.0.0.1:5173/lessons/new');
    await page.getByRole('radiogroup', { name: 'Lesson type' }).waitFor();          // type and price always shown
    await page.getByText(/Trainer: you\./).waitFor();                              // no trainers yet: says so
    await page.getByLabel('Client', { exact: true }).selectOption({ label: 'The Parker Family' });
    await page.getByLabel('Rider', { exact: true }).selectOption({ label: 'Ava Parker' });
    await page.getByLabel('Date', { exact: true }).fill(tomorrow);
    await page.getByRole('radio', { name: 'Every week' }).click();
    await page.getByLabel('Time', { exact: true }).fill('16:00');
    await page.getByRole('button', { name: 'Set up repeating lesson' }).click();
    await page.getByTestId('lesson-clash').getByText('This looks like a duplicate').waitFor();
    await page.getByTestId('lesson-clash').getByText(/Ava Parker already has a lesson/).first().waitFor();
    await shot('06-lesson-duplicate');
    await page.getByRole('button', { name: 'Change the lesson' }).click();
    await page.getByTestId('lesson-clash').waitFor({ state: 'detached' });
    await page.goto('http://127.0.0.1:5173/lessons');
    await page.getByRole('radio', { name: 'Week' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('repeating lesson').first().waitFor();
    await shot('06a-lessons-week');
    // Change only one occurrence.
    await page.getByRole('button', { name: /Ava Parker, 4:00 PM/ }).first().click();
    await page.getByText(/Every .* at 4:00 PM/).waitFor();
    await page.getByRole('button', { name: 'Change lesson' }).click();
    await page.getByLabel('Time', { exact: true }).fill('17:15');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('This lesson was changed').waitFor();
    await page.getByRole('button', { name: /Ava Parker, 5:15 PM/ }).waitFor();
    // Change this and future occurrences from the following week.
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Ava Parker, 4:00 PM/ }).first().click();
    await page.getByRole('button', { name: 'Change lesson' }).click();
    await page.getByRole('radio', { name: 'This and future lessons' }).click();
    await page.getByLabel('Time', { exact: true }).fill('18:00');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText(/Future lessons updated/).waitFor();
    await page.getByRole('button', { name: /Ava Parker, 6:00 PM/ }).first().waitFor();
    await page.getByRole('button', { name: /Ava Parker, 4:00 PM/ }).waitFor({ state: 'detached' });
    // End the series.
    await page.getByRole('button', { name: /Ava Parker, 6:00 PM/ }).first().click();
    await page.getByRole('button', { name: 'End the repeating lesson' }).click();
    await page.getByText(/Repeating lesson ended/).waitFor();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('No lessons.').waitFor();                               // nothing left after the end
  }

  S('settings: billing saved with confirmation; boarding due date configurable with live examples');
  await page.goto('http://127.0.0.1:5173/settings');
  await page.getByRole('link', { name: /Billing & payments/ }).click();
  await page.getByLabel('Invoices are due', { exact: true }).fill('20');
  await page.getByRole('button', { name: 'Save change' }).click();
  await page.getByText('Billing & payments saved').waitFor();
  await page.getByRole('region', { name: 'Unsaved changes' }).waitFor({ state: 'detached' });   // no leftover save bar (R2-8.4)
  await page.goto('http://127.0.0.1:5173/settings/boarding');
  await page.getByText('Due on the last day of the month of service.').waitFor();
  await page.getByText(/In advance/).click();
  await page.getByLabel(/^Due on/).selectOption('1');
  await page.getByText('Due on the 1st of the month before service.').waitFor();
  await page.getByLabel(/Suggest a late fee/).check();
  await page.getByLabel('Late fee', { exact: true }).fill('25');
  await shot('09b-settings-boarding');
  // The last setting on the page is visible and tappable above the save bar and tab bar (R2-8.5).
  const lastField = page.getByLabel('Late fee', { exact: true });
  await lastField.scrollIntoViewIfNeeded();
  await lastField.click({ trial: true });
  await page.getByRole('button', { name: 'Save 4 changes' }).click();
  await page.getByText('Boarding saved').waitFor();
  await page.reload();
  await page.getByText('Due on the 1st of the month before service.').waitFor();
  await page.goto('http://127.0.0.1:5173/settings/backups');
  await page.getByText('You have not downloaded a backup yet.').waitFor();
  const [bdl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download full backup' }).click()]);
  await bdl.saveAs(`${SHOTS}/backup.json`);
  const backup = JSON.parse(readFileSync(`${SHOTS}/backup.json`, 'utf8'));
  if (backup.kind !== 'southern-crown-backup' || !backup.collections.invoices?.length || !backup.collections.accounts?.length) throw new Error('Backup is missing records');
  if (backup.skipped.length) throw new Error(`Backup skipped: ${backup.skipped.join(', ')}`);
  await page.getByText('Backup downloaded').waitFor();
  await page.getByText(/^Last downloaded /).waitFor();
  await shot('09d-settings-backups');
  await page.goto('http://127.0.0.1:5173/settings');
  await page.getByRole('link', { name: /Services/ }).first().waitFor();
  await shot('09c-settings-home');

  S('Today with attention items');
  await nav('Today');
  await page.getByText('Unpaid invoices').first().waitFor();
  await shot('10-today-end');

  S('demo sample data on a fresh database: balances match the engine');
  await page.goto('http://127.0.0.1:5173/more');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await seedEmulator();
  await page.goto('http://127.0.0.1:5173/');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByText(/Good (morning|afternoon|evening), Esther/).waitFor();
  await page.goto('http://127.0.0.1:5173/more');
  await page.getByRole('button', { name: 'Add sample data' }).click();
  await page.getByText('Sample data added.').waitFor({ timeout: 90000 });
  await nav('Clients');
  const expectBalance = async (name, amount) => page.getByRole('link', { name: new RegExp(name) }).filter({ hasText: amount }).waitFor({ timeout: 10000 });
  await expectBalance('Grace Bennett', '$75.00');          // $150 of lessons, $75 paid
  await expectBalance('Sophie Delgado', '$730.00');        // finalized board: $750 − $20 horse-use (farrier $160 is on a draft)
  await expectBalance('Caroline Hayes', '$750.00');        // finalized board (farrier $50 is on a draft)

  S('financial consistency: the same figure is the same amount on Today, Finances and client pages (R2-3)');
  await page.getByRole('link', { name: /Sophie Delgado/ }).click();
  await page.getByTestId('client-unpaid').getByText('$730.00').waitFor();
  await page.locator('.stat', { hasText: 'Not invoiced yet' }).getByText('$160.00').waitFor();
  await nav('Today');
  await page.getByTestId('today-unpaid').getByText('$1,555.00').waitFor();   // 75 + 730 + 750; drafts excluded
  await page.getByText(/Not invoiced yet: \$210\.00/).waitFor();           // farrier drafts 160 + 50
  await nav('Finances');
  await page.getByTestId('fin-unpaid').getByText('$1,555.00').waitFor();
  await page.locator('.stat-tile', { hasText: 'Not invoiced yet' }).getByText('$210.00').waitFor();
  await nav('Clients');
  await page.getByRole('link', { name: /The Whitfield Family/ }).click();
  await page.locator('.stat dd', { hasText: /^6$/ }).waitFor();   // 8-lesson package, 2 used
  await nav('Today');
  await page.getByText('Lily Whitfield on Pepper').waitFor();
  await page.getByText(/1 past lesson/).waitFor();
  await shot('11-demo-today');
  await page.getByText('Admiral: Rabies').waitFor();                          // sample reminders on Today
  await page.getByTestId('care-upcoming').getByText(/Farrier · Sample Farrier Co\./).waitFor();   // the barn's next farrier round
  await page.getByText('Pepper: Coggins test').waitFor();
  await nav('Horses');
  await page.getByRole('link', { name: /Juniper/ }).waitFor();
  await shot('12-horses');
  await page.getByRole('link', { name: /Juniper/ }).click();
  await page.getByRole('heading', { name: 'Juniper' }).waitFor();
  await page.getByText('Omeprazole').waitFor();
  await page.getByText('Marco Delgado').waitFor();
  await shot('13-horse-profile');
  await page.getByRole('radio', { name: 'Health' }).click();
  await page.getByText('Front shoes').first().waitFor();
  await shot('14-horse-health');
  await page.getByRole('radio', { name: 'Photos & files' }).click();
  await page.getByText('These are sample images').waitFor();
  await shot('15-horse-media');
  await page.goto('http://127.0.0.1:5173/horses/feed-chart');
  await page.getByTestId('feed-cards').getByText(/Allergies: Sensitive to permethrin/).waitFor();
  await page.getByTestId('feed-cards').getByText(/Omeprazole/).waitFor();      // phone: one card per horse
  await page.getByRole('button', { name: 'Edit feeding for Juniper' }).click();
  await page.getByLabel('Morning', { exact: true }).fill('3 qt performance feed + 1 cup oil');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Feeding for Juniper saved').waitFor();
  await page.getByRole('heading', { name: 'Feed chart' }).waitFor();             // still on the chart
  await page.getByTestId('feed-cards').getByText('3 qt performance feed + 1 cup oil').waitFor();
  await shot('15b-feed-chart');
  await page.goto('http://127.0.0.1:5173/horses');
  await page.getByRole('link', { name: /Juniper/ }).click();
  await page.getByRole('heading', { name: 'Juniper' }).waitFor();
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.getByRole('radio', { name: 'Overview' }).click();
  await page.locator('nav.sidenav').getByRole('link', { name: 'Boarding' }).waitFor();
  await page.screenshot({ path: `${SHOTS}/16-desktop-horse.png` });
  await page.locator('nav.sidenav').getByRole('link', { name: 'Today' }).click();
  await page.screenshot({ path: `${SHOTS}/17-desktop-today.png` });
  await page.setViewportSize({ width: 412, height: 860 });
  await page.goto('http://127.0.0.1:5173/more');
  await page.getByRole('button', { name: 'Add sample data' }).click();
  await page.getByText('Sample data can only be added to an empty demo.').waitFor();

  S('invoice workflow: edit a draft, finalize, mark as sent, paid in full (R2-10)');
  {
    await nav('Finances');
    await page.getByRole('button', { name: /Sophie Delgado.*Draft, not finalized/ }).click();
    await page.getByText('Finalize gives the invoice its number').waitFor();
    // Add a charge straight onto the draft.
    await page.getByRole('button', { name: '+ Add a charge' }).click();
    await page.getByLabel('What is it for?', { exact: true }).fill('Fly spray');
    await page.getByLabel('Price', { exact: true }).fill('15');
    await page.getByRole('dialog').getByRole('button', { name: 'Preview', exact: true }).click();
    await confirmPreview('$15.00');
    // Care lines are corrected on the visit, so they offer no amount change here.
    if (await page.getByRole('button', { name: /^Change amount of Trim|^Change amount of Front/ }).count()) throw new Error('Care line offers an amount change on the invoice');
    await page.getByRole('button', { name: 'Change amount of Fly spray' }).click();
    await page.getByLabel('New amount', { exact: true }).fill('20');
    await page.getByLabel('Reason', { exact: true }).fill('Two bottles');
    await page.getByRole('dialog').getByRole('button', { name: 'Preview', exact: true }).click();
    await confirmPreview('$20.00');
    // Take it off: it is still owed and waits to be invoiced; then put it back.
    await page.getByRole('button', { name: /^Take Fly spray.* off this invoice/ }).click();
    await confirmPreview();
    await page.getByText(/back in Ready to invoice/).waitFor();
    await page.getByRole('button', { name: /^Add Fly spray.* to this invoice/ }).click();
    await confirmPreview();
    await page.locator('dl.effects').getByText('$180.00').waitFor();            // farrier 160 + spray 20
    await shot('18-draft-edited');
    await page.getByRole('button', { name: 'Finalize invoice' }).click();
    await confirmPreview(/SCE-\d{4}-\d{4}/);
    await page.getByText('Finalized, not sent').first().waitFor();
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    await pdf.path();
    await page.getByTestId('sent-on').getByText(/Not marked as sent/).waitFor();   // a download is not "sent"
    await page.getByRole('button', { name: 'Mark as sent' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await confirmPreview(/Marked as sent/);
    await page.getByTestId('sent-on').getByText(/Sent to the client on/).waitFor();
    await page.locator('.badge', { hasText: /^Sent$/ }).waitFor();
    await page.getByRole('button', { name: 'Paid in full · $180.00' }).click();
    await page.getByRole('dialog', { name: /Paid in full/ }).getByText('$180.00').first().waitFor();
    await page.getByRole('dialog').getByRole('button', { name: 'Preview', exact: true }).click();
    await confirmPreview('$180.00');
    await page.locator('.badge', { hasText: /^Paid$/ }).waitFor();
    if (await page.getByRole('button', { name: /Paid in full/ }).count()) throw new Error('Paid in full still offered after payment');
    await shot('19-invoice-paid');
    await nav('Clients');
    await expectBalance('Sophie Delgado', '$730.00');                            // board still unpaid; farrier + spray paid
  }

  S('Website Studio: suggested pages, edit, save, preview (nothing published)');
  await page.goto('http://127.0.0.1:5173/more');
  await page.getByRole('link', { name: /^Website/ }).first().click();
  await page.getByText('not published', { exact: false }).first().waitFor();
  await page.getByRole('button', { name: 'Create suggested pages' }).click();
  for (const p of ['Home', 'About', 'Riding Program', 'Boarding', 'Experiences', 'Contact']) await page.getByRole('link', { name: new RegExp(`^${p}`) }).waitFor();
  await shot('30-studio-pages');
  await page.getByRole('link', { name: /^Home/ }).click();
  await page.getByRole('button', { name: /Building confident riders/ }).click();
  const heading = page.getByLabel('Heading', { exact: true });
  await heading.fill('Building confident riders. Developing exceptional partnerships!');
  await page.getByLabel('Button link').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Fix the items listed below before saving.').waitFor();
  await page.getByLabel('Button link').fill('/contact');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Saved. Still private: nothing is published.').waitFor();
  await shot('31-studio-home-editor');
  await page.reload();
  await page.getByRole('button', { name: /exceptional partnerships!/ }).click();
  // UR-3.2: unsaved changes are not lost by tapping away.
  await page.getByLabel('Heading', { exact: true }).fill('Unsaved heading');
  page.off('dialog', acceptDialogs);
  let warned = '';
  page.once('dialog', (d) => { warned = d.message(); d.dismiss(); });
  await page.locator('nav.tabbar').getByRole('link', { name: 'Clients' }).click();
  await page.waitForTimeout(300);
  if (!/not saved/.test(warned) || !page.url().includes('/studio/page/')) throw new Error('Unsaved warning missing');
  page.on('dialog', acceptDialogs);
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.getByRole('link', { name: 'Preview' }).click();
  const site = page.locator('.sx-site');
  await site.getByRole('heading', { name: /exceptional partnerships!/ }).waitFor();
  await site.getByText('Welcome to Southern Crown').waitFor();            // placeholder visible in private preview
  await site.getByText('Placeholder: not published').first().waitFor();
  await shot('32-studio-preview-phone');
  await page.getByRole('radio', { name: 'Computer' }).click();
  await shot('33-studio-preview-desktop');
  await page.getByLabel('Show private and placeholder sections').uncheck();
  await site.getByText('Nothing on this page is visible to the public yet.').waitFor();   // Home page itself is still Private
  if (await site.getByText('Welcome to Southern Crown').count()) throw new Error('Placeholder shown in public view');
  if (await site.getByRole('button', { name: 'Experiences' }).count()) throw new Error('Disabled page in public menu');

  S('website studio: announcements and testimonials');
  await page.goto('http://127.0.0.1:5173/studio/announcements');
  await page.getByRole('link', { name: 'Add' }).click();
  await page.getByLabel('Title').fill('Two boarding stalls open');
  await page.getByLabel('First day shown (optional)').fill('2026-12-20');
  await page.getByLabel('Last day shown (optional)').fill('2026-12-01');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByText('The end date is before the start date.').waitFor();
  await page.getByLabel('First day shown (optional)').fill('');
  await page.getByLabel('Last day shown (optional)').fill('');
  await page.getByRole('radiogroup', { name: 'Visibility' }).getByRole('radio', { name: 'On my website' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByText('Saved. Still private: nothing is published.').waitFor();
  await page.goto('http://127.0.0.1:5173/studio/announcements/new');
  await page.getByLabel('Kind of announcement').selectOption('camps');
  await page.getByLabel('Title').fill('Summer riding camp');
  await page.getByLabel('First day shown (optional)').fill('2099-06-01');
  await page.getByRole('radiogroup', { name: 'Visibility' }).getByRole('radio', { name: 'On my website' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByText('Saved. Still private: nothing is published.').waitFor();
  await page.goto('http://127.0.0.1:5173/studio/announcements');
  await page.getByRole('link', { name: /Two boarding stalls open.*On my website/s }).waitFor();
  await page.getByRole('link', { name: /Summer riding camp.*Scheduled/s }).waitFor();
  // Testimonial: saved without permission, then permission recorded and approved by the owner.
  await page.goto('http://127.0.0.1:5173/studio/testimonials/new');
  await page.getByLabel('Quote', { exact: true }).fill('Our daughter counts the days until her lesson.');
  await page.getByLabel('How they are named on the website').fill('Parent of a young rider');
  await page.getByRole('radiogroup', { name: 'Visibility' }).getByRole('radio', { name: 'On my website' }).click();
  if (await page.getByLabel('I approve this quote for the website').isEnabled()) throw new Error('Approval allowed without permission');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByText('Saved. Still private: nothing is published.').waitFor();
  await page.goto('http://127.0.0.1:5173/studio/testimonials');
  await page.getByRole('link', { name: /counts the days.*Needs permission/s }).click();
  await page.getByLabel('The person gave written permission to publish this quote and name').check();
  await page.getByLabel('How and when permission was given (private)').fill('Text message, Dec 2 (fictional)');
  await page.getByLabel('I approve this quote for the website').check();
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await page.getByText('Saved. Ready for the website; still private until the website is published.').waitFor();
  // Show the testimonials section on Home (privately), then preview.
  await page.goto('http://127.0.0.1:5173/studio/page/home');
  await page.getByRole('button', { name: /What families say/ }).click();
  await page.getByRole('radiogroup', { name: 'Section visibility' }).getByRole('radio', { name: 'Private' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByText('Saved. Still private: nothing is published.').waitFor();
  await page.goto('http://127.0.0.1:5173/studio/preview/home');
  await site.getByText('Two boarding stalls open').waitFor();
  await site.getByText('Scheduled: shows from Jun 1, 2099').waitFor();
  await site.getByText('Our daughter counts the days until her lesson.').waitFor();
  if (await site.getByText('Text message, Dec 2').count()) throw new Error('Private permission note shown in preview');
  await shot('34-studio-announcements-preview');

  S('one-tap visitor demo: no account, isolated sandbox');
  const openVisitor = async (tag) => {
    const vctx = await browser.newContext({ ...devices['Pixel 7'] });
    const vp = await vctx.newPage();
    vp.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`[${step}/${tag}] ${m.text()}`); });
    vp.on('pageerror', (e) => errors.push(`[${step}/${tag}] ${e.message}`));
    await vp.goto('http://127.0.0.1:5173/');
    const t0 = Date.now();
    await vp.getByRole('button', { name: 'Explore the demo' }).click();
    await vp.getByText('Lily Whitfield on Pepper').waitFor({ timeout: 120000 });
    console.log(`  ${tag}: tap to filled Today in ${Date.now() - t0} ms`);
    return { vctx, vp };
  };
  const v1 = await openVisitor('visitor 1');
  await v1.vp.screenshot({ path: `${SHOTS}/20-visitor-today.png`, fullPage: true });
  await v1.vp.locator('nav.tabbar').getByRole('link', { name: 'Clients' }).click();
  await v1.vp.getByRole('link', { name: /Grace Bennett/ }).filter({ hasText: '$75.00' }).waitFor({ timeout: 10000 });
  await v1.vp.goto('http://127.0.0.1:5173/clients/new');
  await v1.vp.getByRole('radio', { name: 'Family' }).click();
  await v1.vp.getByLabel(/Family name/).fill('Visitor One Family');
  await v1.vp.getByLabel(/First rider/).fill('Vee One');
  await v1.vp.getByRole('button', { name: 'Save client' }).click();
  await v1.vp.getByRole('heading', { name: 'Visitor One Family' }).waitFor();
  // Reload keeps the same private demo (no second setup).
  await v1.vp.reload();
  await v1.vp.goto('http://127.0.0.1:5173/clients');
  await v1.vp.getByRole('link', { name: /Visitor One Family/ }).waitFor({ timeout: 15000 });
  const v2 = await openVisitor('visitor 2');
  await v2.vp.locator('nav.tabbar').getByRole('link', { name: 'Clients' }).click();
  await v2.vp.getByRole('link', { name: /Grace Bennett/ }).waitFor();
  if (await v2.vp.getByRole('link', { name: /Visitor One Family/ }).count()) throw new Error('Visitor 2 can see visitor 1 data');
  // The invited demo owner does not see visitor data either.
  await page.goto('http://127.0.0.1:5173/clients');
  await page.getByRole('link', { name: /Grace Bennett/ }).waitFor();
  if (await page.getByRole('link', { name: /Visitor One Family/ }).count()) throw new Error('Invited owner can see visitor data');
  // Start over: a fresh sandbox.
  await v1.vp.goto('http://127.0.0.1:5173/more');
  // UR-4.4: asks first. Declining keeps everything; accepting starts fresh.
  v1.vp.once('dialog', (d) => { if (!/Start over with fresh sample data\?/.test(d.message())) throw new Error('unexpected dialog'); d.dismiss(); });
  await v1.vp.getByRole('button', { name: 'Start over with fresh sample data' }).click();
  await v1.vp.waitForTimeout(500);
  await v1.vp.goto('http://127.0.0.1:5173/clients');
  await v1.vp.getByRole('link', { name: /Visitor One Family/ }).waitFor();
  await v1.vp.goto('http://127.0.0.1:5173/more');
  v1.vp.once('dialog', (d) => d.accept());
  await v1.vp.getByRole('button', { name: 'Start over with fresh sample data' }).click();
  await v1.vp.getByText('Lily Whitfield on Pepper').waitFor({ timeout: 120000 });
  await v1.vp.goto('http://127.0.0.1:5173/clients');
  await v1.vp.getByRole('link', { name: /Grace Bennett/ }).waitFor();
  if (await v1.vp.getByRole('link', { name: /Visitor One Family/ }).count()) throw new Error('Start over kept old data');
  // Storage proof of concept (D60) with device test storage: photo, PDF, previews, viewer, website photo test.
  {
    const vp = v2.vp;
    await vp.goto('http://127.0.0.1:5173/more');
    await vp.getByRole('link', { name: /Photo storage test/ }).click();
    await vp.getByRole('button', { name: 'Try the screens without Google' }).click();
    const sample = readFileSync(new URL('../lab-assets/website-sample.jpg', import.meta.url));
    await vp.locator('input[type=file][multiple]').setInputFiles({ name: 'pony.jpg', mimeType: 'image/jpeg', buffer: sample });
    await vp.getByText('pony.jpg: Saved ✓').waitFor();
    await vp.locator('input[type=file][accept="application/pdf"]').setInputFiles({ name: 'coggins-sample.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') });
    await vp.getByText('coggins-sample.pdf: Saved ✓').waitFor();
    await vp.getByRole('button', { name: /Open pony\.(webp|jpg)/ }).locator('img').waitFor();
    await vp.getByRole('button', { name: /Open pony/ }).click();
    await vp.getByRole('dialog').locator('img').waitFor();
    await vp.getByRole('button', { name: 'Close' }).click();
    await vp.getByRole('button', { name: 'Open coggins-sample.pdf' }).click();
    await vp.getByRole('link', { name: 'Open the PDF' }).waitFor();
    vp.once('dialog', (d) => d.accept());
    await vp.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await vp.getByText('3. Files (1)').waitFor();
    await vp.getByRole('button', { name: 'Run the website photo test' }).click();
    await vp.getByText(/Firestore \(median of 3\)/).first().waitFor({ timeout: 30000 });
    console.log('Storage lab website test:', (await vp.locator('.card', { hasText: 'Website photo speed' }).innerText()).replace(/\n+/g, ' | '));
    await vp.getByText(/Prepared library photo/).first().waitFor();
    await vp.screenshot({ path: `${SHOTS}/40-storage-lab.png`, fullPage: true });
  }
  await v1.vctx.close(); await v2.vctx.close();

  console.log(errors.length ? `\nConsole errors:\n${errors.join('\n')}` : '\nNo console errors.');
  console.log('E2E PASSED');
  process.exitCode = errors.length ? 1 : 0;
} catch (e) {
  await shot('zz-failure').catch(() => {});
  console.error(`E2E FAILED at step "${step}": ${e.message}`);
  if (errors.length) console.error(errors.join('\n'));
  process.exitCode = 1;
} finally {
  if (failed.size) console.log(`Failed network requests (outside the emulators):\n${[...failed].join('\n')}`);
  await browser.close();
  stopServer();
  setTimeout(() => process.exit(process.exitCode ?? 0), 500);
}
