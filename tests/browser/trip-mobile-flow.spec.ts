import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';

const initial = { latitude: -3.7319, longitude: -38.5267, accuracy: 10 };
const appOrigin = new URL(process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:4310').origin;

async function finishInheritedActive(request: APIRequestContext) {
  const active = await request.get('/api/v1/trips/active');
  if (active.status() === 200) {
    const trip = (await active.json()) as { tripId: string };
    const finish = await request.post(`/api/v1/trips/${trip.tripId}/finish`);
    expect(finish.status()).toBe(200);
  } else expect(active.status()).toBe(204);
}

async function grantGps(context: BrowserContext) {
  await context.grantPermissions(['geolocation'], { origin: appOrigin });
  await context.setGeolocation(initial);
}

async function startFromUi(page: Page) {
  await page.goto('/start');
  const browserLocation = await page.evaluate(
    () =>
      new Promise<{ latitude: number; longitude: number }>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
          ({ code, message }) => reject(new Error(`geolocation ${code}: ${message}`)),
          { enableHighAccuracy: true, timeout: 5_000 },
        );
      }),
  );
  expect(browserLocation).toEqual({ latitude: initial.latitude, longitude: initial.longitude });
  await page.getByLabel('Para onde você vai?').fill('Praia do Futuro, Fortaleza - CE');
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/trips') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Começar registro' }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(201);
  const requestBody = response.request().postDataJSON() as {
    destination: { label: string };
    firstLocation: { latitude: number; longitude: number; accuracyM: number };
  };
  expect(requestBody.destination).toEqual({
    label: 'Praia do Futuro, Fortaleza - CE',
  });
  expect(requestBody.firstLocation.latitude).toBe(initial.latitude);
  expect(requestBody.firstLocation.longitude).toBe(initial.longitude);
  expect(requestBody.firstLocation.accuracyM).toBeGreaterThan(0);
  const trip = (await response.json()) as { tripId: string };
  await expect(page.getByRole('heading', { name: 'Viagem em andamento' })).toBeVisible();
  return trip.tripId;
}

test.describe.serial('mobile trip journal', () => {
  test.beforeEach(async ({ request }) => finishInheritedActive(request));

  test('records GPS, finishes and reopens the persisted history detail', async ({
    context,
    page,
    request,
  }) => {
    await grantGps(context);
    const tripId = await startFromUi(page);
    await expect(page.getByText('Captura em primeiro plano')).toBeVisible();
    await page.waitForTimeout(1_000);
    await context.setGeolocation({ latitude: -3.7318, longitude: -38.5267, accuracy: 10 });
    await expect
      .poll(async () =>
        (await request.get(`/api/v1/trips/${tripId}`))
          .json()
          .then((trip: { acceptedPoints: unknown[] }) => trip.acceptedPoints.length),
      )
      .toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: 'Finalizar viagem' }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
    await expect(page.getByText('O percurso, sem invenções')).toBeVisible();
    const persisted = (await (await request.get(`/api/v1/trips/${tripId}`)).json()) as {
      status: string;
      acceptedPoints: unknown[];
      summary: { generator: string };
    };
    expect(persisted.status).toBe('FINISHED');
    expect(persisted.acceptedPoints.length).toBeGreaterThanOrEqual(2);
    expect(persisted.summary.generator).toBe('deterministic-v1');
    await page.goto('/trips');
    await expect(
      page.getByRole('link', { name: /Abrir viagem para Praia do Futuro/ }).first(),
    ).toBeVisible();
    await page
      .getByRole('link', { name: /Abrir viagem para Praia do Futuro/ })
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  });

  test('starts with coarse desktop location and waits for a precise route point', async ({
    context,
    page,
    request,
  }) => {
    await context.grantPermissions(['geolocation'], { origin: appOrigin });
    await context.setGeolocation({ ...initial, accuracy: 5_000 });
    const tripId = await startFromUi(page);

    await expect(page.getByText(/Aguardando um sinal GPS preciso/)).toBeVisible();
    expect(
      (
        (await (await request.get(`/api/v1/trips/${tripId}`)).json()) as {
          acceptedPoints: unknown[];
        }
      ).acceptedPoints,
    ).toEqual([]);

    await context.setGeolocation({ ...initial, latitude: -3.7318, accuracy: 10 });
    await expect
      .poll(async () =>
        (await request.get(`/api/v1/trips/${tripId}`))
          .json()
          .then((trip: { acceptedPoints: unknown[] }) => trip.acceptedPoints.length),
      )
      .toBeGreaterThanOrEqual(1);
    await expect(page.getByText(/Aguardando um sinal GPS preciso/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Finalizar viagem' }).click();
    await expect(page).toHaveURL(new RegExp(`/trips/${tripId}$`));
  });

  test('denied GPS shows recovery guidance and creates no trip', async ({
    context,
    page,
    request,
  }) => {
    await context.clearPermissions();
    await page.goto('/start');
    await page.getByLabel('Para onde você vai?').fill('Aquiraz, CE');
    await page.getByRole('button', { name: 'Começar registro' }).click();
    await expect(page.getByRole('alert')).toContainText('Libere o acesso à localização');
    expect((await request.get('/api/v1/trips/active')).status()).toBe(204);
  });

  test('keeps an offline GPS point and synchronizes it after reconnection', async ({
    context,
    page,
    request,
  }) => {
    await grantGps(context);
    const tripId = await startFromUi(page);
    await context.setOffline(true);
    await page.waitForTimeout(1_000);
    await context.setGeolocation({ latitude: -3.7318, longitude: -38.5267, accuracy: 10 });
    await expect(page.getByText('Sem conexão')).toBeVisible();
    await expect(page.getByText('1 ponto pendente.')).toBeVisible();
    await context.setOffline(false);
    await page.waitForTimeout(1_000);
    await context.setGeolocation({ latitude: -3.7317, longitude: -38.5267, accuracy: 10 });
    await expect(page.getByText('0 pontos pendentes.')).toBeVisible();
    const detail = (await (await request.get(`/api/v1/trips/${tripId}`)).json()) as {
      acceptedPoints: unknown[];
    };
    expect(detail.acceptedPoints.length).toBeGreaterThanOrEqual(2);
    expect((await request.post(`/api/v1/trips/${tripId}/finish`)).status()).toBe(200);
  });

  test('opens the exact Waze link without ending the active trip', async ({
    context,
    page,
    request,
  }) => {
    await grantGps(context);
    const tripId = await startFromUi(page);
    let requestedWazeUrl = '';
    await context.route('https://waze.com/**', async (route) => {
      requestedWazeUrl = route.request().url();
      await route.abort();
    });
    const popupPromise = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Abrir destino no Waze' }).click();
    const popup = await popupPromise;
    await expect
      .poll(() => requestedWazeUrl)
      .toBe(
        'https://waze.com/ul?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
      );
    await popup.close();
    const active = (await (await request.get('/api/v1/trips/active')).json()) as {
      tripId: string;
      status: string;
    };
    expect(active).toMatchObject({ tripId, status: 'ACTIVE' });
    expect((await request.post(`/api/v1/trips/${tripId}/finish`)).status()).toBe(200);
  });

  test('persists dark mode across a browser reload', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('radio', { name: /Tema escuro/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
