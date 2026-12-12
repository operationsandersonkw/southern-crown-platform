#!/usr/bin/env node
// Local deploy (fallback B). An environment MUST be named; there is no default.
//   node deploy/deploy.mjs demo|business|website rules
import { spawnSync } from 'node:child_process';
const TARGETS = {
  demo: { project: 'sce-demo-2026', config: 'firebase.json' },
  business: { project: 'sce-platform', config: 'firebase.json' },
  website: { project: 'southern-crown-equestrian', config: 'firebase.website.json' },
};
const [env, what] = process.argv.slice(2);
const t = TARGETS[env];
if (!t || what !== 'rules') {
  console.error('Refused: name the environment and what to deploy, e.g.  node deploy/deploy.mjs demo rules');
  process.exit(1);
}
const test = spawnSync('npm', ['run', 'test:rules'], { stdio: 'inherit' });
if (test.status !== 0) { console.error('Refused: rules tests failed.'); process.exit(1); }
const r = spawnSync('npx', ['firebase', 'deploy', '--non-interactive', '--config', t.config, '--project', t.project, '--only', 'firestore:rules,firestore:indexes'], { stdio: 'inherit' });
process.exit(r.status ?? 1);
