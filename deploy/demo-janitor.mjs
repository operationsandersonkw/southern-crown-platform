// Daily cleanup of expired one-tap visitor demos (D52, D55). DEMO PROJECT ONLY.
//
// Deletes ONLY:
//   1. visitor sandboxes visitors/{uid}/** whose marker is older than the cutoff AND whose
//      visitor has not signed in since the cutoff (an active visitor keeps their demo);
//   2. throwaway visitor sign-ins (anonymous, or v-<20 chars>@visitor.invalid with a password
//      and no other provider) that have not been used since the cutoff.
// Never deletes: invited users (anyone with a users/{uid} record, any Google/other provider,
// any other email), top-level demo records, or anything outside visitors/{uid}/.
// Every document path is checked against that scope immediately before it is deleted.
//
// Free: runs on GitHub Actions minutes, uses Firestore/Auth on the free Spark plan, and is
// capped per run to stay far inside the daily free quota.
//
// Usage: node deploy/demo-janitor.mjs [--dry-run]
//   Production: ACCESS_TOKEN (short-lived, keyless, demo-janitor@sce-demo-2026) is required.
//   Tests: FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST + JANITOR_PROJECT=demo-*.

export const VISITOR_EMAIL = /^v-[a-z0-9]{20}@visitor\.invalid$/;
const UID = /^[A-Za-z0-9]{1,128}$/;
const DAY = 86400000;

export function config(env = process.env) {
  const emu = Boolean(env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST);
  const project = env.JANITOR_PROJECT ?? 'sce-demo-2026';
  // Hard limit: the real demo project, or an emulator-only demo-* project. Nothing else.
  if (emu ? !/^demo-[a-z0-9-]+$/.test(project) : project !== 'sce-demo-2026') throw new Error(`Refused: the cleanup only runs on the demo project (got ${project})`);
  if (emu && !(env.FIRESTORE_EMULATOR_HOST && env.FIREBASE_AUTH_EMULATOR_HOST)) throw new Error('Both emulators are required');
  const token = emu ? 'owner' : env.ACCESS_TOKEN;
  if (!token) throw new Error('ACCESS_TOKEN is required');
  return {
    project, token,
    maxAgeDays: Math.max(3, Number(env.MAX_AGE_DAYS ?? 7)),     // never shorter than 3 days
    maxDeletes: Number(env.MAX_DELETES ?? 12000),                // per run; free quota is 20k writes/day
    fs: `${emu ? `http://${env.FIRESTORE_EMULATOR_HOST}` : 'https://firestore.googleapis.com'}/v1/projects/${project}/databases/(default)/documents`,
    idt: `${emu ? `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com'}/v1/projects/${project}`,
  };
}

export async function runJanitor({ dryRun = false, now = Date.now(), env = process.env, log = console.log } = {}) {
  const c = config(env);
  const cutoff = now - c.maxAgeDays * DAY;
  const api = async (url, body, { optional = false } = {}) => {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
    if (r.status === 404 && optional) return null;   // a document that does not exist
    if (!r.ok) throw new Error(`${r.status} ${url.split('?')[0].replace(c.fs, 'firestore').replace(c.idt, 'auth')}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
  };
  const docsRoot = c.fs.slice(c.fs.indexOf('/projects/') + 1);   // projects/<p>/databases/(default)/documents
  const report = { sandboxesDeleted: 0, documentsDeleted: 0, accountsDeleted: 0, keptActive: 0, refused: [] };

  // ---- sign-ins: which accounts are throwaway visitors, and when were they last used ----
  const accounts = new Map();
  let pageToken;
  do {
    const r = await api(`${c.idt}/accounts:batchGet?maxResults=500${pageToken ? `&nextPageToken=${encodeURIComponent(pageToken)}` : ''}`);
    for (const u of r.users ?? []) accounts.set(u.localId, u);
    pageToken = r.nextPageToken;
  } while (pageToken);
  const lastUsed = (u) => Math.max(Number(u.lastLoginAt ?? 0), Number(u.createdAt ?? 0), Date.parse(u.lastRefreshAt ?? '') || 0);
  const isThrowaway = (u) => {
    const providers = (u.providerUserInfo ?? []).map((p) => p.providerId);
    const anonymous = providers.length === 0 && !u.email && !u.phoneNumber;
    const visitorPw = VISITOR_EMAIL.test(u.email ?? '') && providers.every((p) => p === 'password');
    return anonymous || visitorPw;
  };
  const hasUserRecord = async (uid) => Boolean(await api(`${c.fs}/users/${uid}`, undefined, { optional: true }));

  // ---- recursive delete, strictly inside visitors/{uid} ----
  const deleteTree = async (uid) => {
    const base = `${docsRoot}/visitors/${uid}`;
    const inScope = (name) => name === base || name.startsWith(`${base}/`);
    const names = [];
    const walk = async (parent) => {           // parent: a document path relative to c.fs ('' = root)
      const ids = (await api(`${c.fs}${parent ? `/${parent}` : ''}:listCollectionIds`, { pageSize: 300 })).collectionIds ?? [];
      for (const col of ids) {
        let tok;
        do {
          const r = await api(`${c.fs}/${parent}/${col}?pageSize=300&showMissing=true&mask.fieldPaths=_none${tok ? `&pageToken=${tok}` : ''}`);
          for (const d of r.documents ?? []) { names.push(d.name); await walk(d.name.slice(d.name.indexOf('/documents/') + 11)); }
          tok = r.nextPageToken;
        } while (tok);
      }
    };
    await walk(`visitors/${uid}`);
    names.push(base);
    const bad = names.filter((n) => !inScope(n));
    if (bad.length) throw new Error(`Refused: out-of-scope paths found for ${uid}`);
    if (dryRun) return names.length;
    for (let i = 0; i < names.length; i += 400) {
      await api(`${c.fs}:commit`, { writes: names.slice(i, i + 400).map((n) => { if (!inScope(n)) throw new Error('Refused'); return { delete: n }; }) });
    }
    return names.length;
  };

  // ---- 1. expired sandboxes ----
  const rows = await api(`${c.fs}:runQuery`, { structuredQuery: {
    from: [{ collectionId: 'visitors' }],
    where: { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'LESS_THAN', value: { timestampValue: new Date(cutoff).toISOString() } } },
    orderBy: [{ field: { fieldPath: 'createdAt' } }],
    limit: 200,
  } });
  const done = new Set();
  for (const row of rows) {
    if (!row.document) continue;
    if (!row.document.name.startsWith(`${docsRoot}/visitors/`) || row.document.name.split('/').length !== docsRoot.split('/').length + 2) continue; // top-level visitors/{uid} only
    const uid = row.document.name.split('/').pop();
    if (!UID.test(uid)) { report.refused.push(uid); continue; }
    const u = accounts.get(uid);
    if (u && !isThrowaway(u)) { report.refused.push(uid); continue; }            // a real person's uid: never
    if (u && lastUsed(u) >= cutoff) { report.keptActive++; continue; }            // still being used
    if (await hasUserRecord(uid)) { report.refused.push(uid); continue; }
    if (report.documentsDeleted >= c.maxDeletes) break;
    report.documentsDeleted += await deleteTree(uid);
    report.sandboxesDeleted++;
    done.add(uid);
  }

  // ---- 2. throwaway sign-ins unused since the cutoff (with or without a sandbox) ----
  const expired = [];
  for (const [uid, u] of accounts) {
    if (!isThrowaway(u) || lastUsed(u) >= cutoff || !UID.test(uid)) continue;
    // Keep the sign-in if its sandbox still exists (e.g. this run hit its cap); it goes next run.
    if (!done.has(uid) && await api(`${c.fs}/visitors/${uid}`, undefined, { optional: true })) continue;
    if (await hasUserRecord(uid)) { report.refused.push(uid); continue; }
    expired.push(uid);
  }
  for (let i = 0; i < expired.length && !dryRun; i += 1000) {
    await api(`${c.idt}/accounts:batchDelete`, { localIds: expired.slice(i, i + 1000), force: true });
  }
  report.accountsDeleted = expired.length;
  log(`${dryRun ? '[dry run] would delete' : 'Deleted'} ${report.sandboxesDeleted} expired demo(s) (${report.documentsDeleted} documents) and ${report.accountsDeleted} throwaway sign-in(s); kept ${report.keptActive} still in use${report.refused.length ? `; refused ${report.refused.length} non-visitor id(s)` : ''}.`);
  return report;
}

if (process.argv[1]?.endsWith('demo-janitor.mjs')) {
  runJanitor({ dryRun: process.argv.includes('--dry-run') }).catch((e) => { console.error(e.message); process.exit(1); });
}
