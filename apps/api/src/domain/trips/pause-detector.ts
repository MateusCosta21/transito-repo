import { classifySegments, type SegmentThresholds } from './segments.js';
import type { MetricPoint } from './trip-metrics.js';

export interface DetectedPause {
  startedAt: string;
  endedAt: string;
  durationMs: number;
  latitude: number;
  longitude: number;
}

/**
 * Below this a pause is indistinguishable from the vehicle easing off, and listing it would
 * bury the waits that actually cost time.
 */
export const MINIMUM_PAUSE_MS = 45_000;

/**
 * Finds the moments the vehicle stood still, however briefly. Distinct from the stop
 * detector, which looks for a place worth marking on the map and needs three minutes to
 * call one: city driving is made of forty-second waits, and a timeline that only knows
 * departure and arrival says nothing about the drive that happened in between.
 *
 * Derived from the same segments as the idle time and the fuel estimate, so a pause shown
 * here is a pause already counted there.
 */
export function detectPauses(
  points: readonly MetricPoint[],
  minimumMs: number = MINIMUM_PAUSE_MS,
  thresholds?: SegmentThresholds,
): DetectedPause[] {
  const ordered = [...points].sort(
    (left, right) => Date.parse(left.recordedAt) - Date.parse(right.recordedAt),
  );
  const segments = classifySegments(ordered, thresholds);
  const pauses: DetectedPause[] = [];
  let runStart: number | null = null;

  segments.forEach((segment, index) => {
    // Segment `index` runs from point `index` to point `index + 1`.
    if (segment.kind === 'idle') {
      if (runStart === null) runStart = index;
      return;
    }
    if (runStart !== null) {
      close(runStart, index);
      runStart = null;
    }
  });
  if (runStart !== null) close(runStart, segments.length);

  function close(fromSegment: number, toSegment: number): void {
    const first = ordered[fromSegment];
    const last = ordered[toSegment];
    if (!first || !last) return;
    const durationMs = Date.parse(last.recordedAt) - Date.parse(first.recordedAt);
    if (durationMs < minimumMs) return;
    pauses.push({
      startedAt: first.recordedAt,
      endedAt: last.recordedAt,
      durationMs,
      // The position barely moves across a pause; the opening point names the place.
      latitude: Number(first.latitude.toFixed(12)),
      longitude: Number(first.longitude.toFixed(12)),
    });
  }

  return pauses;
}
