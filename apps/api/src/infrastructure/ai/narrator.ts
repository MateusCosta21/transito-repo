import type { NarrativeFacts } from '../../domain/trips/trip-narrative.js';

export interface TripNarrator {
  /** Returns the note, or null when none could be produced or verified. */
  narrate(facts: NarrativeFacts): Promise<string | null>;
}

/** Used when no provider is configured, so the feature is absent rather than broken. */
export const disabledNarrator: TripNarrator = {
  narrate: () => Promise.resolve(null),
};

export const NARRATIVE_SYSTEM_PROMPT = [
  'Você escreve uma nota curta sobre uma viagem de carro que já terminou, em português do Brasil.',
  '',
  'Regras absolutas:',
  '- Use somente os valores fornecidos, copiados exatamente como aparecem, incluindo a vírgula decimal e a unidade.',
  '- Nunca calcule, converta, arredonde nem estime um número novo. Se um dado não foi fornecido, ele não existe.',
  '- Não repita o destino como se fosse um endereço; mencione-o no máximo uma vez, com naturalidade.',
  '- Duas a três frases, no máximo 45 palavras. Sem saudação, sem emoji, sem conselho.',
  '- Comente o que chama atenção nos dados (tempo parado alto, trecho rápido, custo), não tudo que recebeu.',
  '- Fale com a pessoa que dirigiu, na segunda pessoa.',
].join('\n');

export function buildNarrativePrompt(facts: NarrativeFacts): string {
  const listed = Object.entries(facts.values)
    .map(([label, value]) => `- ${label}: ${value}`)
    .join('\n');
  return [
    facts.destinationLabel
      ? `Destino informado: ${facts.destinationLabel}`
      : 'Destino: não informado',
    '',
    'Valores medidos (use exatamente estes):',
    listed,
  ].join('\n');
}
