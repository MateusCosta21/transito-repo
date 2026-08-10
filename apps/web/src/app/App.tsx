import { Navigate, Route, Routes } from 'react-router-dom';

import { AppShell } from './AppShell.js';
import {
  ActiveTripPage,
  HomePage,
  SettingsPage,
  StartTripPage,
  TripDetailPage,
  TripsPage,
} from './pages.js';

export function App() {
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
