import { PageIntro } from '../components/PageIntro.js';

export { HomePage } from '../pages/HomePage.js';
export { StartTripPage } from '../pages/StartTripPage.js';
export { ActiveTripPage } from '../pages/ActiveTripPage.js';
export { TripsPage } from '../pages/TripsPage.js';
export { TripDetailPage } from '../pages/TripDetailPage.js';

export function SettingsPage() {
  return (
    <div className="page">
      <PageIntro
        eyebrow="Seu ritmo"
        title="Configurações"
        description="Preferências de tema, captura, privacidade e suporte da plataforma ficam aqui."
      />
    </div>
  );
}
