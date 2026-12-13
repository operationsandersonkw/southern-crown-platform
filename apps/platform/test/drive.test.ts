import { describe, expect, it } from 'vitest';
import { DriveError, DriveStore, FOLDER_MIME, q } from '../src/lib/files/drive';

type Call = { url: string; method: string; headers: Headers; body?: unknown };
const json = (v: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers: { 'Content-Type': 'application/json', ...headers } });

/** A tiny fake Drive: records calls and answers from a script of handlers. */
function fakeDrive(handlers: ((c: Call) => Response | Promise<Response> | undefined)[]) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const c: Call = { url: String(input), method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body };
    calls.push(c);
    for (const h of handlers) { const r = await h(c); if (r) return r; }
    throw new Error(`unexpected ${c.method} ${c.url}`);
  }) as typeof fetch;
  return { f, calls };
}
const opts = (f: typeof fetch) => ({ folderName: "Esther's (test)", fetch: f, sleep: async () => undefined, waitOnline: async () => undefined });

describe('DriveStore (storage proof of concept)', () => {
  it('escapes search values', () => {
    expect(q("Esther's \\ files")).toBe("'Esther\\'s \\\\ files'");
  });

  it('uses the existing app folder, or creates one, and sends a bearer token', async () => {
    const { f, calls } = fakeDrive([
      (c) => (c.method === 'GET' && c.url.includes('/files?') ? json({ files: [] }) : undefined),
      (c) => (c.method === 'POST' && c.url.includes('/drive/v3/files?fields=id') ? json({ id: 'folder1' }) : undefined),
    ]);
    const store = new DriveStore(async () => 'tok', opts(f));
    expect(await store.folder()).toBe('folder1');
    expect(await store.folder()).toBe('folder1');   // cached
    expect(calls).toHaveLength(2);
    expect(calls[0].headers.get('Authorization')).toBe('Bearer tok');
    expect(decodeURIComponent(calls[0].url.replace(/\+/g, ' '))).toContain(`name = 'Esther\\'s (test)' and mimeType = '${FOLDER_MIME}' and trashed = false`);
    expect(JSON.parse(String(calls[1].body))).toMatchObject({ mimeType: FOLDER_MIME, name: "Esther's (test)" });
  });

  it('resumes an upload after a dropped connection from the byte Drive already has', async () => {
    let puts = 0;
    const { f, calls } = fakeDrive([
      (c) => (c.method === 'POST' && c.url.includes('uploadType=resumable') ? new Response('', { status: 200, headers: { Location: 'https://upload.example/session1' } }) : undefined),
      (c) => {
        if (c.method !== 'PUT' || c.url !== 'https://upload.example/session1') return undefined;
        const range = c.headers.get('Content-Range');
        if (range === 'bytes */10') return new Response('', { status: 308, headers: { Range: 'bytes=0-3' } });
        puts++;
        if (puts === 1) throw new TypeError('Failed to fetch');   // connection dropped
        return json({ id: 'file1', name: 'a.jpg', mimeType: 'image/jpeg', size: '10' });
      },
    ]);
    const store = new DriveStore(async () => 'tok', opts(f));
    const progress: number[] = [];
    const file = await store.putFile({ name: 'a.jpg' }, new Blob(['0123456789'], { type: 'image/jpeg' }), (p) => progress.push(p.retries));
    expect(file.id).toBe('file1');
    const sends = calls.filter((c) => c.method === 'PUT' && c.headers.get('Content-Range') !== 'bytes */10');
    expect(sends.map((c) => c.headers.get('Content-Range'))).toEqual(['bytes 0-9/10', 'bytes 4-9/10']);
    expect(await (sends[1].body as Blob).text()).toBe('456789');
    expect(Math.max(...progress)).toBe(1);
  });

  it('does not retry a refusal (for example, no permission)', async () => {
    const { f } = fakeDrive([
      (c) => (c.method === 'POST' ? new Response('', { status: 200, headers: { Location: 'https://upload.example/s' } }) : undefined),
      (c) => (c.method === 'PUT' ? json({ error: { message: 'Insufficient permissions' } }, 403) : undefined),
    ]);
    const store = new DriveStore(async () => 'tok', opts(f));
    await expect(store.putFile({ name: 'x' }, new Blob(['x']))).rejects.toThrowError(DriveError);
  });

  it('gives up after the retry limit', async () => {
    const { f } = fakeDrive([
      (c) => (c.method === 'POST' ? new Response('', { status: 200, headers: { Location: 'https://upload.example/s' } }) : undefined),
      () => { throw new TypeError('Failed to fetch'); },
    ]);
    const store = new DriveStore(async () => 'tok', { ...opts(f), maxRetries: 2 });
    await expect(store.putFile({ name: 'x' }, new Blob(['x']))).rejects.toThrow('Failed to fetch');
  });

  it('lists files without previews, keeps preview ids, and reports ownership', async () => {
    const { f } = fakeDrive([
      (c) => (c.url.includes('name+%3D') ? json({ files: [{ id: 'fold' }] }) : undefined),
      (c) => (c.url.includes('in+parents') ? json({ files: [
        { id: 'p1', name: 'a.webp', mimeType: 'image/webp', size: '2000', appProperties: { sce: '1', role: 'file', thumb: 't1' }, ownedByMe: true },
        { id: 't1', name: 'a.webp (preview)', mimeType: 'image/webp', size: '200', appProperties: { sce: '1', role: 'thumb', of: 'p1' }, ownedByMe: true },
      ] }) : undefined),
    ]);
    const store = new DriveStore(async () => 'tok', opts(f));
    const list = await store.list();
    expect(list).toEqual([expect.objectContaining({ provider: 'gdrive', providerId: 'p1', thumbId: 't1', bytes: 2000 })]);
    expect(store.lastOwnedByMe).toBe(true);
  });
});
