import { haversineDistanceMeters, type MetricPoint } from './trip-metrics.js';

export type SegmentKind = 'idle' | 'urban' | 'highway';

export interface Segment {
  elapsedMs: number;
  distanceMeters: number;
  speedMps: number;
  kind: SegmentKind;
}

export interface SegmentThresholds {
  /** At or below this speed the vehicle is not covering ground. */
  idleSpeedMps: number;
  /** From this speed upward the stretch counts as highway driving. */
  highwaySpeedMps: number;
}

export const DEFAULT_SEGMENT_THRESHOLDS: SegmentThresholds = {
  idleSpeedMps: 1.5,
  highwaySpeedMps: 16.667,
};

/**
 * Splits a track into the stretches between consecutive points and labels each by its own
 * speed. One definition serves both the fuel estimate and the stopped-time metric, so the
 * summary can never claim a different amount of idling than the litres were charged for.
 */
export function classifySegments(
  points: readonly MetricPoint[],
  thresholds: SegmentThresholds = DEFAULT_SEGMENT_THRESHOLDS,
): Segment[] {
  const ordered = [...points].sort(
    (left, right) => Date.parse(left.recordedAt) - Date.parse(right.recordedAt),
  );
  const segments: Segment[] = [];
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1];
    const current = ordered[index];
    if (!previous || !current) continue;
    const elapsedMs = Date.parse(current.recordedAt) - Date.parse(previous.recordedAt);
    if (elapsedMs <= 0) continue;
    const distanceMeters = haversineDistanceMeters(previous, current);
    const speedMps = distanceMeters / (elapsedMs / 1_000);
    segments.push({
      elapsedMs,
      distanceMeters,
      speedMps,
      kind:
        speedMps <= thresholds.idleSpeedMps
          ? 'idle'
          : speedMps >= thresholds.highwaySpeedMps
            ? 'highway'
            : 'urban',
    });
  }
  return segments;
}

/**
 * Time the vehicle spent not moving, however briefly. Deliberately unrelated to the stop
 * detector: a stop is a place worth marking on the map, while this is a duration — a
 * minute at a red light is idle time and is not a stop.
 */
export function idleDurationMs(segments: readonly Segment[]): number {
  return segments.reduce(
    (total, segment) => (segment.kind === 'idle' ? total + segment.elapsedMs : total),
    0,
  );
}
