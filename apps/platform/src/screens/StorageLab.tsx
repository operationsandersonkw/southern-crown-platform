/**
 * Storage proof of concept (D60). Demo and emulator builds only; never in the business app.
 * Tests private Google Drive storage the way Esther would use it: camera photos, existing photos and PDFs,
 * previews, how long the Drive connection lasts, slow mobile connections and the installed app.
 * Fictional test files only, in a test Google account. Results are copied or shared as plain text.
 */
import { useEffect, useRef, useState } from 'react';
import { Bytes, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getDataRoot } from '../lib/data';
import { Card, Field, Page } from '../ui/kit';
import { GoogleDriveAuth } from '../lib/files/google';
import { DriveStore } from '../lib/files/drive';
import { DeviceTestStore } from '../lib/files/deviceStore';
import { prepareImage } from '../lib/files/image';
import type { FileRef, FileStore } from '../lib/files/types';

const FOLDER = 'Southern Crown Records (test)';
const LOG_KEY = 'sce-lab-log', ID_KEY = 'sce-lab-client-id', LAST_KEY = 'sce-lab-last-connect', CHECK_KEY = 'sce-lab-checks';
const MAX_PDF = 25 * 1024 * 1024;

interface LogEntry { t: string; ev: string; ms?: number; detail?: string }
const readLog = (): LogEntry[] => { try { return JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch { return []; } };
function log(ev: string, ms?: number, detail?: string) {
  const all = [{ t: new Date().toISOString(), ev, ms: ms === undefined ? undefined : Math.round(ms), detail }, ...readLog()].slice(0, 300);
  localStorage.setItem(LOG_KEY, JSON.stringify(all));
  window.dispatchEvent(new Event('sce-lab-log'));
}
const kb = (n: number) => `${Math.round(n / 1024)} KB`;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Kept across screens so the connection is not lost when you leave and come back. */
const session: { auth: GoogleDriveAuth | null; store: FileStore | null; device: DeviceTestStore | null } = { auth: null, store: null, device: null };

function deviceInfo() {
  const ua = navigator.userAgent;
  const kind = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : 'Computer';
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const c = (navigator as { connection?: { effectiveType?: string; downlink?: number; saveData?: boolean } }).connection;
  const browser = /EdgA?\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Other';
  return { kind, browser, installed, connection: c ? `${c.effectiveType ?? '?'}${c.downlink ? `, about ${c.downlink} Mbps` : ''}${c.saveData ? ', data saver on' : ''}` : 'not reported by this browser', online: navigator.onLine };
}

const CHECKS = [
  'Take a photo opened the camera',
  'Choose photos opened my photo library',
  'Add a PDF let me pick a file',
  'Photos looked right (not sideways, sharp enough)',
  'A PDF opened and was readable',
  'In the installed app, the Google window came back to the app',
  'Next day: files and previews still showed without signing in again',
  'It felt like part of the app, not like using Google Drive',
] as const;

export function StorageLab() {
  const [clientId, setClientId] = useState(() => localStorage.getItem(ID_KEY) || '');
  const [store, setStore] = useState<FileStore | null>(session.store);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<FileRef[]>([]);
  const [jobs, setJobs] = useState<Record<string, string>>({});
  const [entries, setEntries] = useState<LogEntry[]>(readLog);
  const [checks, setChecks] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(CHECK_KEY) || '{}'); } catch { return {}; } });
  const [viewing, setViewing] = useState<FileRef | null>(null);
  const [web, setWeb] = useState<string[]>([]);
  const info = deviceInfo();
  const tried = useRef(false);

  useEffect(() => { const f = () => setEntries(readLog()); addEventListener('sce-lab-log', f); return () => removeEventListener('sce-lab-log', f); }, []);
  useEffect(() => { localStorage.setItem(CHECK_KEY, JSON.stringify(checks)); }, [checks]);

  const auth = () => {
    if (!clientId.trim()) throw new Error('Paste the Google client ID first (step 5 of the setup checklist).');
    if (!session.auth) session.auth = new GoogleDriveAuth(clientId.trim());
    return session.auth;
  };
  const useStore = (s: FileStore) => { session.store = s; setStore(s); void refresh(s); };

  // Persistence test: if Drive was connected before, try to reconnect without any prompt.
  useEffect(() => {
    if (tried.current || session.store || !clientId || !localStorage.getItem(LAST_KEY)) return;
    tried.current = true;
    const hours = (Date.now() - Number(localStorage.getItem(LAST_KEY))) / 3.6e6;
    const t0 = performance.now();
    auth().request(false, 20000).then(() => {
      log(`Reconnected silently on opening, ${hours.toFixed(1)} h after the last connection`, performance.now() - t0, info.installed ? 'installed app' : 'browser');
      localStorage.setItem(LAST_KEY, String(Date.now()));
      useStore(new DriveStore(session.auth!.tokenSource, { folderName: FOLDER }));
    }).catch((e) => log(`Silent reconnect on opening failed, ${hours.toFixed(1)} h after the last connection`, performance.now() - t0, errText(e)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function connect() {
    setBusy(true); setStatus('Waiting for Google…');
    const t0 = performance.now();
    try {
      localStorage.setItem(ID_KEY, clientId.trim());
      await auth().request(true);
      log('Connected to Google Drive (tap)', performance.now() - t0, info.installed ? 'installed app' : 'browser');
      localStorage.setItem(LAST_KEY, String(Date.now()));
      useStore(new DriveStore(session.auth!.tokenSource, { folderName: FOLDER }));
      setStatus('Connected.');
    } catch (e) { log('Connect failed', performance.now() - t0, errText(e)); setStatus(errText(e)); }
    finally { setBusy(false); }
  }

  async function checkSilent() {
    const t0 = performance.now();
    try { await auth().request(false, 20000); log('Silent renewal worked', performance.now() - t0); setStatus('The connection renewed without asking.'); localStorage.setItem(LAST_KEY, String(Date.now())); }
    catch (e) { log('Silent renewal failed', performance.now() - t0, errText(e)); setStatus(`Google wants a tap to continue: ${errText(e)}`); }
  }

  async function disconnect() {
    await session.auth?.disconnect().catch(() => undefined);
    session.auth = null; session.store = null; setStore(null); setFiles([]);
    localStorage.removeItem(LAST_KEY);
    log('Disconnected');
  }

  async function refresh(s = store) {
    if (!s) return;
    const t0 = performance.now();
    try {
      const list = await s.list();
      setFiles(list);
      const own = s instanceof DriveStore ? s.lastOwnedByMe : null;
      log(`Listed ${list.length} files`, performance.now() - t0, own === null ? undefined : own ? 'all owned by the connected account' : 'SOME FILES NOT OWNED by the connected account');
    } catch (e) { log('Listing failed', performance.now() - t0, errText(e)); setStatus(errText(e)); }
  }

  async function addFiles(list: FileList | null, kind: 'camera' | 'library' | 'pdf') {
    if (!list || !store) return;
    for (const f of Array.from(list)) {
      const key = `${f.name}-${f.size}-${Date.now()}`;
      const set = (v: string) => setJobs((j) => ({ ...j, [key]: `${f.name}: ${v}` }));
      try {
        let input;
        let prepMs = 0;
        if (kind === 'pdf') {
          if (f.type !== 'application/pdf') throw new Error('That is not a PDF.');
          if (f.size > MAX_PDF) throw new Error('PDFs up to 25 MB for this test.');
          input = { name: f.name, mime: 'application/pdf', blob: f as Blob };
        } else {
          set('Preparing…');
          const t0 = performance.now();
          const full = await prepareImage(f, 2048, 0.82);
          const thumb = await prepareImage(f, 400, 0.7);
          prepMs = performance.now() - t0;
          const ext = full.mime === 'image/webp' ? 'webp' : 'jpg';
          input = { name: `${f.name.replace(/\.[^.]+$/, '') || 'photo'}.${ext}`, mime: full.mime, blob: full.blob, width: full.width, height: full.height, thumb: thumb.blob };
          log(`Prepared ${kind === 'camera' ? 'camera photo' : 'library photo'}`, prepMs, `${kb(f.size)} ${f.type || '?'} → ${kb(full.blob.size)} ${full.mime} ${full.width}×${full.height}; preview ${kb(thumb.blob.size)}`);
        }
        const t1 = performance.now();
        let retries = 0;
        const ref = await store.upload(input, (p) => { retries = p.retries; set(p.retries ? `Connection dropped, continuing (try ${p.retries})… ${Math.round((100 * p.sent) / Math.max(1, p.total))}%` : `Uploading ${Math.round((100 * p.sent) / Math.max(1, p.total))}%`); });
        const ms = performance.now() - t1;
        const bytes = input.blob.size + (input.thumb?.size ?? 0);
        log(`Uploaded ${kind}`, ms, `${kb(bytes)} at about ${Math.round((bytes * 8) / 1000 / Math.max(ms / 1000, 0.001))} kbps${retries ? `, recovered after ${retries} dropped connection(s)` : ''}; ${info.connection}`);
        set('Saved ✓');
        setFiles((cur) => [ref, ...cur]);
      } catch (e) { set(`Not saved: ${errText(e)}`); log(`Upload failed (${kind})`, undefined, errText(e)); }
    }
  }

  async function remove(ref: FileRef) {
    if (!store || !window.confirm(`Delete ${ref.name}? This removes the test file from Drive.`)) return;
    try { await store.remove(ref); await caches?.delete?.('sce-lab-thumbs').catch(() => undefined); setFiles((f) => f.filter((x) => x.providerId !== ref.providerId)); setViewing(null); log('Deleted a file'); }
    catch (e) { log('Delete failed', undefined, errText(e)); window.alert(errText(e)); }
  }

  async function websiteTest() {
    const out: string[] = [];
    const time = async (fn: () => Promise<unknown>) => { const t0 = performance.now(); await fn(); return performance.now() - t0; };
    const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
    setWeb(['Running…']);
    try {
      const sample = await (await fetch('/lab/website-sample.jpg', { cache: 'no-store' })).arrayBuffer();
      out.push(`Sample photo: ${kb(sample.byteLength)} JPEG, 1600×1067`);
      const cold: number[] = [], cdn: number[] = [];
      for (let i = 0; i < 3; i++) cold.push(await time(async () => (await fetch(`/lab/website-sample.jpg?r=${Math.random()}`, { cache: 'no-store' })).arrayBuffer()));
      for (let i = 0; i < 3; i++) cdn.push(await time(async () => (await fetch('/lab/website-sample.jpg', { cache: 'no-store' })).arrayBuffer()));
      out.push(`Hosting, first visitor in the area (median of 3): ${Math.round(median(cold))} ms`);
      out.push(`Hosting, served from Google's edge cache (median of 3): ${Math.round(median(cdn))} ms`);
      if (!getDataRoot().startsWith('visitors/')) out.push('Firestore comparison: open the demo with "Explore the demo" to run it (it uses your private demo space).');
      else {
        const ref = doc(db, `${getDataRoot()}lab/websiteImage`);
        await setDoc(ref, { img: Bytes.fromUint8Array(new Uint8Array(sample)), at: serverTimestamp() });
        const fs: number[] = [];
        let shown = '';
        for (let i = 0; i < 3; i++) fs.push(await time(async () => { const d = await getDocFromServer(ref); shown = URL.createObjectURL(new Blob([(d.get('img') as Bytes).toUint8Array() as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })); }));
        out.push(`Firestore (median of 3): ${Math.round(median(fs))} ms`);
        if (shown) out.push(`IMG:${shown}`);
      }
      out.forEach((l) => !l.startsWith('IMG:') && log(`Website photo test: ${l}`));
    } catch (e) { out.push(`Test failed: ${errText(e)}`); log('Website photo test failed', undefined, errText(e)); }
    setWeb(out);
  }

  function report(): string {
    const lines = [
      'Southern Crown storage test results',
      `Device: ${info.kind} · ${info.browser} · ${info.installed ? 'installed app' : 'browser tab'} · connection ${info.connection}`,
      `Storage: ${store ? (store.provider === 'gdrive' ? 'Google Drive (test account)' : 'device test only') : 'not connected'} · files ${files.length}`,
      '', 'What I saw:', ...CHECKS.map((c) => `${checks[c] === true ? '[yes]' : checks[c] === false ? '[no]' : '[ ]'} ${c}`),
      '', 'Measurements (newest first):', ...entries.map((e) => `${e.t.slice(0, 16).replace('T', ' ')}  ${e.ev}${e.ms !== undefined ? `  ${e.ms} ms` : ''}${e.detail ? `  (${e.detail})` : ''}`),
    ];
    return lines.join('\n');
  }
  async function shareReport() {
    const text = report();
    try { if (navigator.share) { await navigator.share({ title: 'Storage test results', text }); return; } } catch { /* fall back to copy */ }
    try { await navigator.clipboard.writeText(text); window.alert('Results copied. Paste them into a message to Claude.'); } catch { window.prompt('Copy these results:', text); }
  }

  return (
    <Page title="Storage test" back="/more">
      <Card title="About this test">
        <p className="small" style={{ marginTop: 0 }}>This checks whether private Google Drive storage works well on your phone before anything is built for real. Use the <strong>test Google account</strong> and fictional photos and PDFs only. Nothing here is public, and nothing is shared with anyone.</p>
        <p className="small muted" style={{ marginBottom: 0 }}>{info.kind} · {info.browser} · {info.installed ? 'installed app' : 'browser tab'} · connection {info.connection}{info.online ? '' : ' · offline'}</p>
      </Card>

      <Card title="1. Connect storage">
        {store ? (
          <>
            <p className="small" style={{ marginTop: 0 }}>{store.provider === 'gdrive' ? 'Connected to Google Drive (test account). Files go into one private folder the app creates.' : 'Using device test storage. Nothing leaves this device, and it is cleared when you leave the app.'}</p>
            <div className="lab-actions">
              {store.provider === 'gdrive' && <button className="btn btn-quiet btn-sm" onClick={() => void checkSilent()}>Check the connection</button>}
              <button className="btn btn-quiet btn-sm" onClick={() => void disconnect()}>Disconnect</button>
            </div>
          </>
        ) : (
          <>
            <Field label="Google client ID" hint="From the setup checklist (Assignment 5). It is not a password." value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="…apps.googleusercontent.com" autoComplete="off" spellCheck={false} />
            <button className="btn btn-primary btn-block" disabled={busy || !clientId.trim()} onClick={() => void connect()}>Connect Google Drive</button>
            <button className="btn btn-quiet btn-block" style={{ marginTop: 8 }} onClick={() => { session.device ??= new DeviceTestStore(); useStore(session.device); log('Using device test storage'); }}>Try the screens without Google</button>
          </>
        )}
        {status && <p className="small" role="status">{status}</p>}
      </Card>

      {store && (
        <Card title="2. Add files">
          <div className="lab-actions">
            <label className="btn btn-primary">Take a photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files, 'camera'); e.target.value = ''; }} /></label>
            <label className="btn btn-quiet">Choose photos<input type="file" accept="image/*" multiple hidden onChange={(e) => { void addFiles(e.target.files, 'library'); e.target.value = ''; }} /></label>
            <label className="btn btn-quiet">Add a PDF<input type="file" accept="application/pdf" hidden onChange={(e) => { void addFiles(e.target.files, 'pdf'); e.target.value = ''; }} /></label>
          </div>
          <p className="hint">Photos are resized on the phone (longest side 2048 pixels) before they upload. If the connection drops, the upload continues when it comes back.</p>
          {Object.keys(jobs).length > 0 && <ul className="list small" aria-label="Uploads">{Object.entries(jobs).reverse().map(([k, v]) => <li key={k}>{v}</li>)}</ul>}
        </Card>
      )}

      {store && (
        <Card title={`3. Files (${files.length})`} action={<button className="btn btn-quiet btn-sm" onClick={() => void refresh()}>Refresh</button>}>
          {files.length === 0 ? <p className="small muted">No test files yet.</p> : (
            <div className="lab-grid">{files.map((f) => <Thumb key={f.providerId} store={store} file={f} onOpen={() => setViewing(f)} />)}</div>
          )}
        </Card>
      )}

      <Card title="4. Website photo speed">
        <p className="small" style={{ marginTop: 0 }}>Compares two free ways to serve website photos: Firebase Hosting (a web server with an edge cache) and the Firestore database.</p>
        <button className="btn btn-quiet btn-block" onClick={() => void websiteTest()}>Run the website photo test</button>
        {web.length > 0 && <ul className="list small">{web.map((l) => (l.startsWith('IMG:') ? <li key={l}><img src={l.slice(4)} alt="Sample loaded from Firestore" style={{ width: '100%', borderRadius: 8 }} /></li> : <li key={l}>{l}</li>))}</ul>}
      </Card>

      <Card title="5. What did you see?">
        {CHECKS.map((c) => (
          <div key={c} className="lab-check">
            <span className="grow small">{c}</span>
            <button className={`btn btn-sm ${checks[c] === true ? 'btn-primary' : 'btn-quiet'}`} aria-pressed={checks[c] === true} onClick={() => setChecks((s) => ({ ...s, [c]: true }))}>Yes</button>
            <button className={`btn btn-sm ${checks[c] === false ? 'btn-primary' : 'btn-quiet'}`} aria-pressed={checks[c] === false} onClick={() => setChecks((s) => ({ ...s, [c]: false }))}>No</button>
          </div>
        ))}
      </Card>

      <Card title="Results">
        <p className="small" style={{ marginTop: 0 }}>Measurements are kept on this device between visits, so the next-day check can be compared. No passwords, tokens or account names are included.</p>
        <button className="btn btn-primary btn-block" onClick={() => void shareReport()}>Share or copy results</button>
        <ul className="list small lab-log">{entries.slice(0, 40).map((e, i) => <li key={i}><span className="grow">{e.ev}{e.detail ? ` · ${e.detail}` : ''}</span>{e.ms !== undefined && <span className="right">{e.ms} ms</span>}</li>)}</ul>
        {entries.length > 0 && <button className="btn btn-quiet btn-sm" onClick={() => { if (window.confirm('Clear the measurements on this device?')) { localStorage.removeItem(LOG_KEY); setEntries([]); } }}>Clear measurements</button>}
      </Card>

      {viewing && store && <Viewer store={store} file={viewing} onClose={() => setViewing(null)} onDelete={() => void remove(viewing)} />}
    </Page>
  );
}

/** A preview tile. Previews are kept on the device after the first load and timed both ways. */
function Thumb({ store, file, onOpen }: { store: FileStore; file: FileRef; onOpen: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true, made = '';
    (async () => {
      const t0 = performance.now();
      const key = `https://lab.invalid/thumb/${file.provider}/${file.providerId}`;
      const cache = 'caches' in window ? await caches.open('sce-lab-thumbs') : null;
      const hit = await cache?.match(key);
      let blob = hit ? await hit.blob() : null;
      if (!blob) {
        blob = await store.thumbnail(file).catch(() => null);
        if (blob) await cache?.put(key, new Response(blob));
        if (blob) log('Preview loaded from storage', performance.now() - t0, kb(blob.size));
      } else log('Preview loaded from this device', performance.now() - t0);
      if (blob && alive) { made = URL.createObjectURL(blob); setUrl(made); }
    })();
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [store, file]);
  const pdf = file.mime === 'application/pdf';
  return (
    <button className="lab-tile" onClick={onOpen} aria-label={`Open ${file.name}`}>
      {url ? <img src={url} alt="" /> : <span className="lab-tile-ph">{pdf ? 'PDF' : '…'}</span>}
      <span className="lab-tile-name">{file.name}</span>
    </button>
  );
}

function Viewer({ store, file, onClose, onDelete }: { store: FileStore; file: FileRef; onClose: () => void; onDelete: () => void }) {
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [inline, setInline] = useState(false);
  const [driveThumb, setDriveThumb] = useState('');
  useEffect(() => {
    let made = '';
    const t0 = performance.now();
    store.open(file).then((b) => { log(`Opened full ${file.mime === 'application/pdf' ? 'PDF' : 'photo'}`, performance.now() - t0, kb(b.size)); made = URL.createObjectURL(b); setUrl(made); })
      .catch((e) => { setErr(errText(e)); log('Open failed', performance.now() - t0, errText(e)); });
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [store, file]);
  const pdf = file.mime === 'application/pdf';
  async function tryDriveThumb() {
    if (!(store instanceof DriveStore)) return;
    const t0 = performance.now();
    try { const b = await store.driveThumbnail(file); log(`Drive's own preview ${b ? 'loaded' : 'not available yet'}`, performance.now() - t0, b ? kb(b.size) : undefined); if (b) setDriveThumb(URL.createObjectURL(b)); }
    catch (e) { log("Drive's own preview failed", performance.now() - t0, errText(e)); setErr(errText(e)); }
  }
  return (
    <div className="lab-viewer" role="dialog" aria-label={file.name}>
      <div className="lab-viewer-bar">
        <button className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>
        <span className="grow small lab-viewer-name">{file.name} · {kb(file.bytes)}</span>
        <button className="btn btn-danger btn-sm" onClick={onDelete}>Delete</button>
      </div>
      <div className="lab-viewer-body">
        {err && <p className="text-bad small">{err}</p>}
        {!url && !err && <p className="small">Loading…</p>}
        {url && !pdf && <img src={url} alt={file.name} />}
        {url && pdf && (
          <div className="lab-pdf">
            <a className="btn btn-primary" href={url} target="_blank" rel="noreferrer" onClick={() => log('Tried: open PDF in a new view')}>Open the PDF</a>
            <a className="btn btn-quiet" href={url} download={file.name} onClick={() => log('Tried: save PDF to the device')}>Save a copy to this device</a>
            <button className="btn btn-quiet" onClick={() => { setInline(true); log('Tried: show PDF inside the app'); }}>Show it inside the app</button>
            {inline && <iframe title={file.name} src={url} className="lab-pdf-frame" />}
          </div>
        )}
        {store instanceof DriveStore && !pdf && <button className="btn btn-quiet btn-sm" style={{ marginTop: 10 }} onClick={() => void tryDriveThumb()}>Compare with Drive's own preview</button>}
        {driveThumb && <img src={driveThumb} alt="Drive's own preview" style={{ marginTop: 10, maxWidth: 220 }} />}
      </div>
    </div>
  );
}
