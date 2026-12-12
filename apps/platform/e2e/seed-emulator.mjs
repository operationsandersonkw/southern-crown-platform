// Emulator only: creates a test owner sign-in and a pending owner invitation.
// The "Bearer owner" header is the emulator's admin bypass; it does not exist in production.
const P = 'demo-sce-dev';
const H = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };
export async function seedEmulator({ email = 'owner@example.com', password = 'test-password-123', displayName = 'Esther' } = {}) {
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  const u = await fetch(`http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, { method: 'POST', headers: H, body: JSON.stringify({ email, password, displayName, emailVerified: true }) });
  if (!u.ok) throw new Error(`auth seed failed ${u.status} ${await u.text()}`);
  const inv = await fetch(`http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents/invitations/${encodeURIComponent(email)}`, {
    method: 'PATCH', headers: H,
    body: JSON.stringify({ fields: { role: { stringValue: 'owner' }, permissions: { arrayValue: { values: [] } }, status: { stringValue: 'pending' }, invitedBy: { stringValue: 'setup' } } }),
  });
  if (!inv.ok) throw new Error(`invitation seed failed ${inv.status} ${await inv.text()}`);
  return { email, password };
}
if (process.argv[1]?.endsWith('seed-emulator.mjs')) seedEmulator().then((c) => console.log('Seeded', c.email));
