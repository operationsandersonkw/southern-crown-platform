/**
 * Google sign-in for Drive only (proof of concept). Separate from the app's own sign-in: connecting
 * Drive never changes who is signed in to Southern Crown. The access token stays in memory; the
 * browser keeps nothing but a note of when the last connection was made, so we can measure how long
 * Google lets the connection renew without a prompt.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

interface TokenResponse { access_token?: string; expires_in?: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
interface Gis { accounts: { oauth2: { initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string; message?: string }) => void }): TokenClient; revoke(token: string, done?: () => void): void } } }
declare global { interface Window { google?: Gis } }

let loading: Promise<Gis> | null = null;
export function loadGis(): Promise<Gis> {
  loading ??= new Promise<Gis>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve(window.google);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new Error('Google sign-in did not load.')));
    s.onerror = () => { loading = null; reject(new Error('Google sign-in could not load. Check the connection.')); };
    document.head.appendChild(s);
  });
  return loading;
}

export interface Token { value: string; expiresAt: number }

export class GoogleDriveAuth {
  private token: Token | null = null;
  private client: TokenClient | null = null;
  private pending: { resolve: (t: Token) => void; reject: (e: Error) => void } | null = null;

  constructor(private readonly clientId: string) {}

  private async ensureClient(): Promise<TokenClient> {
    if (this.client) return this.client;
    const g = await loadGis();
    this.client = g.accounts.oauth2.initTokenClient({
      client_id: this.clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        const p = this.pending; this.pending = null;
        if (!p) return;
        if (!r.access_token) return p.reject(new Error(r.error_description || r.error || 'Google did not connect.'));
        this.token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
        p.resolve(this.token);
      },
      error_callback: (e) => { const p = this.pending; this.pending = null; p?.reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : e.type === 'popup_failed_to_open' ? 'The Google window was blocked.' : e.message || e.type)); },
    });
    return this.client;
  }

  /**
   * `interactive`: may show Google's window (must follow a tap). Otherwise asks silently (prompt "none")
   * and fails if Google wants the person to confirm.
   */
  async request(interactive: boolean, timeoutMs = 60000): Promise<Token> {
    const client = await this.ensureClient();
    if (this.pending) this.pending.reject(new Error('Replaced by a newer request.'));
    return new Promise<Token>((resolve, reject) => {
      const t = setTimeout(() => { if (this.pending?.resolve === done) { this.pending = null; reject(new Error('Google did not answer in time.')); } }, timeoutMs);
      const done = (tok: Token) => { clearTimeout(t); resolve(tok); };
      this.pending = { resolve: done, reject: (e) => { clearTimeout(t); reject(e); } };
      client.requestAccessToken(interactive ? {} : { prompt: 'none' });
    });
  }

  current(): Token | null { return this.token && this.token.expiresAt - Date.now() > 60000 ? this.token : null; }

  /** For DriveStore: a valid token, renewed silently when it is about to expire. */
  tokenSource = async (): Promise<string> => (this.current() ?? (await this.request(false))).value;

  async disconnect(): Promise<void> {
    const t = this.token; this.token = null;
    if (t) { const g = await loadGis(); await new Promise<void>((r) => g.accounts.oauth2.revoke(t.value, () => r())); }
  }
}
