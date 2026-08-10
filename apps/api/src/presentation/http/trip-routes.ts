import { startTripRequestSchema } from '@trip/shared';
import type { FastifyInstance } from 'fastify';

import { GetActiveTripService, StartTripService, TripOperationError } from '../../application/trips/start-trip.js';
import type { TripRepository } from '../../application/trips/trip-repository.js';

export function registerTripRoutes(app: FastifyInstance, repository: TripRepository): void {
  const startTrip = new StartTripService(repository);
  const getActiveTrip = new GetActiveTripService(repository);

  app.post('/api/v1/trips', async (request, reply) => {
    const parsed = startTripRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new TripOperationError(400, 'LOCATION_INVALID', 'A localização inicial é inválida.');
    }
    return reply.status(201).send(await startTrip.execute(parsed.data));
  });

  app.get('/api/v1/trips/active', async (_request, reply) => {
    const trip = await getActiveTrip.execute();
    return trip ? reply.status(200).send(trip) : reply.status(204).send();
  });
}
