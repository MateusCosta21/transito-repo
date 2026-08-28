import type { TripHistoryItem } from '@trip/shared';

import type { DestinationSuggestion } from '../../infrastructure/location/destination-resolver.js';

/** Accents and case are how people type, not how they spell: "oleg" must reach "Olegário". */
const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Destinations already driven to, newest first and without repeats.
 *
 * This is the suggestion source that actually works from the first letters typed: a
 * geocoder resolves addresses and cannot complete a fragment, while the places somebody
 * drives to are mostly places they have driven to before — and matching them costs no
 * network call and no third party.
 */
export function pastDestinations(trips: readonly TripHistoryItem[]): DestinationSuggestion[] {
  const seen = new Set<string>();
  const found: DestinationSuggestion[] = [];
  for (const trip of trips) {
    const label = trip.destination?.label?.trim();
    if (!label) continue;
    const key = fold(label);
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      label,
      latitude: trip.destination?.latitude ?? Number.NaN,
      longitude: trip.destination?.longitude ?? Number.NaN,
    });
  }
  return found;
}

export function matchDestinations(
  destinations: readonly DestinationSuggestion[],
  query: string,
  limit = 5,
): DestinationSuggestion[] {
  const needle = fold(query.trim());
  if (needle.length === 0) return [];
  return destinations.filter((item) => fold(item.label).includes(needle)).slice(0, limit);
}

/** A remembered destination without coordinates still helps; it just needs geocoding later. */
export const hasCoordinates = (suggestion: DestinationSuggestion): boolean =>
  Number.isFinite(suggestion.latitude) && Number.isFinite(suggestion.longitude);
