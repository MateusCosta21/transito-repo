import type { Environment } from '../../config/environment.js';

import { AnthropicTripNarrator } from './anthropic-narrator.js';
import { DeepSeekTripNarrator } from './deepseek-narrator.js';
import { disabledNarrator, type TripNarrator } from './narrator.js';

export { disabledNarrator, type TripNarrator } from './narrator.js';

/**
 * Picks whichever provider is configured. With none, the note is simply absent and nothing
 * leaves the server — the deterministic summary was never dependent on it.
 */
export function createTripNarrator(config: Environment): TripNarrator {
  if (config.DEEPSEEK_API_KEY) {
    return new DeepSeekTripNarrator(config.DEEPSEEK_API_KEY, config.DEEPSEEK_MODEL);
  }
  if (config.ANTHROPIC_API_KEY) return new AnthropicTripNarrator();
  return disabledNarrator;
}
