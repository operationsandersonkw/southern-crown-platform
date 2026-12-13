// Environment isolation (D41): a built app may contain only its own Firebase project.
// The business app may also carry the website project's public config (Website Studio publishes there).
// The demo app must contain neither the business nor the website project, and no publish code path.
import { readdirSync, readFileSync } from 'node:fs';
import { PROJECTS } from './projects.mjs';

const target = process.argv[2];
if (!['business', 'demo'].includes(target)) { console.error('Usage: check-bundle.mjs business|demo'); process.exit(1); }
const dir = new URL('../apps/platform/dist/', import.meta.url);
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = new URL(e.name + (e.isDirectory() ? '/' : ''), d); if (e.isDirectory()) walk(p); else if (/\.(js|html|json|webmanifest)$/.test(e.name)) files.push(p); } };
walk(dir);
const text = files.map((f) => readFileSync(f, 'utf8')).join('\n');
const allowed = target === 'business' ? ['business', 'website'] : ['demo'];
const problems = [];
for (const [name, p] of Object.entries(PROJECTS)) {
  const present = text.includes(p.key) || text.includes(`${p.id}.firebaseapp.com`) || text.includes(`"${p.id}"`);
  if (name === target && !present) problems.push(`its own project ${p.id} is missing`);
  if (!allowed.includes(name) && present) problems.push(`contains ${name} project ${p.id}`);
}
for (const marker of ['demo-sce-dev', '127.0.0.1:9099', 'connectFirestoreEmulator(']) if (text.includes(marker)) problems.push(`contains emulator code (${marker})`);
if (target === 'demo' && /publishSite|website-studio-publish/.test(text)) problems.push('demo build contains the publish code path');
if (target === 'business' && text.includes('sce-sample-data')) problems.push('business build contains the sample-data loader');
if (target === 'business' && /visitor\.invalid|Explore the demo|signInAnonymously|visitors\//.test(text)) problems.push('business build contains the one-tap visitor demo');
if (target === 'business' && /gsi\/client|Storage test|website-sample|drive\.file/.test(text)) problems.push('business build contains the storage proof of concept');
if (problems.length) { console.error(`Bundle isolation FAILED for ${target}:\n - ${problems.join('\n - ')}`); process.exit(1); }
console.log(`Bundle isolation OK for ${target} (${files.length} files checked).`);
