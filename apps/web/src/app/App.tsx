import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from './AppShell.js';
import { useSession } from '../features/auth/useSession.js';
import {
  ActiveTripPage,
  AuthPage,
  HomePage,
  SettingsPage,
  StartTripPage,
  TripDetailPage,
  TripsPage,
} from './pages.js';

export function App() {
  const session = useSession();
  // Signed out, every route is the sign-in screen: there is nothing in this app that is
  // not somebody's trip data.
  if (!session) {
    return (
      <Routes>
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="start" element={<StartTripPage />} />
        <Route path="active" element={<ActiveTripPage />} />
        <Route path="trips" element={<TripsPage />} />
        <Route path="trips/:id" element={<TripDetailPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate replace to="/" />} />
      </Route>
    </Routes>
  );
}
