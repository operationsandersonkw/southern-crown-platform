// Deletes visitor demos (D52) older than MAX_AGE_DAYS from the DEMO project only:
// each sandbox's documents (visitors/{uid} and everything under it) and its sign-in.
// Runs in GitHub Actions with a keyless token for demo-janitor@sce-demo-2026 (deploy/setup-janitor.sh).
// Usage: node deploy/demo-janitor.mjs [--dry-run]
import { execSync } from 'node:child_process';
const PROJECT = 'sce-demo-2026';
const MAX_AGE_DAYS = Number(process.env.MAX_AGE_DAYS ?? 7);
const MAX_SANDBOXES = 300; // per run: stays far inside the free daily quota
const dry = process.argv.includes('--dry-run');
const token = execSync('gcloud auth print-access-token').toString().trim();
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const api = async (url, body) => {
  const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status} ${url.split('?')[0]}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
};
const cutoff = new Date(Date.now() - MAX_AGE_DAYS * 86400000).toISOString();
const rows = await api(`${FS}:runQuery`, { structuredQuery: {
  from: [{ collectionId: 'visitors' }],
  where: { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'LESS_THAN', value: { timestampValue: cutoff } } },
  limit: MAX_SANDBOXES,
} });
const uids = rows.filter((r) => r.document).map((r) => r.document.name.split('/').pop());
if (!uids.every((u) => /^[A-Za-z0-9]{1,128}$/.test(u))) throw new Error('Unexpected sandbox id');
console.log(`${uids.length} visitor demo(s) older than ${MAX_AGE_DAYS} days${dry ? ' (dry run)' : ''}`);
if (dry || !uids.length) process.exit(0);
for (const uid of uids) {
  // Recursive delete of exactly visitors/{uid}; the path is validated above.
  execSync(`npx firebase firestore:delete "visitors/${uid}" --recursive --force --project ${PROJECT}`, { stdio: 'inherit' });
}
await api(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:batchDelete`, { localIds: uids, force: true });
console.log('Cleanup done.');
