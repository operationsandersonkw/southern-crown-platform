import { useEffect, useState } from 'react';
import { onUpdateReady, refreshNow, safeToRefresh } from '../lib/appUpdate';

/** Small notice when a new version is waiting and could not switch automatically (something was open). */
export function UpdateNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => onUpdateReady(setReady), []);
  if (!ready) return null;
  const go = () => {
    if (!safeToRefresh() && !window.confirm('Refresh now? Anything you have not saved on this screen will be lost.')) return;
    void refreshNow();
  };
  return (
    <div className="update-notice" role="status">
      <span>A new version of the app is ready.</span>
      <button className="btn btn-sm" onClick={go}>Refresh</button>
    </div>
  );
}
