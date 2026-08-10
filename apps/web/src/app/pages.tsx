import { Link, useParams } from 'react-router-dom';

interface PageIntroProps {
  eyebrow: string;
  title: string;
  description: string;
}

function PageIntro({ eyebrow, title, description }: PageIntroProps) {
  return (
    <section className="page-intro">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
    </section>
  );
}

export function HomePage() {
  return (
    <div className="page home-page">
      <PageIntro
        eyebrow="Segunda-feira, 10 de agosto"
        title="Olá, Mateus."
        description="Para onde vamos hoje?"
      />
      <div aria-hidden="true" className="route-line">
        <span>CE</span>
        <span>BR</span>
      </div>
      <Link className="primary-action" to="/start">
        Iniciar viagem <span aria-hidden="true">→</span>
      </Link>
      <section className="last-trip" aria-labelledby="last-trip-title">
        <p className="eyebrow">Última viagem</p>
        <h2 id="last-trip-title">Sua estrada começa aqui</h2>
        <p>Quando finalizar uma viagem, o percurso real e as memórias aparecem neste espaço.</p>
      </section>
    </div>
  );
}

export function StartTripPage() {
  return (
    <div className="page">
      <PageIntro
        eyebrow="Novo percurso"
        title="Preparar viagem"
        description="Informe um destino e confirme o acesso ao GPS para registrar o primeiro ponto real."
      />
    </div>
  );
}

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
