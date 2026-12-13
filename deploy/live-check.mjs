// After a deploy: check what the public can actually reach.
import { PROJECTS } from './projects.mjs';
const [target, what] = process.argv.slice(2);
const p = PROJECTS[target];
if (!p) { console.error('Unknown target'); process.exit(1); }
const fails = [];
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails.push(msg); };
const origin = `https://${p.id}.web.app`;
const fs = (path) => fetch(`https://firestore.googleapis.com/v1/projects/${p.id}/databases/(default)/documents/${path}?key=${p.key}`, { headers: { Referer: `${origin}/` } });

if (what !== 'rules') {
  let r;
  for (let i = 0; i < 6; i++) { r = await fetch(`${origin}/?check=${Date.now()}`); if (r.ok) break; await new Promise((s) => setTimeout(s, 5000)); }
  const html = await r.text();
  ok(r.status === 200, `app is served at ${origin} (${r.status})`);
  ok(/noindex/.test(html), 'page asks search engines not to index it');
  ok(/frame-ancestors 'none'/.test(r.headers.get('content-security-policy') ?? ''), 'Content-Security-Policy header present');
  ok((r.headers.get('x-robots-tag') ?? '').includes('noindex'), 'X-Robots-Tag: noindex');
  const js = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const bundle = (await Promise.all(js.map(async (s) => (await fetch(origin + s)).text()))).join('');
  ok(bundle.includes(p.key), 'served bundle uses this project’s config');
  for (const [name, other] of Object.entries(PROJECTS)) if (name !== target && !(target === 'business' && name === 'website')) ok(!bundle.includes(other.key), `served bundle does not contain the ${name} project`);
  if (target !== 'website') {
    // App updates (R2-1): pages and the service worker are always revalidated; hashed files cache for a year.
    const deep = await fetch(`${origin}/lessons?check=${Date.now()}`);
    ok(/no-cache/.test(deep.headers.get('cache-control') ?? ''), `app pages are always revalidated (${deep.headers.get('cache-control')})`);
    const sw = await fetch(`${origin}/sw.js`);
    ok(sw.ok && /no-cache/.test(sw.headers.get('cache-control') ?? ''), 'service worker is always revalidated');
    if (js[0]) { const a = await fetch(origin + js[0]); ok(/immutable/.test(a.headers.get('cache-control') ?? ''), `hashed files are cached long-term (${a.headers.get('cache-control')})`); }
  }
  const robots = await (await fetch(`${origin}/robots.txt`)).text();
  ok(/Disallow: \//.test(robots), 'robots.txt disallows everything');
  const reserved = await fetch(`https://${p.id}.firebaseapp.com/__/auth/handler`);
  ok(reserved.status === 200, 'Firebase sign-in handler is reachable');
}
if (target === 'website') {
  const cur = await fs('site/current');
  ok(cur.status === 200 || cur.status === 404, `public may read only the site pointer (${cur.status})`);
  if (cur.status === 200) { const d = await cur.json(); ok(d.fields?.mode?.stringValue !== 'published', `site is not published (mode ${d.fields?.mode?.stringValue})`); }
  ok((await fs('publishers')).status === 403, 'publisher list is closed');
} else {
  for (const col of ['accounts', 'charges', 'invitations', 'users', 'settings', ...(target === 'demo' ? ['visitors'] : [])]) ok((await fs(col)).status === 403, `public cannot list ${col}`);
}
const blocked = await fetch(`https://identitytoolkit.googleapis.com/v1/projects?key=${p.key}`, { headers: { Referer: 'https://example.com/' } });
ok(blocked.status === 403, 'API key refuses other websites');
if (fails.length) { console.error(`\n${fails.length} live check(s) failed.`); process.exit(1); }
console.log('\nAll live checks passed.');
