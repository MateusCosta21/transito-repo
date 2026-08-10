import { useParams } from 'react-router-dom';
import { PageIntro } from '../components/PageIntro.js';

export { HomePage } from '../pages/HomePage.js';
export { StartTripPage } from '../pages/StartTripPage.js';

export function ActiveTripPage() {
  return (
    <div className="page">
      <PageIntro
        eyebrow="Na estrada"
        title="Viagem em andamento"
        description="Duração, distância e paradas aparecerão conforme pontos reais forem aceitos."
      />
    </div>
  );
}

export function TripsPage() {
  return (
    <div className="page">
      <PageIntro
        eyebrow="Caderno de bordo"
        title="Minhas viagens"
        description="Seus percursos finalizados serão organizados do mais recente ao mais antigo."
      />
    </div>
  );
}

export function TripDetailPage() {
  const { id } = useParams();
  return (
    <div className="page">
      <PageIntro
        eyebrow={`Registro ${id ?? ''}`}
        title="Detalhes da viagem"
        description="Mapa, métricas, resumo e timeline ocuparão este registro persistido."
      />
    </div>
  );
}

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
