/**
 * App updates (R2-1). A new version is installed in the background and switched to only when it is safe:
 *  - right after the app opens (before anything has been typed), so a returning visitor never keeps
 *    yesterday's build;
 *  - when the app comes back to the foreground and nothing is open or unsaved;
 *  - or when the person taps "Refresh" on the update notice.
 * It never switches while a form, sheet or preview is open, or while a screen has unsaved changes,
 * so a payment, invoice or setting is never interrupted. Works the same in the browser and the installed app.
 */
import { registerSW } from 'virtual:pwa-register';
import { hasUnsavedChanges } from './unsaved';

type Listener = (ready: boolean) => void;
const listeners = new Set<Listener>();
let ready = false;
let apply: ((reload?: boolean) => Promise<void>) | null = null;
const openedAt = Date.now();
const CHECK_EVERY_MS = 15 * 60 * 1000;
const FRESH_OPEN_MS = 20 * 1000;

export const BUILD = typeof __SCE_BUILD__ === 'string' ? __SCE_BUILD__ : 'dev';

/** True when switching versions cannot lose anything: nothing open, nothing typed, no edit screen. */
export function safeToRefresh(): boolean {
  if (hasUnsavedChanges()) return false;
  if (document.querySelector('[role="dialog"], .sheet-backdrop')) return false;
  if (/\/(new|edit|batch)(\/|$)/.test(location.pathname)) return false;
  const a = document.activeElement as HTMLElement | null;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return false;
  return true;
}

export function onUpdateReady(fn: Listener): () => void {
  listeners.add(fn); fn(ready);
  return () => { listeners.delete(fn); };
}

export async function refreshNow(): Promise<void> {
  if (apply) await apply(true); else location.reload();
}

function tryAutoApply(reason: 'opened' | 'foreground'): void {
  if (!ready || !apply) return;
  if (reason === 'opened' && Date.now() - openedAt > FRESH_OPEN_MS) return;
  if (!safeToRefresh()) return;
  void apply(true);
}

export function startAppUpdates(): void {
  document.documentElement.dataset.build = BUILD;
  if (!('serviceWorker' in navigator)) return;
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      ready = true;
      listeners.forEach((l) => l(true));
      tryAutoApply('opened');
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine) void reg.update().catch(() => {}); };
      setInterval(check, CHECK_EVERY_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        check();
        tryAutoApply('foreground');
      });
    },
  });
}
