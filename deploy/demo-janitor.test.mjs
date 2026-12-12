// Proves the demo cleanup deletes ONLY expired visitor data and throwaway visitor sign-ins.
// Run: npm run test:janitor   (Auth + Firestore emulators, project demo-sce-janitor)
import assert from 'node:assert/strict';
import { config, runJanitor } from './demo-janitor.mjs';

const P = 'demo-sce-janitor';
const env = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', JANITOR_PROJECT: P };
const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${P}`;
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };
const DAY = 86400000, NOW = Date.now();
const ago = (d) => NOW - d * DAY;
const put = async (path, fields = {}) => {
  const body = { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, typeof v === 'number' ? { timestampValue: new Date(v).toISOString() } : { stringValue: String(v) }])) };
  const r = await fetch(`${FS}/${path}`, { method: 'PATCH', headers: H, body: JSON.stringify(body) });
  assert.ok(r.ok, `seed ${path}: ${r.status}`);
};
const exists = async (path) => (await fetch(`${FS}/${path}`, { headers: H })).ok;
const uids = async () => ((await (await fetch(`${AUTH}/accounts:batchGet?maxResults=100`, { headers: H })).json()).users ?? []).map((u) => u.localId).sort();
const v = (s) => `v-${s.padEnd(20, '0')}@visitor.invalid`;

await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });

// Sign-ins
const users = [
  { localId: 'invitedGoogle', email: 'owner@example.com', providerUserInfo: [{ providerId: 'google.com', rawId: 'g1', email: 'owner@example.com' }], createdAt: String(ago(60)), lastLoginAt: String(ago(60)) },
  { localId: 'invitedPassword', email: 'staff@example.com', createdAt: String(ago(60)), lastLoginAt: String(ago(60)) },
  // Looks like a visitor email but has a users/ record: must never be deleted.
  { localId: 'lookalike', email: v('lookalike'), createdAt: String(ago(60)), lastLoginAt: String(ago(60)) },
  // Visitor email but signed in with Google too: not a throwaway.
  { localId: 'mixed', email: v('mixed'), providerUserInfo: [{ providerId: 'google.com', rawId: 'g2', email: v('mixed') }], createdAt: String(ago(60)), lastLoginAt: String(ago(60)) },
  { localId: 'oldVisitor', email: v('old'), createdAt: String(ago(10)), lastLoginAt: String(ago(10)) },
  { localId: 'oldAnon', createdAt: String(ago(10)), lastLoginAt: String(ago(9)) },
  { localId: 'activeVisitor', email: v('active'), createdAt: String(ago(20)), lastLoginAt: String(ago(1)) },
  { localId: 'newVisitor', email: v('new'), createdAt: String(ago(1)), lastLoginAt: String(ago(1)) },
  { localId: 'orphanAnon', createdAt: String(ago(30)), lastLoginAt: String(ago(30)) },   // no sandbox (Start over failed)
];
const r = await fetch(`${AUTH}/accounts:batchCreate`, { method: 'POST', headers: H, body: JSON.stringify({ users }) });
assert.ok(r.ok, `auth seed ${r.status} ${await r.text()}`);

// Permanent demo records and invited users
await put('users/invitedGoogle', { role: 'owner' });
await put('users/lookalike', { role: 'staff' });
await put('accounts/top1', { name: 'Permanent demo client' });
await put('settings/environment', { kind: 'demo' });
await put('boardRuns/2026-12/accounts/top1', { status: 'done' });
// Sandboxes
const sandbox = async (uid, createdAt) => {
  await put(`visitors/${uid}`, { createdAt });
  await put(`visitors/${uid}/accounts/a1`, { name: 'Sample' });
  await put(`visitors/${uid}/boardRuns/2026-12/accounts/a1`, { status: 'done' });   // nested, parent doc missing
  await put(`visitors/${uid}/settings/brand`, { primary: '#191919' });
};
await sandbox('oldVisitor', ago(10));
await sandbox('oldAnon', ago(10));
await sandbox('ghost', ago(12));          // sign-in already gone (Start over): data still expires
await sandbox('activeVisitor', ago(20));  // old sandbox, but used yesterday: kept
await sandbox('newVisitor', ago(1));
await sandbox('lookalike', ago(30));      // has a users/ record: refused
await sandbox('invitedGoogle', ago(30));  // a real person's uid: refused
await sandbox('mixed', ago(30));          // not a throwaway sign-in: refused

// Guard rails
assert.throws(() => config({ ...env, JANITOR_PROJECT: 'sce-platform' }), /only runs on the demo project/);
assert.throws(() => config({ JANITOR_PROJECT: 'sce-platform', ACCESS_TOKEN: 'x' }), /only runs on the demo project/);
assert.throws(() => config({ JANITOR_PROJECT: 'southern-crown-equestrian', ACCESS_TOKEN: 'x' }), /only runs on the demo project/);
assert.throws(() => config({}), /ACCESS_TOKEN is required/);
assert.equal(config({ ...env, MAX_AGE_DAYS: '0' }).maxAgeDays, 3, 'age can never go below 3 days');

// Dry run changes nothing
const before = await uids();
const dry = await runJanitor({ dryRun: true, env, now: NOW, log: () => {} });
assert.equal(dry.sandboxesDeleted, 3);
assert.deepEqual(await uids(), before);
assert.ok(await exists('visitors/oldVisitor/accounts/a1'));

// Real run
const rep = await runJanitor({ env, now: NOW, log: (m) => console.log('  ', m) });
assert.equal(rep.sandboxesDeleted, 3, 'oldVisitor, oldAnon, ghost');
assert.equal(rep.keptActive, 1);
assert.equal(rep.accountsDeleted, 3, 'oldVisitor, oldAnon, orphanAnon');
for (const uid of ['oldVisitor', 'oldAnon', 'ghost']) {
  for (const p of [`visitors/${uid}`, `visitors/${uid}/accounts/a1`, `visitors/${uid}/boardRuns/2026-12/accounts/a1`, `visitors/${uid}/settings/brand`]) assert.equal(await exists(p), false, `${p} deleted`);
}
for (const uid of ['activeVisitor', 'newVisitor', 'lookalike', 'invitedGoogle', 'mixed']) {
  assert.ok(await exists(`visitors/${uid}/accounts/a1`), `${uid} sandbox kept`);
  assert.ok(await exists(`visitors/${uid}/boardRuns/2026-12/accounts/a1`), `${uid} nested kept`);
}
for (const p of ['users/invitedGoogle', 'users/lookalike', 'accounts/top1', 'settings/environment', 'boardRuns/2026-12/accounts/top1']) assert.ok(await exists(p), `${p} kept`);
assert.deepEqual(await uids(), ['activeVisitor', 'invitedGoogle', 'invitedPassword', 'lookalike', 'mixed', 'newVisitor'].sort());

// Idempotent
const again = await runJanitor({ env, now: NOW, log: () => {} });
assert.equal(again.sandboxesDeleted + again.accountsDeleted, 0);
console.log('JANITOR TESTS PASSED');
