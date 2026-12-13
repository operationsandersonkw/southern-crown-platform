/** A FileStore kept in memory on this device. Used only to test the screens without a Google account. */
import type { FileRef, FileStore, UploadInput, UploadProgress } from './types';

export class DeviceTestStore implements FileStore {
  readonly provider = 'device-test' as const;
  private files = new Map<string, { ref: FileRef; blob: Blob; thumb?: Blob }>();
  private n = 0;
  async upload(input: UploadInput, onProgress?: (p: UploadProgress) => void): Promise<FileRef> {
    onProgress?.({ sent: 0, total: input.blob.size, retries: 0 });
    const id = `t${++this.n}`;
    const ref: FileRef = { provider: 'device-test', providerId: id, name: input.name, mime: input.mime, bytes: input.blob.size, width: input.width, height: input.height, thumbId: input.thumb ? `${id}p` : undefined, createdAt: new Date().toISOString() };
    this.files.set(id, { ref, blob: input.blob, thumb: input.thumb });
    onProgress?.({ sent: input.blob.size, total: input.blob.size, retries: 0 });
    return ref;
  }
  async list() { return [...this.files.values()].map((f) => f.ref).reverse(); }
  async open(ref: FileRef) { const f = this.files.get(ref.providerId); if (!f) throw new Error('Not found'); return f.blob; }
  async thumbnail(ref: FileRef) { return this.files.get(ref.providerId)?.thumb ?? null; }
  async remove(ref: FileRef) { this.files.delete(ref.providerId); }
}
