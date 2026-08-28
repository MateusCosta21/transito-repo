import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VehicleProfile } from '@trip/shared';

import { ThemeProvider } from '../app/ThemeProvider.js';
import { SettingsPage } from './SettingsPage.js';
import type { TripApi } from '../infrastructure/api/trip-api-client.js';

const profile: VehicleProfile = {
  urbanKmPerLiter: 9.5,
  highwayKmPerLiter: 13,
  idleLitersPerHour: 0.8,
  fuelPricePerLiter: 6.19,
};

function setup(stored: VehicleProfile | null = null) {
  const getVehicleProfile = vi.fn().mockResolvedValue(stored);
  const saveVehicleProfile = vi.fn(
    (next: VehicleProfile): Promise<VehicleProfile> => Promise.resolve(next),
  );
  const api = { getVehicleProfile, saveVehicleProfile } as unknown as TripApi;
  const view = render(
    <ThemeProvider>
      <SettingsPage api={api} />
    </ThemeProvider>,
  );
  return { ...view, getVehicleProfile, saveVehicleProfile };
}

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
  });

  it('shows tracking, privacy and foreground limitations without secrets', () => {
    setup();
    expect(screen.getByText('10 segundos')).toBeVisible();
    expect(screen.getByText('10 metros')).toBeVisible();
    expect(screen.getByText('50 metros')).toBeVisible();
    expect(screen.getByText(/fica neste dispositivo até ser sincronizado/)).toBeVisible();
    expect(
      screen.getByText(/navegador registra somente com a página em primeiro plano/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /Tema escuro/ }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.body).not.toHaveTextContent(/password|token|database_url/i);
  });

  it('prefills the stored vehicle profile', async () => {
    setup(profile);

    await waitFor(() => expect(screen.getByLabelText('Consumo na cidade (km/L)')).toHaveValue(9.5));
    expect(screen.getByLabelText('Consumo na estrada (km/L)')).toHaveValue(13);
    expect(screen.getByLabelText('Consumo parado (L/hora)')).toHaveValue(0.8);
    expect(screen.getByLabelText('Preço do litro (R$)')).toHaveValue(6.19);
  });

  it('sends the exact numbers the driver typed and confirms the save', async () => {
    const { saveVehicleProfile } = setup();
    await waitFor(() => expect(screen.getByLabelText('Consumo na cidade (km/L)')).toBeVisible());

    fireEvent.change(screen.getByLabelText('Consumo na cidade (km/L)'), {
      target: { value: '9.5' },
    });
    fireEvent.change(screen.getByLabelText('Consumo na estrada (km/L)'), {
      target: { value: '13' },
    });
    fireEvent.change(screen.getByLabelText('Consumo parado (L/hora)'), {
      target: { value: '0.8' },
    });
    fireEvent.change(screen.getByLabelText('Preço do litro (R$)'), {
      target: { value: '6.19' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar consumo' }));

    await waitFor(() => expect(saveVehicleProfile).toHaveBeenCalledWith(profile));
    expect(await screen.findByRole('status')).toHaveTextContent('Perfil salvo');
  });

  it('explains that the price is frozen per trip', async () => {
    setup();

    expect(await screen.findByText(/Corrigi-lo depois muda somente as próximas/)).toBeVisible();
  });
});
