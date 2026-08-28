import {
  narrativeQuotesOnlyKnownFacts,
  type NarrativeFacts,
} from '../../domain/trips/trip-narrative.js';
import { NARRATIVE_SYSTEM_PROMPT, buildNarrativePrompt, type TripNarrator } from './narrator.js';

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 2;

/**
 * The v4 models reason before answering and bill that reasoning as completion tokens, so a
 * budget sized for a 45-word note comes back empty: the whole allowance is spent thinking.
 * This ceiling leaves room for the answer after it.
 */
const MAX_TOKENS = 2_000;

interface ChatCompletion {
  choices?: { message?: { content?: string | null } }[];
}

export class DeepSeekTripNarrator implements TripNarrator {
  constructor(
    private readonly apiKey: string,
    private readonly model = 'deepseek-v4-pro',
    private readonly baseUrl = DEFAULT_BASE_URL,
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}

  async narrate(facts: NarrativeFacts): Promise<string | null> {
    const prompt = buildNarrativePrompt(facts);
    // A note quoting a figure it was not given is discarded rather than fixed: one retry
    // costs little, and a wrong number in a factual log costs the whole premise.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const narrative = await this.request(prompt);
      if (narrative && narrativeQuotesOnlyKnownFacts(narrative, facts)) return narrative;
    }
    return null;
  }

  private async request(prompt: string): Promise<string | null> {
    try {
      const response = await this.fetcher(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: MAX_TOKENS,
          temperature: 0.3,
          messages: [
            { role: 'system', content: NARRATIVE_SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as ChatCompletion;
      const text = body.choices?.[0]?.message?.content?.trim();
      return text ? text : null;
    } catch {
      // Every failure is the same failure here: the trip keeps its deterministic summary.
      return null;
    }
  }
}
