import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { isDemo } from '../lib/env';
import { useModules } from '../lib/modules';
import { useProfile } from '../lib/auth';
import { signOutAndClear } from '../lib/firebase';
import { useBrandTheme } from '../lib/brand';
import { can } from '../lib/auth';
import { Toaster } from './toast';

const I = {
  today: <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" />,
  lessons: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  clients: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5M16 5.2a3 3 0 0 1 0 5.6M18 14.8c1.6.8 2.7 2.6 3 5.2" /></>,
  money: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /></>,
  // Horse head silhouette, traced from the reference Katie chose.
  horses: <path d="M20 1.1C20 1.2 19.7 1.3 19.5 1.5C18.7 2.1 18.6 2.1 18.6 1.6C18.6 1.3 18.6 1.2 18.4 1.2C18.3 1.1 17.7 1.5 17.3 1.9C17 2.2 17 2.2 16.5 2.2C16.2 2.2 16.1 2.2 15.8 2.3C15.4 2.4 15.3 2.4 14.8 2.3C14.4 2.3 14 2.3 13.5 2.5C13.3 2.6 13.1 2.6 12.9 2.7C12.6 2.7 12.4 2.8 12.1 2.9C11.9 3 11.7 3.1 11.5 3.2C11.4 3.2 11.1 3.3 11 3.4C10.8 3.5 10.6 3.5 10.6 3.5C10.1 3.6 10 3.6 9.6 3.8C9.6 3.9 9.4 4 9.3 4C9.1 4.1 8.9 4.2 8.8 4.2C8.7 4.3 8.5 4.4 8.4 4.4C8.2 4.5 8 4.6 7.8 4.8C7.7 4.9 7.5 5 7.4 5.1C6.9 5.3 6.8 5.4 6.5 5.8C6.4 5.9 6.3 6.1 6.1 6.2C5.9 6.4 5.7 6.5 5.6 6.7C5.5 6.8 5.3 7 5.3 7.1C5.2 7.1 5.1 7.3 5 7.3C4.7 7.5 4.5 7.8 4.3 8C4.1 8.3 4 8.4 3.7 8.5C3.4 8.7 3.2 8.8 2.9 9.2C2.6 9.4 2.5 9.5 2.3 9.6C1.6 9.9 1.3 10.4 1.4 11.2C1.7 16.3 4.1 19.5 10.3 22.4C11.3 22.9 11.2 23 11.2 21.2C11.2 17.3 11.7 14.7 13.1 12.6C14.1 11.1 14.6 10.9 15 11.6C15.3 12.1 15.4 12.3 16.2 12.8C16.8 13.1 17 13.3 17.7 13.9C18.7 14.8 18.7 14.8 18.7 15.2C18.7 16 19.2 16.4 19.9 16.5C20.2 16.5 20.5 16.5 20.7 16.5C21.4 16.5 22 16.1 22.3 15.2C22.3 15 22.4 14.7 22.4 14.6C22.7 13.8 22.7 13.6 22.2 12.5C21.4 10.8 21.1 9.6 20.7 7.8C20.6 7.1 20.3 6.4 19.9 5.4C19.3 3.8 19.3 3.9 19.7 3.3C20 2.7 20.3 2.2 20.3 1.7C20.4 1.2 20.3 1 20 1.1" fill="currentColor" stroke="none" />,
  boarding: <><path d="M3 10 12 4l9 6" /><path d="M5 9v11h14V9M9.5 20v-6h5v6" /></>,
  care: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  web: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.3 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.3-3.5-8.5S9.6 5.9 12 3.5z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2" /><circle cx="12" cy="12" r="6.6" /></>,
  more: <><circle cx="5.5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="18.5" cy="12" r="1.4" /></>,
};
const Icon = ({ k }: { k: keyof typeof I }) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[k]}</svg>;

export function Shell() {
  const { on } = useModules();
  const me = useProfile();
  const { pathname } = useLocation();
  useBrandTheme();
  const horsesArea = /^\/(horses|boarding|care)(\/|$)/.test(pathname);
  const tabs: { to: string; label: string; k: keyof typeof I; show: boolean; active?: boolean }[] = [
    { to: '/', label: 'Today', k: 'today', show: true },
    { to: '/lessons', label: 'Lessons', k: 'lessons', show: on('lessons') },
    { to: '/clients', label: 'Clients', k: 'clients', show: true },
    { to: '/horses', label: 'Horses', k: 'horses', show: true, active: horsesArea },
    { to: '/finances', label: 'Finances', k: 'money', show: on('invoices') },
  ];
  // Desktop side navigation: the same main tabs plus the places that live under them on a phone.
  const side: { to: string; label: string; k: keyof typeof I; show: boolean; sub?: boolean }[] = [
    { to: '/', label: 'Today', k: 'today', show: true },
    { to: '/lessons', label: 'Lessons', k: 'lessons', show: on('lessons') },
    { to: '/clients', label: 'Clients', k: 'clients', show: true },
    { to: '/horses', label: 'Horses', k: 'horses', show: true },
    { to: '/boarding', label: 'Boarding', k: 'boarding', show: on('boarding'), sub: true },
    { to: '/care', label: 'Barn Care', k: 'care', show: on('care'), sub: true },
    { to: '/finances', label: 'Finances', k: 'money', show: on('invoices') },
    { to: '/studio', label: 'Website', k: 'web', show: on('website') && can(me, 'website') },
    { to: '/settings', label: 'Settings', k: 'settings', show: me.role === 'owner' },
    { to: '/more', label: 'More', k: 'more', show: true },
  ];
  const cls = (active: boolean, base: string) => (active ? `${base} on` : base);
  return (
    <div className="app">
      {(isDemo || me.visitor) && <div className="demo-banner" role="status">Demo: all names and amounts are fictional{me.visitor ? ' and private to you' : ''}. <button className="linkish" onClick={() => void (me.visitor && __SCE_ENV__ !== 'business' ? import('../lib/visitor').then((v) => v.confirmStartOver()) : signOutAndClear())}>{me.visitor ? 'Start over' : 'Exit demo'}</button></div>}
      <header className="topbar">
        <Link to="/" className="brandlink" aria-label="Southern Crown Equestrian, Today"><span className="wordmark">SOUTHERN CROWN</span><span className="wordmark-sub">EQUESTRIAN</span></Link>
        <span className="grow" />
        {me.role === 'owner' && <NavLink to="/settings" className={({ isActive }) => cls(isActive, 'topicon')} aria-label="Settings" title="Settings"><Icon k="settings" /></NavLink>}
        <NavLink to="/more" className={({ isActive }) => cls(isActive, 'topicon')} aria-label="More" title="More"><Icon k="more" /></NavLink>
      </header>
      <div className="frame">
        <nav className="sidenav" aria-label="Main">
          {side.filter((t) => t.show).map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/' || t.to === '/horses'} className={({ isActive }) => cls(isActive, t.sub ? 'side sub' : 'side')}><Icon k={t.k} /><span>{t.label}</span></NavLink>
          ))}
        </nav>
        <div className="content"><Suspense fallback={<p className="muted small" style={{ padding: 24 }} role="status">Loading…</p>}><Outlet /></Suspense></div>
      </div>
      <nav className="tabbar" aria-label="Tabs">
        {tabs.filter((t) => t.show).map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cls(isActive || !!t.active, 'tab')}><Icon k={t.k} /><span>{t.label}</span></NavLink>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}
