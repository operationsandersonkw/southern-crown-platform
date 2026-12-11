import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export async function env(projectId, rulesFile) {
  return initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(here(`../${rulesFile}`), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
}
