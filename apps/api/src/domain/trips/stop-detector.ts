import { haversineDistanceMeters, type MetricPoint } from './trip-metrics.js';

export interface StopDetectionConfig {
  minimumDurationMs: number;
  radiusMeters: number;
  maximumSpeedMps: number;
}

export interface DetectedStop {
  sequence: number;
  startedAt: string;
  endedAt: string;
  durationMs: number;
  latitude: number;
  longitude: number;
}

export interface StopDetector {
  detect(points: readonly MetricPoint[]): DetectedStop[];
}

interface Candidate {
  points: MetricPoint[];
  latitude: number;
  longitude: number;
}

export class RadiusDurationStopDetector implements StopDetector {
  constructor(private readonly config: StopDetectionConfig) {}

  detect(points: readonly MetricPoint[]): DetectedStop[] {
    const ordered = [...points].sort(
      (left, right) => Date.parse(left.recordedAt) - Date.parse(right.recordedAt),
    );
    const stops: DetectedStop[] = [];
    let candidate: Candidate | undefined;

    const closeCandidate = (): void => {
      if (!candidate) return;
      const first = candidate.points[0];
      const last = candidate.points.at(-1);
      if (!first || !last) return;
      const durationMs = Date.parse(last.recordedAt) - Date.parse(first.recordedAt);
      if (durationMs >= this.config.minimumDurationMs) {
        stops.push({
          sequence: stops.length,
          startedAt: first.recordedAt,
          endedAt: last.recordedAt,
          durationMs,
          latitude: Number(candidate.latitude.toFixed(12)),
          longitude: Number(candidate.longitude.toFixed(12)),
        });
      }
      candidate = undefined;
    };

    for (const current of ordered) {
      if (!candidate) {
        if ((current.speedMps ?? 0) <= this.config.maximumSpeedMps) {
          candidate = {
            points: [current],
            latitude: current.latitude,
            longitude: current.longitude,
          };
        }
        continue;
      }

      const previous = candidate.points.at(-1);
      const elapsedSeconds = previous
        ? (Date.parse(current.recordedAt) - Date.parse(previous.recordedAt)) / 1_000
        : 0;
      const derivedSpeed =
        previous && elapsedSeconds > 0
          ? haversineDistanceMeters(previous, current) / elapsedSeconds
          : 0;
      const speed = current.speedMps ?? derivedSpeed;
      const distanceFromCenter = haversineDistanceMeters(candidate, current);
      if (speed > this.config.maximumSpeedMps || distanceFromCenter > this.config.radiusMeters) {
        closeCandidate();
        continue;
      }

      candidate.points.push(current);
      const count = candidate.points.length;
      candidate.latitude += (current.latitude - candidate.latitude) / count;
      candidate.longitude += (current.longitude - candidate.longitude) / count;
    }
    closeCandidate();
    return stops;
  }
}
