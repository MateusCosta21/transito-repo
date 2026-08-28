import Anthropic from '@anthropic-ai/sdk';

import {
  narrativeQuotesOnlyKnownFacts,
  type NarrativeFacts,
} from '../../domain/trips/trip-narrative.js';
import { NARRATIVE_SYSTEM_PROMPT, buildNarrativePrompt, type TripNarrator } from './narrator.js';

/** The narrative is a nicety; a trip must never wait long on one. */
const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 2;

export class AnthropicTripNarrator implements TripNarrator {
  constructor(
    private readonly client = new Anthropic({ timeout: TIMEOUT_MS }),
    private readonly model = 'claude-opus-5',
  ) {}

  async narrate(facts: NarrativeFacts): Promise<string | null> {
    const prompt = buildNarrativePrompt(facts);

    // A narrative that quotes a figure it was not given is discarded rather than fixed:
    // one retry costs little, and a wrong number in a factual log costs the whole premise.
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const narrative = await this.request(prompt);
      if (narrative && narrativeQuotesOnlyKnownFacts(narrative, facts)) return narrative;
    }
    return null;
  }

  private async request(prompt: string): Promise<string | null> {
    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: 1_000,
        system: NARRATIVE_SYSTEM_PROMPT,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: prompt }],
      });
      if (response.stop_reason === 'refusal') return null;
      const text = response.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join(' ')
        .trim();
      return text.length > 0 ? text : null;
    } catch {
      // Every failure is the same failure here: the trip keeps its deterministic summary.
      return null;
    }
  }
}
