import { PageIntro } from '../components/PageIntro.js';
import { useTheme, type ThemePreference } from '../app/ThemeProvider.js';

const themes: { value: ThemePreference; label: string; detail: string }[] = [
  {
    value: 'system',
    label: 'Usar tema do dispositivo',
    detail: 'Acompanha automaticamente o sistema.',
  },
  { value: 'light', label: 'Tema claro', detail: 'Papel areia com contraste de asfalto.' },
  { value: 'dark', label: 'Tema escuro', detail: 'Asfalto profundo para dirigir à noite.' },
];

export function SettingsPage() {
  const theme = useTheme();
  return (
    <div className="page settings-page">
      <PageIntro
        eyebrow="Seu ritmo"
        title="Configurações"
        description="Preferências transparentes para um registro fiel."
      />
      <fieldset className="theme-options">
        <legend>Tema</legend>
        {themes.map((item) => (
          <label key={item.value}>
            <input
              checked={theme.preference === item.value}
              name="theme"
              onChange={() => theme.setPreference(item.value)}
              type="radio"
              value={item.value}
            />
            <span>
              <strong>{item.label}</strong>
              <small>{item.detail}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <section className="settings-section">
        <p className="eyebrow">Captura GPS</p>
        <h2>Parâmetros visíveis</h2>
        <dl>
          <div>
            <dt>Intervalo</dt>
            <dd>10 segundos</dd>
          </div>
          <div>
            <dt>Distância mínima</dt>
            <dd>10 metros</dd>
          </div>
          <div>
            <dt>Precisão máxima</dt>
            <dd>50 metros</dd>
          </div>
        </dl>
        <p>
          O navegador registra somente com a página em primeiro plano. O Android usa localização
          foreground neste MVP.
        </p>
      </section>
      <section className="settings-section">
        <p className="eyebrow">Privacidade</p>
        <h2>Seus pontos, sem atalhos</h2>
        <p>
          Cada posição fica neste dispositivo até ser sincronizado com a API. Não enviamos
          coordenadas ao Waze: ele recebe apenas o destino quando você escolhe abrir a navegação.
        </p>
      </section>
    </div>
  );
}
