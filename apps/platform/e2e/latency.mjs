// Measures first-run setup and app load under phone-like latency (emulator backend).
// Usage (from repo root): npm run build:emulator -w @sce/platform && firebase emulators:exec --only auth,firestore --project demo-sce-dev "node apps/platform/e2e/latency.mjs"
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { seedEmulator } from './seed-emulator.mjs';
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(`${execSync('npm root -g').toString().trim()}/playwright`); }
const ROOT = new URL('../', import.meta.url).pathname;
const LAT = Number(process.env.LATENCY_MS ?? 400);
const server = spawn('npx', ['vite', 'preview', '--mode', 'emulator', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: ROOT, stdio: 'pipe', detached: true });
await new Promise((res) => server.stdout.on('data', (d) => String(d).includes('5173') && res()));
const browser = await pw.chromium.launch();
const out = {};
try {
  const { email, password } = await seedEmulator();
  const ctx = await browser.newContext({ ...pw.devices['Pixel 7'] });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LAT, downloadThroughput: 1.5e6 / 8 * 8, uploadThroughput: 750e3 / 8 * 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let t = Date.now();
  await page.goto('http://127.0.0.1:5173/');
  await page.getByLabel('Email', { exact: true }).waitFor();
  out.signInScreenMs = Date.now() - t;
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  t = Date.now();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Accept invitation' }).waitFor();
  out.signInToInviteMs = Date.now() - t;
  t = Date.now();
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await page.getByRole('button', { name: 'Get started' }).waitFor();
  out.acceptToWelcomeMs = Date.now() - t;
  t = Date.now();
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByText(/Good (morning|afternoon|evening)/).waitFor({ timeout: 300000 });
  out.setupMs = Date.now() - t;
  t = Date.now();
  await page.reload();
  await page.getByText(/Good (morning|afternoon|evening)/).waitFor({ timeout: 120000 });
  out.reloadToTodayMs = Date.now() - t;
} catch (e) { out.error = e.message.split('\n')[0]; }
console.log(JSON.stringify({ latencyMs: LAT, cpuThrottle: 4, ...out }, null, 1));
await browser.close();
try { process.kill(-server.pid); } catch {}
process.exit(0);
