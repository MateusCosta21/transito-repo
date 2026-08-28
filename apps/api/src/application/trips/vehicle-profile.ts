import type { VehicleProfile } from '@trip/shared';

import type { TripRepository } from './trip-repository.js';

/**
 * The consumption figures and the pump price are the only inputs to the fuel estimate that
 * no sensor can supply, so they are stored per user rather than sent with each trip: the
 * estimate has to be reproducible on the server, and it has to survive a reinstall.
 */
export class VehicleProfileService {
  constructor(private readonly repository: TripRepository) {}

  read(userId: string): Promise<VehicleProfile | null> {
    return this.repository.getVehicleProfile(userId);
  }

  async save(userId: string, profile: VehicleProfile): Promise<VehicleProfile> {
    await this.repository.saveVehicleProfile(userId, profile);
    return profile;
  }
}
