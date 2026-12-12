import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, useProfile } from './lib/auth';
import { CommandProvider } from './lib/commands';
import { useDocData } from './lib/data';
import { Shell } from './ui/Shell';
import { Invited, Loading, NotInvited, SignIn, Unverified } from './screens/Gates';
import { VisitorSetup, Welcome } from './screens/Welcome';
import { Today } from './screens/Today';
import { LessonForm, Lessons } from './screens/Lessons';
import { ClientForm, Clients } from './screens/Clients';
import { ClientDetail } from './screens/ClientDetail';
import { HorseForm, Horses } from './screens/Horses';
import { ExpenseForm, InvoiceView, Money } from './screens/Money';
import { BoardBatch, Boarding } from './screens/Boarding';
import { More } from './screens/More';
import { Care, CareDetail, CareForm } from './screens/Care';
import { Services, SettingsHome, SettingsSection } from './screens/Settings';

function Ready() {
  const me = useProfile();
  const onboarding = useDocData<{ welcomed?: boolean; sampleLoaded?: boolean }>('settings/onboarding');
  // Stay on Welcome until setup is confirmed by the server, not just applied locally.
  const [settingUp, setSettingUp] = useState(false);
  if (onboarding.loading) return <Loading />;
  if (me.visitor && (!onboarding.data?.sampleLoaded || settingUp)) return <VisitorSetup onBusy={setSettingUp} />;
  if (!onboarding.data?.welcomed || settingUp) return <Welcome onBusy={setSettingUp} />;
  return (
    <CommandProvider>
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
          <Route path="horses/:id" element={<HorseForm />} />
          <Route path="money" element={<Money />} />
          <Route path="money/invoice/:id" element={<InvoiceView />} />
          <Route path="money/expense" element={<ExpenseForm />} />
          <Route path="boarding" element={<Boarding />} />
          <Route path="boarding/batch" element={<BoardBatch />} />
          <Route path="care" element={<Care />} />
          <Route path="care/new" element={<CareForm />} />
          <Route path="care/:id" element={<CareDetail />} />
          <Route path="care/:id/edit" element={<CareForm />} />
          <Route path="more" element={<More />} />
          <Route path="settings" element={<SettingsHome />} />
          <Route path="settings/services" element={<Services />} />
          <Route path="settings/:section" element={<SettingsSection />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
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

export function App() {
  return <AuthProvider><BrowserRouter><Gate /></BrowserRouter></AuthProvider>;
}
