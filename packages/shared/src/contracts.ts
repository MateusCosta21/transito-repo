import { z } from 'zod';

/**
 * Request schemas stay strict — the API must reject a body it does not understand. Response
 * schemas deliberately do not: an installed mobile build cannot be updated in step with the
 * server, and a field added tomorrow must not make today's app reject the whole payload.
 * Unknown keys are dropped, not refused.
 */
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

export const tripMetricsSchema = z.object({
  distanceMeters: metersSchema,
  totalDurationMs: millisecondsSchema,
  movingDurationMs: millisecondsSchema,
  stoppedDurationMs: millisecondsSchema,
  averageSpeedMps: speedSchema,
  maximumSpeedMps: speedSchema,
  stopCount: z.number().int().nonnegative(),
});

export const TRIP_STOP_KINDS = ['STOP', 'PAUSE'] as const;

export const tripStopSchema = coordinatesSchema.extend({
  id: z.string().uuid(),
  sequence: z.number().int().nonnegative(),
  startedAt: timestampSchema,
  endedAt: timestampSchema,
  durationMs: millisecondsSchema,
  /** STOP is worth a marker on the map; PAUSE is a wait worth a line on the timeline. */
  kind: z.enum(TRIP_STOP_KINDS),
});

export const tripPointSchema = locationSampleSchema.extend({ id: z.string() });

export const tripSnapshotSchema = z.object({
  tripId: z.string().uuid(),
  status: tripStatusSchema,
  startedAt: timestampSchema,
  finishedAt: timestampSchema.nullable(),
  metrics: tripMetricsSchema,
  acceptedPoints: z.array(tripPointSchema),
});

export const recordLocationsResponseSchema = z.object({
  acceptedClientPointIds: z.array(z.string().uuid()),
  rejectedClientPointIds: z.array(z.string().uuid()),
  snapshot: tripSnapshotSchema,
});

export const MINIMUM_PASSWORD_LENGTH = 10;

export const credentialsSchema = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(MINIMUM_PASSWORD_LENGTH).max(200),
  })
  .strict();

export const registrationSchema = credentialsSchema
  .extend({ displayName: z.string().trim().min(1).max(100) })
  .strict();

export const accountSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string().min(1),
});

export const authenticatedSessionSchema = z.object({
  token: z.string().min(1),
  account: accountSchema,
});

export const vehicleProfileSchema = z
  .object({
    urbanKmPerLiter: z.number().finite().positive().max(100),
    highwayKmPerLiter: z.number().finite().positive().max(100),
    idleLitersPerHour: z.number().finite().nonnegative().max(20),
    fuelPricePerLiter: z.number().finite().nonnegative().max(100),
  })
  .strict();

export const fuelEstimateSchema = z.object({
  liters: z.number().finite().nonnegative(),
  cost: z.number().finite().nonnegative(),
  idleLiters: z.number().finite().nonnegative(),
  idleDurationMs: millisecondsSchema,
  fuelPricePerLiter: z.number().finite().nonnegative(),
});

export const tripSummarySchema = z.object({
  generator: z.literal('deterministic-v1'),
  content: z.string().min(1),
  /** Model-written note. Null when absent, which is not the same as an empty one. */
  narrative: z.string().min(1).nullable(),
  narrativeModel: z.string().min(1).nullable(),
});

export const tripDetailSchema = tripSnapshotSchema.extend({
  originLabel: z.string().nullable(),
  destination: destinationSchema.nullable(),
  stops: z.array(tripStopSchema),
  summary: tripSummarySchema.nullable(),
  // Null when the trip was finished before a vehicle profile existed, which is not the
  // same as a trip that burned nothing.
  fuel: fuelEstimateSchema.nullable(),
});

export const tripHistoryItemSchema = tripDetailSchema.pick({
  tripId: true,
  originLabel: true,
  destination: true,
  startedAt: true,
  finishedAt: true,
  metrics: true,
});

export const paginationQuerySchema = z
  .object({
    cursor: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const tripHistoryResponseSchema = z.object({
  items: z.array(tripHistoryItemSchema),
  nextCursor: z.string().nullable(),
});

export const errorCodeSchema = z.enum([
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'EMAIL_TAKEN',
  'LOCATION_INVALID',
  'LOCATION_BATCH_TOO_LARGE',
  'TRIP_STATE_CONFLICT',
  'TRIP_NOT_FOUND',
  'DEPENDENCY_UNAVAILABLE',
  'RATE_LIMITED',
  'VALIDATION_ERROR',
]);

export const errorResponseSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string().min(1),
    requestId: z.string().min(1),
    details: z.unknown().optional(),
  }),
});

export type Coordinates = z.infer<typeof coordinatesSchema>;
export type Destination = z.infer<typeof destinationSchema>;
export type LocationSample = z.infer<typeof locationSampleSchema>;
export type TrackingOptions = z.infer<typeof trackingOptionsSchema>;
export type StartTripRequest = z.infer<typeof startTripRequestSchema>;
export type RecordLocationsRequest = z.infer<typeof recordLocationsRequestSchema>;
export type TripMetrics = z.infer<typeof tripMetricsSchema>;
export type TripStop = z.infer<typeof tripStopSchema>;
export type Credentials = z.infer<typeof credentialsSchema>;
export type Registration = z.infer<typeof registrationSchema>;
export type Account = z.infer<typeof accountSchema>;
export type AuthenticatedSession = z.infer<typeof authenticatedSessionSchema>;
export type VehicleProfile = z.infer<typeof vehicleProfileSchema>;
export type FuelEstimate = z.infer<typeof fuelEstimateSchema>;
export type TripSnapshot = z.infer<typeof tripSnapshotSchema>;
export type TripDetail = z.infer<typeof tripDetailSchema>;
export type TripHistoryItem = z.infer<typeof tripHistoryItemSchema>;
export type TripHistoryResponse = z.infer<typeof tripHistoryResponseSchema>;
export type RecordLocationsResponse = z.infer<typeof recordLocationsResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
