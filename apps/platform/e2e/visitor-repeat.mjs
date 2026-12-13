// Repeats the one-tap visitor demo setup to catch intermittent rule denials (emulator backend).
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { seedEmulator } from './seed-emulator.mjs';
const req = createRequire(import.meta.url);
let pw; try { pw = req('playwright'); } catch { pw = req(`${execSync('npm root -g').toString().trim()}/playwright`); }
const ROOT = new URL('../', import.meta.url).pathname;
const N = Number(process.env.RUNS ?? 6);
const server = spawn('npx', ['vite', 'preview', '--mode', 'emulator', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { cwd: ROOT, stdio: 'pipe', detached: true });
await new Promise((res) => server.stdout.on('data', (d) => String(d).includes('5173') && res()));
const browser = await pw.chromium.launch();
let bad = 0;
try {
  await seedEmulator();
  for (let i = 0; i < N; i++) {
    const ctx = await browser.newContext({ ...pw.devices[i % 2 ? 'iPhone 13' : 'Pixel 7'] });
    const p = await ctx.newPage();
    const logs = [];
    p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.text().slice(0, 600)); });
    await p.goto('http://127.0.0.1:5173/');
    await p.getByRole('button', { name: 'Explore the demo' }).click();
    const r = await Promise.race([
      p.getByText('Lily Whitfield on Pepper').first().waitFor({ timeout: 120000 }).then(() => 'ok'),
      p.getByText(/not allowed|went wrong|could not/i).first().waitFor({ timeout: 120000 }).then(() => 'error'),
    ]).catch((e) => `timeout ${e.message.split('\n')[0]}`);
    console.log(`run ${i}: ${r}`);
    if (r !== 'ok') { bad++; console.log((await p.locator('body').innerText()).slice(0, 600)); console.log(logs.join('\n---\n').slice(0, 4000)); }
    await ctx.close();
  }
} finally { await browser.close(); process.kill(-server.pid); }
console.log(bad ? `BAD ${bad}/${N}` : `ALL OK ${N}`);
