/**
 * Provider-neutral file layer (D60, docs/02 §13). Screens and records only ever hold a FileRef and talk
 * to a FileStore, never to Google Drive directly, so another secure access method can replace or sit
 * beside Drive later without changing horse, care or portal records.
 */
export type FileProvider = 'gdrive' | 'device-test';

export interface FileRef {
  provider: FileProvider;
  /** The provider's own id (a Drive file id). Never a public link. */
  providerId: string;
  name: string;
  mime: string;
  bytes: number;
  width?: number;
  height?: number;
  /** The provider id of a small preview stored next to the file, when there is one. */
  thumbId?: string;
  createdAt?: string;
}

export interface UploadInput { name: string; mime: string; blob: Blob; width?: number; height?: number; thumb?: Blob }
export interface UploadProgress { sent: number; total: number; retries: number }

export interface FileStore {
  readonly provider: FileProvider;
  upload(input: UploadInput, onProgress?: (p: UploadProgress) => void): Promise<FileRef>;
  list(): Promise<FileRef[]>;
  /** The file's bytes, fetched with the signed-in person's own permission. */
  open(ref: FileRef): Promise<Blob>;
  /** A small preview, or null when the provider has none. */
  thumbnail(ref: FileRef): Promise<Blob | null>;
  remove(ref: FileRef): Promise<void>;
}
