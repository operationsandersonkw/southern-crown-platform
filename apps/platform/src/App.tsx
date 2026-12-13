import { UpdateNotice } from './ui/UpdateNotice';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth, useProfile } from './lib/auth';
import { CommandProvider } from './lib/commands';
import { useDocData } from './lib/data';
import { Shell } from './ui/Shell';
import { Invited, Loading, NotInvited, SignIn, Unverified } from './screens/Gates';
import { VisitorSetup, Welcome } from './screens/Welcome';
import { Today } from './screens/Today';

// Screens other than Today load on first visit, so the app opens with less to download.
// Each tab is small; after the first visit it is cached by the service worker.
const lazyNamed = <M,>(load: () => Promise<M>, name: keyof M) =>
  lazy(() => load().then((m) => ({ default: m[name] as unknown as ComponentType })));
const lessons = () => import('./screens/Lessons');
const clients = () => import('./screens/Clients');
const horses = () => import('./screens/Horses');
const money = () => import('./screens/Money');
const boarding = () => import('./screens/Boarding');
const care = () => import('./screens/Care');
const settings = () => import('./screens/Settings');
const studio = () => import('./screens/Studio');
const studioLists = () => import('./screens/StudioLists');
const Lessons = lazyNamed(lessons, 'Lessons'), LessonForm = lazyNamed(lessons, 'LessonForm');
const Clients = lazyNamed(clients, 'Clients'), ClientForm = lazyNamed(clients, 'ClientForm');
const ClientDetail = lazyNamed(() => import('./screens/ClientDetail'), 'ClientDetail');
const Horses = lazyNamed(horses, 'Horses'), HorseForm = lazyNamed(horses, 'HorseForm'), HorseProfile = lazyNamed(horses, 'HorseProfile'), FeedChart = lazyNamed(horses, 'FeedChart'), HealthOverview = lazyNamed(horses, 'HealthOverview'), VaccinationUpdate = lazyNamed(horses, 'VaccinationUpdate');
const Money = lazyNamed(money, 'Money'), InvoiceView = lazyNamed(money, 'InvoiceView'), ExpenseForm = lazyNamed(money, 'ExpenseForm');
const Boarding = lazyNamed(boarding, 'Boarding'), BoardBatch = lazyNamed(boarding, 'BoardBatch');
const More = lazyNamed(() => import('./screens/More'), 'More');
const Care = lazyNamed(care, 'Care'), CareDetail = lazyNamed(care, 'CareDetail'), CareForm = lazyNamed(care, 'CareForm');
const StudioAnnouncements = lazyNamed(studioLists, 'StudioAnnouncements'), StudioAnnouncement = lazyNamed(studioLists, 'StudioAnnouncement');
const StudioTestimonials = lazyNamed(studioLists, 'StudioTestimonials'), StudioTestimonial = lazyNamed(studioLists, 'StudioTestimonial');
const StudioHome = lazyNamed(studio, 'StudioHome'), StudioPage = lazyNamed(studio, 'StudioPage'), StudioPreview = lazyNamed(studio, 'StudioPreview');
// Demo and emulator builds only: the business build drops this import entirely (checked by deploy/check-bundle.mjs).
const StorageLab = __SCE_ENV__ !== 'business' ? lazyNamed(() => import('./screens/StorageLab'), 'StorageLab') : () => null;
const SettingsHome = lazyNamed(settings, 'SettingsHome'), Services = lazyNamed(settings, 'Services'), SettingsSection = lazyNamed(settings, 'SettingsSection');
// Warm the main tabs in the background once the app is idle (no wait when tapped).
const prefetch = () => { void lessons(); void clients(); void money(); void horses(); void import('./screens/More'); void import('./screens/ClientDetail'); };

function Ready() {
  const me = useProfile();
  const onboarding = useDocData<{ welcomed?: boolean; sampleLoaded?: boolean }>('settings/onboarding');
  // Stay on Welcome until setup is confirmed by the server, not just applied locally.
  const [settingUp, setSettingUp] = useState(false);
  if (onboarding.loading) return <Loading />;
  if (me.visitor && (!onboarding.data?.sampleLoaded || settingUp)) return <VisitorSetup onBusy={setSettingUp} />;
  if (!onboarding.data?.welcomed || settingUp) return <Welcome onBusy={setSettingUp} />;
  return <Main />;
}

function Main() {
  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(prefetch);
  }, []);
  return (
    <CommandProvider>
      <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Today />} />
          <Route path="lessons" element={<Lessons />} />
          <Route path="lessons/new" element={<LessonForm />} />
          <Route path="clients" element={<Clients />} />
          <Route path="clients/new" element={<ClientForm />} />
          <Route path="clients/:id" element={<ClientDetail />} />
          <Route path="horses" element={<Horses />} />
          <Route path="horses/new" element={<HorseForm />} />
          <Route path="horses/feed-chart" element={<FeedChart />} />
          <Route path="horses/health" element={<HealthOverview />} />
          <Route path="horses/vaccinations" element={<VaccinationUpdate />} />
          <Route path="horses/:id" element={<HorseProfile />} />
          <Route path="horses/:id/edit" element={<HorseForm />} />
          <Route path="finances" element={<Money />} />
          <Route path="finances/invoice/:id" element={<InvoiceView />} />
          <Route path="finances/expense" element={<ExpenseForm />} />
          <Route path="money/*" element={<OldMoneyLink />} />
          <Route path="boarding" element={<Boarding />} />
          <Route path="boarding/batch" element={<BoardBatch />} />
          <Route path="care" element={<Care />} />
          <Route path="care/new" element={<CareForm />} />
          <Route path="care/:id" element={<CareDetail />} />
          <Route path="care/:id/edit" element={<CareForm />} />
          <Route path="more" element={<More />} />
          <Route path="studio" element={<StudioHome />} />
          <Route path="studio/page/:pageId" element={<StudioPage />} />
          <Route path="studio/announcements" element={<StudioAnnouncements />} />
          <Route path="studio/announcements/:id" element={<StudioAnnouncement />} />
          <Route path="studio/testimonials" element={<StudioTestimonials />} />
          <Route path="studio/testimonials/:id" element={<StudioTestimonial />} />
          <Route path="studio/preview" element={<StudioPreview />} />
          <Route path="studio/preview/:pageId" element={<StudioPreview />} />
          {__SCE_ENV__ !== 'business' && <Route path="lab/storage" element={<StorageLab />} />}
          <Route path="settings" element={<SettingsHome />} />
          <Route path="settings/services" element={<Services />} />
          <Route path="settings/:section" element={<SettingsSection />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </Suspense>
    </CommandProvider>
  );
}

function Gate() {
  const { state } = useAuth();
  switch (state.status) {
    case 'loading': return <Loading />;
    case 'signedOut': return <SignIn />;
    case 'unverified': return <Unverified />;
    case 'invited': return <Invited email={state.user.email ?? ''} />;
    case 'notInvited': return <NotInvited email={state.user.email ?? ''} />;
    case 'ready': return <Ready />;
  }
}

/** Links saved before "Money" was renamed "Finances" keep working. */
function OldMoneyLink() {
  const loc = useLocation();
  return <Navigate replace to={loc.pathname.replace(/^\/money/, '/finances') + loc.search} />;
}

export function App() {
  return <AuthProvider><BrowserRouter><Gate /><UpdateNotice /></BrowserRouter></AuthProvider>;
}
