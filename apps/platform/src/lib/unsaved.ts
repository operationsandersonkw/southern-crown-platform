/**
 * Warns before leaving a screen with unsaved changes (UR-3.2): closing or reloading the tab, and
 * tapping any in-app link (tab bar, back arrow, menu). Reused by Settings in assignment B.
 * Note: the phone's own back gesture is covered when the router moves to data routes (assignment B).
 */
import { useEffect } from 'react';

export const UNSAVED_MESSAGE = 'You have changes that are not saved yet. Leave without saving?';

/** How many screens currently hold unsaved changes. The app never auto-refreshes while this is above 0. */
let dirtyScreens = 0;
export const hasUnsavedChanges = () => dirtyScreens > 0;

export function useUnsavedWarning(dirty: boolean, message = UNSAVED_MESSAGE): void {
  useEffect(() => {
    if (!dirty) return;
    dirtyScreens++;
    const release = () => { dirtyScreens = Math.max(0, dirtyScreens - 1); };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!a || a.getAttribute('target') === '_blank') return;
      if (!window.confirm(message)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);   // runs before React Router's link handler
    return () => { release(); window.removeEventListener('beforeunload', onBeforeUnload); document.removeEventListener('click', onClick, true); };
  }, [dirty, message]);
}
