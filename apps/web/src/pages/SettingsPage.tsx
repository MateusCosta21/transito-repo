import type { FormEvent } from 'react';
import { useEffect, useState } from 'react';
import type { VehicleProfile } from '@trip/shared';

import { PageIntro } from '../components/PageIntro.js';
import { useTheme, type ThemePreference } from '../app/ThemeProvider.js';
import { tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { clearSession } from '../features/auth/session.js';
import { useSession } from '../features/auth/useSession.js';

const themes: { value: ThemePreference; label: string; detail: string }[] = [
  {
    value: 'system',
    label: 'Usar tema do dispositivo',
    detail: 'Acompanha automaticamente o sistema.',
  },
  { value: 'light', label: 'Tema claro', detail: 'Papel areia com contraste de asfalto.' },
  { value: 'dark', label: 'Tema escuro', detail: 'Asfalto profundo para dirigir à noite.' },
];

const numberField = (data: FormData, name: string): number => Number(data.get(name));

export function SettingsPage({ api = tripApi }: { api?: TripApi } = {}) {
  const theme = useTheme();
  const session = useSession();
  const [profile, setProfile] = useState<VehicleProfile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let disposed = false;
    void api
      .getVehicleProfile()
      .then((value) => {
        if (!disposed) setProfile(value);
      })
      .catch(() => {
        if (!disposed) setError('Não conseguimos ler o perfil do veículo.');
      })
      .finally(() => {
        if (!disposed) setLoaded(true);
      });
    return () => {
      disposed = true;
    };
  }, [api]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    const data = new FormData(event.currentTarget);
    const next: VehicleProfile = {
      urbanKmPerLiter: numberField(data, 'urbanKmPerLiter'),
      highwayKmPerLiter: numberField(data, 'highwayKmPerLiter'),
      idleLitersPerHour: numberField(data, 'idleLitersPerHour'),
      fuelPricePerLiter: numberField(data, 'fuelPricePerLiter'),
    };
    setSaving(true);
    try {
      setProfile(await api.saveVehicleProfile(next));
      setStatus('Perfil salvo. Vale para as próximas viagens finalizadas.');
    } catch {
      setError('Não conseguimos salvar. Confira os valores e sua conexão.');
    } finally {
      setSaving(false);
    }
  }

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
        <p className="eyebrow">Combustível</p>
        <h2>Consumo do seu carro</h2>
        <p>
          Nenhum sensor mede gasolina. O app estima a partir da distância e do tempo que você
          realmente rodou, usando os números abaixo — então a qualidade da estimativa é a qualidade
          do que você informar aqui.
        </p>
        <form className="vehicle-form" onSubmit={(event) => void saveProfile(event)}>
          <label>
            Consumo na cidade (km/L)
            <input
              defaultValue={profile?.urbanKmPerLiter ?? ''}
              inputMode="decimal"
              key={`urban-${String(loaded)}`}
              min="0.1"
              name="urbanKmPerLiter"
              placeholder="9,5"
              required
              step="0.1"
              type="number"
            />
          </label>
          <label>
            Consumo na estrada (km/L)
            <input
              defaultValue={profile?.highwayKmPerLiter ?? ''}
              inputMode="decimal"
              key={`highway-${String(loaded)}`}
              min="0.1"
              name="highwayKmPerLiter"
              placeholder="13,0"
              required
              step="0.1"
              type="number"
            />
          </label>
          <label>
            Consumo parado (L/hora)
            <input
              defaultValue={profile?.idleLitersPerHour ?? ''}
              inputMode="decimal"
              key={`idle-${String(loaded)}`}
              min="0"
              name="idleLitersPerHour"
              placeholder="0,8"
              required
              step="0.1"
              type="number"
            />
          </label>
          <label>
            Preço do litro (R$)
            <input
              defaultValue={profile?.fuelPricePerLiter ?? ''}
              inputMode="decimal"
              key={`price-${String(loaded)}`}
              min="0"
              name="fuelPricePerLiter"
              placeholder="6,19"
              required
              step="0.01"
              type="number"
            />
          </label>
          <p className="field-note">
            O preço é gravado em cada viagem no momento da finalização. Corrigi-lo depois muda
            somente as próximas — o histórico continua mostrando o que você pagou.
          </p>
          {error ? (
            <p role="alert" className="error-message">
              {error}
            </p>
          ) : null}
          {status ? (
            <p role="status" className="field-note">
              {status}
            </p>
          ) : null}
          <button className="secondary-button" disabled={saving} type="submit">
            {saving ? 'Salvando…' : 'Salvar consumo'}
          </button>
        </form>
      </section>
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
        <p className="eyebrow">Conta</p>
        <h2>{session?.account.displayName ?? 'Sua conta'}</h2>
        <p>{session?.account.email}</p>
        <button className="secondary-button" onClick={() => clearSession()} type="button">
          Sair desta conta
        </button>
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
