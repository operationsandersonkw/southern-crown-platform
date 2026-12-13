/**
 * Google Drive FileStore (proof of concept, D60). Uses the narrow `drive.file` permission: the app can see
 * only files it created. Files are created Restricted (no link sharing) in the connected account, which
 * owns them. Uploads are resumable and pick up where they stopped after a dropped mobile connection.
 */
import type { FileRef, FileStore, UploadInput, UploadProgress } from './types';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,name,mimeType,size,createdTime,appProperties,imageMediaMetadata(width,height),ownedByMe';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export type TokenSource = () => Promise<string>;
export interface DriveOptions { folderName: string; fetch?: typeof fetch; maxRetries?: number; sleep?: (ms: number) => Promise<void>; waitOnline?: () => Promise<void> }

interface DriveFile { id: string; name: string; mimeType: string; size?: string; createdTime?: string; appProperties?: Record<string, string>; imageMediaMetadata?: { width?: number; height?: number }; ownedByMe?: boolean }

export class DriveError extends Error { constructor(message: string, readonly status: number) { super(message); } }

/** Escapes a value for a Drive search query. */
export const q = (v: string) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

export class DriveStore implements FileStore {
  readonly provider = 'gdrive' as const;
  private folderId: Promise<string> | null = null;
  private readonly f: typeof fetch;
  private readonly maxRetries: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly waitOnline: () => Promise<void>;
  /** Set by the last list() call: whether every file is owned by the connected account. */
  lastOwnedByMe: boolean | null = null;

  constructor(private readonly token: TokenSource, private readonly opts: DriveOptions) {
    this.f = opts.fetch ?? ((...a) => fetch(...a));
    this.maxRetries = opts.maxRetries ?? 6;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.waitOnline = opts.waitOnline ?? (() => (typeof navigator === 'undefined' || navigator.onLine ? Promise.resolve() : new Promise((r) => addEventListener('online', () => r(), { once: true }))));
  }

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${await this.token()}`);
    const res = await this.f(url, { ...init, headers });
    if (!res.ok && res.status !== 308) {
      let msg = `Drive refused the request (${res.status}).`;
      try { const j = await res.clone().json(); if (j?.error?.message) msg = `Drive: ${j.error.message} (${res.status})`; } catch { /* not JSON */ }
      throw new DriveError(msg, res.status);
    }
    return res;
  }

  private async json<T>(url: string, init?: RequestInit): Promise<T> { return (await this.call(url, init)).json() as Promise<T>; }

  /** Finds or creates the app's folder. With drive.file, the search only ever sees app-created files. */
  folder(): Promise<string> {
    this.folderId ??= (async () => {
      const found = await this.json<{ files: DriveFile[] }>(`${API}/files?` + new URLSearchParams({ q: `name = ${q(this.opts.folderName)} and mimeType = ${q(FOLDER_MIME)} and trashed = false`, fields: 'files(id)', spaces: 'drive' }));
      if (found.files[0]) return found.files[0].id;
      const made = await this.json<DriveFile>(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: this.opts.folderName, mimeType: FOLDER_MIME, appProperties: { sce: '1' } }) });
      return made.id;
    })().catch((e) => { this.folderId = null; throw e; });
    return this.folderId;
  }

  /** Resumable upload: starts a session, sends the bytes, and on a dropped connection asks Drive how much arrived and continues. */
  async putFile(meta: Record<string, unknown>, blob: Blob, onProgress?: (p: UploadProgress) => void): Promise<DriveFile> {
    const start = await this.call(`${UPLOAD}?uploadType=resumable&fields=${encodeURIComponent(FIELDS)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'application/octet-stream', 'X-Upload-Content-Length': String(blob.size) },
      body: JSON.stringify(meta),
    });
    const session = start.headers.get('Location');
    if (!session) throw new DriveError('Drive did not start the upload.', 0);
    let offset = 0, retries = 0;
    const total = blob.size;
    for (;;) {
      try {
        onProgress?.({ sent: offset, total, retries });
        const res = await this.call(session, {
          method: 'PUT',
          headers: total === 0 ? {} : { 'Content-Range': `bytes ${offset}-${total - 1}/${total}` },
          body: blob.slice(offset),
        });
        if (res.status !== 308) { onProgress?.({ sent: total, total, retries }); return res.json() as Promise<DriveFile>; }
        offset = nextOffset(res);
      } catch (e) {
        if (e instanceof DriveError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
        if (++retries > this.maxRetries) throw e instanceof Error ? e : new Error('Upload failed.');
        await this.waitOnline();
        await this.sleep(Math.min(16000, 500 * 2 ** (retries - 1)));
        // Ask Drive how much it already has, then continue from there.
        const status = await this.call(session, { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } }).catch((err) => { if (err instanceof DriveError && err.status === 404) throw err; return null; });
        if (status && status.status !== 308) return status.json() as Promise<DriveFile>;
        if (status) offset = nextOffset(status);
      }
    }
  }

  async upload(input: UploadInput, onProgress?: (p: UploadProgress) => void): Promise<FileRef> {
    const parent = await this.folder();
    const file = await this.putFile({ name: input.name, parents: [parent], mimeType: input.mime, appProperties: { sce: '1', role: 'file' } }, input.blob, onProgress);
    let thumbId: string | undefined;
    if (input.thumb) {
      const t = await this.putFile({ name: `${input.name} (preview)`, parents: [parent], mimeType: input.thumb.type, appProperties: { sce: '1', role: 'thumb', of: file.id } }, input.thumb);
      thumbId = t.id;
      // Record the preview on the file itself so a list never needs a second lookup.
      await this.call(`${API}/files/${file.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appProperties: { thumb: thumbId } }) });
    }
    return { ...toRef(file), width: input.width ?? toRef(file).width, height: input.height ?? toRef(file).height, thumbId };
  }

  async list(): Promise<FileRef[]> {
    const parent = await this.folder();
    const out: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const page = await this.json<{ files: DriveFile[]; nextPageToken?: string }>(`${API}/files?` + new URLSearchParams({ q: `${q(parent)} in parents and trashed = false`, fields: `nextPageToken,files(${FIELDS})`, orderBy: 'createdTime desc', pageSize: '100', ...(pageToken ? { pageToken } : {}) }));
      out.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    this.lastOwnedByMe = out.length ? out.every((f) => f.ownedByMe !== false) : null;
    return out.filter((f) => f.appProperties?.role !== 'thumb').map(toRef);
  }

  async open(ref: FileRef): Promise<Blob> { return (await this.call(`${API}/files/${ref.providerId}?alt=media`)).blob(); }

  async thumbnail(ref: FileRef): Promise<Blob | null> { return ref.thumbId ? (await this.call(`${API}/files/${ref.thumbId}?alt=media`)).blob() : null; }

  /** Drive's own generated preview link, fetched with the person's permission (measured by the proof of concept). */
  async driveThumbnail(ref: FileRef): Promise<Blob | null> {
    const meta = await this.json<{ thumbnailLink?: string }>(`${API}/files/${ref.providerId}?fields=thumbnailLink`);
    if (!meta.thumbnailLink) return null;
    return (await this.call(meta.thumbnailLink)).blob();
  }

  async remove(ref: FileRef): Promise<void> {
    await this.call(`${API}/files/${ref.providerId}`, { method: 'DELETE' });
    if (ref.thumbId) await this.call(`${API}/files/${ref.thumbId}`, { method: 'DELETE' }).catch(() => undefined);
  }
}

function nextOffset(res: Response): number {
  const range = res.headers.get('Range');   // "bytes=0-524287"
  const m = range && /bytes=0-(\d+)/.exec(range);
  return m ? Number(m[1]) + 1 : 0;
}

function toRef(f: DriveFile): FileRef {
  return { provider: 'gdrive', providerId: f.id, name: f.name, mime: f.mimeType, bytes: Number(f.size ?? 0), width: f.imageMediaMetadata?.width, height: f.imageMediaMetadata?.height, thumbId: f.appProperties?.thumb, createdAt: f.createdTime };
}
