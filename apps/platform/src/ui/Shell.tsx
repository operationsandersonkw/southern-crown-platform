import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { isDemo } from '../lib/env';
import { useModules } from '../lib/modules';
import { useProfile } from '../lib/auth';
import { signOutAndClear } from '../lib/firebase';
import { useBrandTheme } from '../lib/brand';

const I = {
  today: <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />,
  lessons: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  clients: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.6.8 2.7 2.6 3 5.2" /></>,
  money: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /></>,
  more: <><circle cx="5.5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18.5" cy="12" r="1.4" /></>,
};
const Icon = ({ k }: { k: keyof typeof I }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[k]}</svg>;

export function Shell() {
  const { on } = useModules();
  const me = useProfile();
  useBrandTheme();
  const tabs: { to: string; label: string; k: keyof typeof I; show: boolean }[] = [
    { to: '/', label: 'Today', k: 'today', show: true },
    { to: '/lessons', label: 'Lessons', k: 'lessons', show: on('lessons') },
    { to: '/clients', label: 'Clients', k: 'clients', show: true },
    { to: '/money', label: 'Money', k: 'money', show: on('invoices') },
    { to: '/more', label: 'More', k: 'more', show: true },
  ];
  return (
    <div className="app">
      {(isDemo || me.visitor) && <div className="demo-banner" role="status">Demo: all names and amounts are fictional{me.visitor ? ' and private to you' : ''}. <button className="linkish" onClick={() => void (me.visitor && __SCE_ENV__ !== 'business' ? import('../lib/visitor').then((v) => v.leaveVisitorDemo()) : signOutAndClear())}>{me.visitor ? 'Start over' : 'Exit demo'}</button></div>}
      <header className="topbar"><span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN</span></header>
      <Suspense fallback={<p className="muted small" style={{ padding: 24 }} role="status">Loading…</p>}><Outlet /></Suspense>
      <nav className="tabbar" aria-label="Main">
        {tabs.filter((t) => t.show).map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'tab on' : 'tab')}><Icon k={t.k} /><span>{t.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
