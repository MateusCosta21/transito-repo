import {
  LOCATION_BATCH_LIMIT,
  paginationQuerySchema,
  vehicleProfileSchema,
  recordLocationsRequestSchema,
  startTripRequestSchema,
} from '@trip/shared';
import type { FastifyInstance } from 'fastify';

import {
  GetActiveTripService,
  StartTripService,
  TripOperationError,
} from '../../application/trips/start-trip.js';
import { RecordLocationsService } from '../../application/trips/record-locations.js';
import { FinishTripService } from '../../application/trips/finish-trip.js';
import { DeterministicTripSummaryGenerator } from '../../application/trips/trip-summary-generator.js';
import { disabledNarrator, type TripNarrator } from '../../infrastructure/ai/index.js';
import { CancelTripService } from '../../application/trips/cancel-trip.js';
import { VehicleProfileService } from '../../application/trips/vehicle-profile.js';
import { GetTripDetailService, ListTripsService } from '../../application/trips/read-trips.js';
import type { TripRepository } from '../../application/trips/trip-repository.js';
import { accountId, requireAccount } from './authentication.js';

export function registerTripRoutes(
  app: FastifyInstance,
  repository: TripRepository,
  narrator: TripNarrator = disabledNarrator,
): void {
  // Every route below reads or writes one account's data, so the guard is attached once
  // here rather than remembered per handler.
  const guarded = { preHandler: requireAccount };
  const startTrip = new StartTripService(repository);
  const getActiveTrip = new GetActiveTripService(repository);
  const recordLocations = new RecordLocationsService(repository);
  const finishTrip = new FinishTripService(
    repository,
    new DeterministicTripSummaryGenerator(),
    narrator,
  );
  const cancelTrip = new CancelTripService(repository);
  const vehicleProfile = new VehicleProfileService(repository);
  const listTrips = new ListTripsService(repository);
  const getTripDetail = new GetTripDetailService(repository);

  app.post('/api/v1/trips', guarded, async (request, reply) => {
    const parsed = startTripRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new TripOperationError(400, 'LOCATION_INVALID', 'A localização inicial é inválida.');
    }
    return reply.status(201).send(await startTrip.execute(accountId(request), parsed.data));
  });

  app.get('/api/v1/trips/active', guarded, async (request, reply) => {
    const trip = await getActiveTrip.execute(accountId(request));
    return trip ? reply.status(200).send(trip) : reply.status(204).send();
  });

  app.get('/api/v1/trips', guarded, async (request, reply) => {
    const parsed = paginationQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      throw new TripOperationError(400, 'VALIDATION_ERROR', 'A paginação é inválida.');
    }
    return reply.status(200).send(await listTrips.execute(accountId(request), parsed.data));
  });

  app.get<{ Params: { id: string } }>('/api/v1/trips/:id', guarded, async (request, reply) => {
    return reply
      .status(200)
      .send(await getTripDetail.execute(accountId(request), request.params.id));
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/trips/:id/locations',
    guarded,
    async (request, reply) => {
      const raw = request.body as { locations?: unknown[] } | null;
      if (Array.isArray(raw?.locations) && raw.locations.length > LOCATION_BATCH_LIMIT) {
        throw new TripOperationError(
          413,
          'LOCATION_BATCH_TOO_LARGE',
          'O lote excede o limite de pontos.',
        );
      }
      const parsed = recordLocationsRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const [collection, index, field] = issue.path;
          if (collection !== 'locations' || typeof index !== 'number' || field !== 'accuracyM')
            continue;
          const candidate = raw?.locations?.[index] as { clientPointId?: unknown } | undefined;
          if (typeof candidate?.clientPointId !== 'string') continue;
          request.log.info(
            {
              tripId: request.params.id,
              clientPointId: candidate.clientPointId,
              event: 'location_rejected',
              reason: 'LOW_ACCURACY',
            },
            'location rejected',
          );
        }
        throw new TripOperationError(
          400,
          'LOCATION_INVALID',
          'O lote contém localização inválida.',
        );
      }
      const result = await recordLocations.execute(
        accountId(request),
        request.params.id,
        parsed.data.locations,
      );
      for (const rejection of result.rejectedPoints) {
        request.log.info(
          {
            tripId: request.params.id,
            clientPointId: rejection.clientPointId,
            event: 'location_rejected',
            reason: rejection.reason,
          },
          'location rejected',
        );
      }
      return reply.status(200).send({
        acceptedClientPointIds: result.acceptedClientPointIds,
        rejectedClientPointIds: result.rejectedClientPointIds,
        snapshot: result.snapshot,
      });
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/v1/trips/:id/finish',
    guarded,
    async (request, reply) => {
      return reply
        .status(200)
        .send(await finishTrip.execute(accountId(request), request.params.id));
    },
  );

  app.get('/api/v1/vehicle-profile', guarded, async (request, reply) => {
    const profile = await vehicleProfile.read(accountId(request));
    return profile ? reply.status(200).send(profile) : reply.status(204).send();
  });

  app.put('/api/v1/vehicle-profile', guarded, async (request, reply) => {
    const parsed = vehicleProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new TripOperationError(400, 'VALIDATION_ERROR', 'O perfil do veículo é inválido.');
    }
    return reply.status(200).send(await vehicleProfile.save(accountId(request), parsed.data));
  });

  app.post<{ Params: { id: string } }>(
    '/api/v1/trips/:id/cancel',
    guarded,
    async (request, reply) => {
      await cancelTrip.execute(accountId(request), request.params.id);
      return reply.status(204).send();
    },
  );
}
