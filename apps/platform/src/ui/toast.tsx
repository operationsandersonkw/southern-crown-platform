/** Short confirmations ("Boarding policy saved") shown above the tab bar for a few seconds. */
import { useEffect, useState } from 'react';

type T = { id: number; text: string };
let listeners: ((t: T) => void)[] = [];
let n = 0;

export function toast(text: string): void {
  const t = { id: ++n, text };
  listeners.forEach((l) => l(t));
}

export function Toaster() {
  const [t, setT] = useState<T | null>(null);
  useEffect(() => {
    const l = (x: T) => setT(x);
    listeners.push(l);
    return () => { listeners = listeners.filter((y) => y !== l); };
  }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT((c) => (c?.id === t.id ? null : c)), 3200);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return <div className="toast toast-ok" role="status" aria-live="polite" onClick={() => setT(null)}><span>✓ {t.text}</span><span className="toast-x">OK</span></div>;
}
