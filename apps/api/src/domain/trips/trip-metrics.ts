import type { LocationSample, TripMetrics } from '@trip/shared';

export type MetricPoint = LocationSample;

export type RejectionReason = 'LOW_ACCURACY' | 'IMPLAUSIBLE_SPEED';

export interface MetricRejection {
  clientPointId: string;
  reason: RejectionReason;
}

export interface MetricOptions {
  maximumAccuracyM?: number;
  maximumPlausibleSpeedMps?: number;
  minimumMovementDistanceM?: number;
  stoppedDurationMs?: number;
  stopCount?: number;
}

const EARTH_RADIUS_METERS = 6_371_008.8;

export function haversineDistanceMeters(
  from: Pick<MetricPoint, 'latitude' | 'longitude'>,
  to: Pick<MetricPoint, 'latitude' | 'longitude'>,
): number {
  const radians = Math.PI / 180;
  const latitudeDelta = (to.latitude - from.latitude) * radians;
  const longitudeDelta = (to.longitude - from.longitude) * radians;
  const fromLatitude = from.latitude * radians;
  const toLatitude = to.latitude * radians;
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(haversine));
}

export function calculateTripMetrics(
  points: readonly MetricPoint[],
  options: MetricOptions = {},
): { metrics: TripMetrics; acceptedPoints: MetricPoint[]; rejectedPoints: MetricRejection[] } {
  const maximumAccuracyM = options.maximumAccuracyM ?? 50;
  const maximumPlausibleSpeedMps = options.maximumPlausibleSpeedMps ?? 60;
  const minimumMovementDistanceM = options.minimumMovementDistanceM ?? 10;
  const rejectedPoints: MetricRejection[] = [];
  const accurate = points.filter((item) => {
    if (item.accuracyM <= maximumAccuracyM) return true;
    rejectedPoints.push({ clientPointId: item.clientPointId, reason: 'LOW_ACCURACY' });
    return false;
  });
  accurate.sort((left, right) => Date.parse(left.recordedAt) - Date.parse(right.recordedAt));
  const acceptedPoints: MetricPoint[] = [];
  let distanceMeters = 0;
  let maximumSpeedMps = 0;

  for (const current of accurate) {
    const previous = acceptedPoints.at(-1);
    if (previous) {
      const elapsedSeconds =
        (Date.parse(current.recordedAt) - Date.parse(previous.recordedAt)) / 1_000;
      const segmentDistance = haversineDistanceMeters(previous, current);
      const derivedSpeed =
        elapsedSeconds > 0 ? segmentDistance / elapsedSeconds : Number.POSITIVE_INFINITY;
      if (derivedSpeed > maximumPlausibleSpeedMps) {
        rejectedPoints.push({ clientPointId: current.clientPointId, reason: 'IMPLAUSIBLE_SPEED' });
        continue;
      }
      const movementThreshold = Math.max(
        minimumMovementDistanceM,
        Math.min(maximumAccuracyM, previous.accuracyM + current.accuracyM),
      );
      if (segmentDistance >= movementThreshold) {
        distanceMeters += segmentDistance;
        const reportedSpeeds = [previous.speedMps, current.speedMps].filter(
          (speed): speed is number =>
            speed !== null && speed !== undefined && speed <= maximumPlausibleSpeedMps,
        );
        maximumSpeedMps = Math.max(maximumSpeedMps, derivedSpeed, ...reportedSpeeds);
      }
    }
    acceptedPoints.push(current);
  }

  const first = acceptedPoints[0];
  const last = acceptedPoints.at(-1);
  const totalDurationMs =
    first && last ? Math.max(0, Date.parse(last.recordedAt) - Date.parse(first.recordedAt)) : 0;
  const stoppedDurationMs = Math.min(options.stoppedDurationMs ?? 0, totalDurationMs);
  const movingDurationMs = totalDurationMs - stoppedDurationMs;
  const averageSpeedMps = movingDurationMs > 0 ? distanceMeters / (movingDurationMs / 1_000) : 0;

  return {
    metrics: {
      distanceMeters,
      totalDurationMs,
      movingDurationMs,
      stoppedDurationMs,
      averageSpeedMps,
      maximumSpeedMps,
      stopCount: options.stopCount ?? 0,
    },
    acceptedPoints,
    rejectedPoints,
  };
}
