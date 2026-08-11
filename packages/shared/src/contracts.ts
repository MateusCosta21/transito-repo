import { z } from 'zod';

export const TRIP_STATUSES = ['ACTIVE', 'FINISHED'] as const;
export const tripStatusSchema = z.enum(TRIP_STATUSES);

export const LOCATION_BATCH_LIMIT = 100;
export const GPS_MAX_ACCURACY_METERS = 50;

const timestampSchema = z.string().datetime({ offset: true });
const metersSchema = z.number().finite().nonnegative();
const millisecondsSchema = z.number().int().nonnegative();
const speedSchema = z.number().finite().nonnegative();

export const coordinatesSchema = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  })
  .strict();

const measuredLocationSchema = coordinatesSchema
  .extend({
    clientPointId: z.string().uuid(),
    recordedAt: timestampSchema,
    accuracyM: z.number().finite().positive(),
    speedMps: speedSchema.nullable().optional(),
    altitudeM: z.number().finite().nullable().optional(),
  })
  .strict();

export const initialLocationSampleSchema = measuredLocationSchema;
export const locationSampleSchema = measuredLocationSchema.extend({
  accuracyM: z.number().finite().positive().max(GPS_MAX_ACCURACY_METERS),
});

export const trackingOptionsSchema = z
  .object({
    intervalMs: z.number().int().positive(),
    minimumDistanceM: metersSchema,
    maximumAccuracyM: z.number().finite().positive(),
    timeoutMs: z.number().int().positive(),
  })
  .strict();

export const destinationSchema = z
  .object({
    label: z.string().trim().min(1).max(160).optional(),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
  })
  .strict()
  .superRefine((destination, context) => {
    const hasLabel = destination.label !== undefined;
    const hasLatitude = destination.latitude !== undefined;
    const hasLongitude = destination.longitude !== undefined;
    if (!hasLabel && !hasLatitude && !hasLongitude) {
      context.addIssue({ code: 'custom', message: 'Informe um destino.' });
    }
    if (hasLatitude !== hasLongitude) {
      context.addIssue({
        code: 'custom',
        message: 'Latitude e longitude do destino devem ser informadas juntas.',
      });
    }
  });

export const startTripRequestSchema = z
  .object({
    originLabel: z.string().trim().min(1).max(160).optional(),
    destination: destinationSchema.optional(),
    firstLocation: initialLocationSampleSchema,
  })
  .strict();

export const recordLocationsRequestSchema = z
  .object({
    locations: z.array(locationSampleSchema).min(1).max(LOCATION_BATCH_LIMIT),
  })
  .strict();

export const tripMetricsSchema = z
  .object({
    distanceMeters: metersSchema,
    totalDurationMs: millisecondsSchema,
    movingDurationMs: millisecondsSchema,
    stoppedDurationMs: millisecondsSchema,
    averageSpeedMps: speedSchema,
    maximumSpeedMps: speedSchema,
    stopCount: z.number().int().nonnegative(),
  })
  .strict();

export const tripStopSchema = coordinatesSchema
  .extend({
    id: z.string().uuid(),
    sequence: z.number().int().nonnegative(),
    startedAt: timestampSchema,
    endedAt: timestampSchema,
    durationMs: millisecondsSchema,
  })
  .strict();

export const tripPointSchema = locationSampleSchema.extend({ id: z.string() }).strict();

export const tripSnapshotSchema = z
  .object({
    tripId: z.string().uuid(),
    status: tripStatusSchema,
    startedAt: timestampSchema,
    finishedAt: timestampSchema.nullable(),
    metrics: tripMetricsSchema,
    acceptedPoints: z.array(tripPointSchema),
  })
  .strict();

export const recordLocationsResponseSchema = z
  .object({
    acceptedClientPointIds: z.array(z.string().uuid()),
    rejectedClientPointIds: z.array(z.string().uuid()),
    snapshot: tripSnapshotSchema,
  })
  .strict();

export const tripSummarySchema = z
  .object({
    generator: z.literal('deterministic-v1'),
    content: z.string().min(1),
  })
  .strict();

export const tripDetailSchema = tripSnapshotSchema
  .extend({
    originLabel: z.string().nullable(),
    destination: destinationSchema.nullable(),
    stops: z.array(tripStopSchema),
    summary: tripSummarySchema.nullable(),
  })
  .strict();

export const tripHistoryItemSchema = tripDetailSchema
  .pick({
    tripId: true,
    originLabel: true,
    destination: true,
    startedAt: true,
    finishedAt: true,
    metrics: true,
  })
  .strict();

export const paginationQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const tripHistoryResponseSchema = z
  .object({
    items: z.array(tripHistoryItemSchema),
    nextCursor: z.string().nullable(),
  })
  .strict();

export const errorCodeSchema = z.enum([
  'LOCATION_INVALID',
  'LOCATION_BATCH_TOO_LARGE',
  'TRIP_STATE_CONFLICT',
  'TRIP_NOT_FOUND',
  'DEPENDENCY_UNAVAILABLE',
  'RATE_LIMITED',
  'VALIDATION_ERROR',
]);

export const errorResponseSchema = z
  .object({
    error: z
      .object({
        code: errorCodeSchema,
        message: z.string().min(1),
        requestId: z.string().min(1),
        details: z.unknown().optional(),
      })
      .strict(),
  })
  .strict();

export type Coordinates = z.infer<typeof coordinatesSchema>;
export type Destination = z.infer<typeof destinationSchema>;
export type LocationSample = z.infer<typeof locationSampleSchema>;
export type TrackingOptions = z.infer<typeof trackingOptionsSchema>;
export type StartTripRequest = z.infer<typeof startTripRequestSchema>;
export type RecordLocationsRequest = z.infer<typeof recordLocationsRequestSchema>;
export type TripMetrics = z.infer<typeof tripMetricsSchema>;
export type TripStop = z.infer<typeof tripStopSchema>;
export type TripSnapshot = z.infer<typeof tripSnapshotSchema>;
export type TripDetail = z.infer<typeof tripDetailSchema>;
export type TripHistoryItem = z.infer<typeof tripHistoryItemSchema>;
export type TripHistoryResponse = z.infer<typeof tripHistoryResponseSchema>;
export type RecordLocationsResponse = z.infer<typeof recordLocationsResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
