import { describe, expect, it, vi } from 'vitest';

import { DeepSeekTripNarrator } from '../../src/infrastructure/ai/deepseek-narrator.js';
import { buildNarrativeFacts } from '../../src/domain/trips/trip-narrative.js';

const facts = buildNarrativeFacts(
  {
    distanceMeters: 12_042.4,
    totalDurationMs: 1_923_138,
    stoppedDurationMs: 468_000,
    movingDurationMs: 1_455_138,
    averageSpeedMps: 8.276,
    maximumSpeedMps: 15.428,
    stopCount: 0,
  },
  { destinationLabel: 'Martins de araujo 501' },
);

const reply = (content: string | null) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const narratorWith = (fetcher: typeof fetch) =>
  new DeepSeekTripNarrator('sk-test', 'deepseek-v4-pro', 'https://api.example.test', fetcher);

describe('DeepSeekTripNarrator', () => {
  it('returns a note that quotes only the figures it was given', async () => {
    const text = 'Você levou 32 min para percorrer 12,04 km, com 8 min parado (24%).';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(text));

    await expect(narratorWith(fetcher).narrate(facts)).resolves.toBe(text);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('sends the measured values and no coordinate', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply('Nota.'));

    await narratorWith(fetcher).narrate(facts);

    const raw = fetcher.mock.calls[0]?.[1]?.body;
    expect(typeof raw).toBe('string');
    const body = JSON.parse(raw as string) as {
      model: string;
      max_tokens: number;
      messages: { role: string; content: string }[];
    };
    expect(body.model).toBe('deepseek-v4-pro');
    // The v4 models bill their reasoning as completion tokens; a small budget returns empty.
    expect(body.max_tokens).toBeGreaterThanOrEqual(2_000);
    const prompt = body.messages.at(-1)?.content ?? '';
    expect(prompt).toContain('12,04 km');
    expect(prompt).toContain('24%');
    expect(prompt).not.toMatch(/latitude|longitude|-?\d+\.\d{4,}/);
  });

  it('retries once when the first note invents a figure, then gives up', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply('Foram 99,9 km de estrada.'))
      .mockResolvedValueOnce(reply('Ainda foram 77,7 km.'));

    await expect(narratorWith(fetcher).narrate(facts)).resolves.toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps the retry when only the first attempt was invented', async () => {
    const good = 'Você percorreu 12,04 km em 32 min.';
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply('Foram 99,9 km.'))
      .mockResolvedValueOnce(reply(good));

    await expect(narratorWith(fetcher).narrate(facts)).resolves.toBe(good);
  });

  it('gives up quietly on an empty reply, which is what a spent token budget looks like', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(null));

    await expect(narratorWith(fetcher).narrate(facts)).resolves.toBeNull();
  });

  it('gives up quietly when the provider errors or the network fails', async () => {
    const failing = vi.fn<typeof fetch>().mockResolvedValue(new Response('nope', { status: 500 }));
    const offline = vi.fn<typeof fetch>().mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(narratorWith(failing).narrate(facts)).resolves.toBeNull();
    await expect(narratorWith(offline).narrate(facts)).resolves.toBeNull();
  });

  it('never puts the key anywhere but the authorization header', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply('Nota.'));

    await narratorWith(fetcher).narrate(facts);

    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(typeof url).toBe('string');
    expect(url as string).not.toContain('sk-test');
    expect(init?.body as string).not.toContain('sk-test');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer sk-test');
  });
});
