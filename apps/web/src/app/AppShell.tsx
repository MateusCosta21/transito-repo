import type { ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      {children}
    </svg>
  );
}

const navigation: ReadonlyArray<{ to: string; end?: boolean; label: string; icon: ReactNode }> = [
  {
    to: '/',
    end: true,
    label: 'Início',
    icon: (
      <Icon>
        <path d="M4 11.5 12 4l8 7.5V20h-5v-5H9v5H4Z" />
      </Icon>
    ),
  },
  {
    to: '/trips',
    label: 'Viagens',
    icon: (
      <Icon>
        <path d="M5 19V7l7-3 7 3v12l-7-3Zm7-3V4m-7 3 7 3 7-3" />
      </Icon>
    ),
  },
  {
    to: '/settings',
    label: 'Ajustes',
    icon: (
      <Icon>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4" />
      </Icon>
    ),
  },
];

export function AppShell() {
  return (
    <div className="app-frame">
      <a className="skip-link" href="#main-content">
        Ir para o conteúdo
      </a>
      <header className="masthead">
        <NavLink aria-label="Diário de Estrada — início" className="wordmark" to="/">
          <span className="wordmark-mark" aria-hidden="true">
            ↗
          </span>
          Diário de Estrada
        </NavLink>
        <span className="masthead-caption">GPS real · memória fiel</span>
      </header>
      <main id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
      <nav aria-label="Navegação principal" className="bottom-navigation">
        {navigation.map((item) => (
          <NavLink
            className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
            end={item.end ?? false}
            key={item.to}
            to={item.to}
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
