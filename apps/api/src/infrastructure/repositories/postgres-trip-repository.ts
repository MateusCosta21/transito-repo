import type { LocationSample, TripMetrics } from '@trip/shared';
import pg from 'pg';

import type {
  CreateTripInput,
  HistoryPage,
  InsertLocationsResult,
  PersistedLocation,
  SaveFinalResultInput,
  TripDetailRecord,
  TripRecord,
  TripRepository,
} from '../../application/trips/trip-repository.js';

type Executor = pg.Pool | pg.PoolClient;
type TripRow = {
  trip_id: string;
  user_id: string;
  status: 'ACTIVE' | 'FINISHED';
  origin_label: string | null;
  destination_label: string | null;
  destination_latitude: number | null;
  destination_longitude: number | null;
  started_at: Date;
  finished_at: Date | null;
  distance_meters: number;
  total_duration_ms: string;
  moving_duration_ms: string;
  stopped_duration_ms: string;
  average_speed_mps: number;
  maximum_speed_mps: number;
  stop_count: number;
};

type LocationRow = {
  id: string;
  client_point_id: string;
  recorded_at: Date;
  latitude: number;
  longitude: number;
  speed_mps: number | null;
  accuracy_m: number;
  altitude_m: number | null;
};

const TRIP_COLUMNS = `
  t.id AS trip_id, t.user_id, t.status, t.origin_label, t.destination_label,
  ST_Y(t.destination::geometry) AS destination_latitude,
  ST_X(t.destination::geometry) AS destination_longitude,
  t.started_at, t.finished_at, t.distance_meters, t.total_duration_ms,
  t.moving_duration_ms, t.stopped_duration_ms, t.average_speed_mps,
  t.maximum_speed_mps, t.stop_count`;

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function metrics(row: TripRow): TripMetrics {
  return {
    distanceMeters: Number(row.distance_meters),
    totalDurationMs: Number(row.total_duration_ms),
    movingDurationMs: Number(row.moving_duration_ms),
    stoppedDurationMs: Number(row.stopped_duration_ms),
    averageSpeedMps: Number(row.average_speed_mps),
    maximumSpeedMps: Number(row.maximum_speed_mps),
    stopCount: Number(row.stop_count),
  };
}

function mapTrip(row: TripRow): TripRecord {
  const hasCoordinates = row.destination_latitude !== null && row.destination_longitude !== null;
  const destination =
    row.destination_label === null && !hasCoordinates
      ? null
      : {
          ...(row.destination_label ? { label: row.destination_label } : {}),
          ...(hasCoordinates
            ? {
                latitude: Number(row.destination_latitude),
                longitude: Number(row.destination_longitude),
              }
            : {}),
        };
  return {
    tripId: row.trip_id,
    userId: row.user_id,
    status: row.status,
    originLabel: row.origin_label,
    destination,
    startedAt: iso(row.started_at),
    finishedAt: row.finished_at ? iso(row.finished_at) : null,
    metrics: metrics(row),
  };
}

function samePoint(row: PersistedLocation, point: LocationSample): boolean {
  return (
    row.recordedAt === point.recordedAt &&
    Math.abs(row.latitude - point.latitude) < 1e-9 &&
    Math.abs(row.longitude - point.longitude) < 1e-9 &&
    row.accuracyM === point.accuracyM &&
    (row.speedMps ?? null) === (point.speedMps ?? null) &&
    (row.altitudeM ?? null) === (point.altitudeM ?? null)
  );
}

function mapLocation(row: LocationRow): PersistedLocation {
  return {
    id: row.id,
    clientPointId: row.client_point_id,
    recordedAt: iso(row.recorded_at),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracyM: Number(row.accuracy_m),
    speedMps: row.speed_mps === null ? null : Number(row.speed_mps),
    altitudeM: row.altitude_m === null ? null : Number(row.altitude_m),
  };
}

export class PostgresTripRepository implements TripRepository {
  private readonly pool: pg.Pool | undefined;

  constructor(private readonly executor: Executor) {
    this.pool = executor instanceof pg.Pool ? executor : undefined;
  }

  async transaction<T>(work: (repository: TripRepository) => Promise<T>): Promise<T> {
    if (!this.pool) return work(this);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(new PostgresTripRepository(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createTrip(input: CreateTripInput): Promise<TripRecord> {
    if (this.pool) {
      return this.transaction((repository) => repository.createTrip(input));
    }
    const result = await this.executor.query<TripRow>(
      `INSERT INTO trips
       (user_id, status, origin_label, destination_label, destination, started_at, start_location)
       VALUES ($1, 'ACTIVE', $2, $3,
         CASE WHEN $4::double precision IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($5, $4), 4326)::geography END,
         $6, ST_SetSRID(ST_MakePoint($7, $8), 4326)::geography)
       RETURNING id AS trip_id, user_id, status, origin_label, destination_label,
         ST_Y(destination::geometry) AS destination_latitude,
         ST_X(destination::geometry) AS destination_longitude,
         started_at, finished_at, distance_meters, total_duration_ms, moving_duration_ms,
         stopped_duration_ms, average_speed_mps, maximum_speed_mps, stop_count`,
      [
        input.userId,
        input.originLabel ?? null,
        input.destination?.label ?? null,
        input.destination?.latitude ?? null,
        input.destination?.longitude ?? null,
        input.startedAt,
        input.firstLocation.longitude,
        input.firstLocation.latitude,
      ],
    );
    const trip = result.rows[0];
    if (!trip) throw new Error('Trip insert did not return a row');
    if (input.acceptFirstLocation !== false) {
      await this.insertLocations(trip.trip_id, [input.firstLocation]);
    }
    return mapTrip(trip);
  }

  async findActiveByUserId(userId: string): Promise<TripRecord | null> {
    const result = await this.executor.query<TripRow>(
      `SELECT ${TRIP_COLUMNS} FROM trips t WHERE t.user_id = $1 AND t.status = 'ACTIVE'`,
      [userId],
    );
    return result.rows[0] ? mapTrip(result.rows[0]) : null;
  }

  async findById(tripId: string): Promise<TripRecord | null> {
    const result = await this.executor.query<TripRow>(
      `SELECT ${TRIP_COLUMNS} FROM trips t WHERE t.id = $1`,
      [tripId],
    );
    return result.rows[0] ? mapTrip(result.rows[0]) : null;
  }

  async lockById(tripId: string): Promise<TripRecord | null> {
    const result = await this.executor.query<TripRow>(
      `SELECT ${TRIP_COLUMNS} FROM trips t WHERE t.id = $1 FOR UPDATE`,
      [tripId],
    );
    return result.rows[0] ? mapTrip(result.rows[0]) : null;
  }

  async insertLocations(
    tripId: string,
    locations: readonly LocationSample[],
  ): Promise<InsertLocationsResult> {
    const result: InsertLocationsResult = {
      insertedClientPointIds: [],
      duplicateClientPointIds: [],
      divergentClientPointIds: [],
    };
    for (const point of locations) {
      const inserted = await this.executor.query(
        `INSERT INTO trip_locations
         (trip_id, client_point_id, recorded_at, position, speed_mps, accuracy_m, altitude_m)
         VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography, $6, $7, $8)
         ON CONFLICT (trip_id, client_point_id) DO NOTHING RETURNING id`,
        [
          tripId,
          point.clientPointId,
          point.recordedAt,
          point.longitude,
          point.latitude,
          point.speedMps ?? null,
          point.accuracyM,
          point.altitudeM ?? null,
        ],
      );
      if (inserted.rowCount === 1) {
        result.insertedClientPointIds.push(point.clientPointId);
        continue;
      }
      const existing = (await this.getLocationsByClientIds(tripId, [point.clientPointId]))[0];
      (existing && samePoint(existing, point)
        ? result.duplicateClientPointIds
        : result.divergentClientPointIds
      ).push(point.clientPointId);
    }
    return result;
  }

  private async getLocationsByClientIds(
    tripId: string,
    ids: readonly string[],
  ): Promise<PersistedLocation[]> {
    if (ids.length === 0) return [];
    const result = await this.executor.query<LocationRow>(
      `SELECT id::text, client_point_id, recorded_at,
         ST_Y(position::geometry) AS latitude, ST_X(position::geometry) AS longitude,
         speed_mps, accuracy_m, altitude_m
       FROM trip_locations WHERE trip_id = $1 AND client_point_id = ANY($2::uuid[])`,
      [tripId, ids],
    );
    return result.rows.map(mapLocation);
  }

  async getLocations(tripId: string): Promise<PersistedLocation[]> {
    const result = await this.executor.query<LocationRow>(
      `SELECT id::text, client_point_id, recorded_at,
         ST_Y(position::geometry) AS latitude, ST_X(position::geometry) AS longitude,
         speed_mps, accuracy_m, altitude_m
       FROM trip_locations WHERE trip_id = $1 ORDER BY recorded_at, id`,
      [tripId],
    );
    return result.rows.map(mapLocation);
  }

  async saveFinalResult(tripId: string, input: SaveFinalResultInput): Promise<void> {
    if (this.pool) {
      await this.transaction((repository) => repository.saveFinalResult(tripId, input));
      return;
    }
    await this.executor.query('DELETE FROM trip_stops WHERE trip_id = $1', [tripId]);
    for (const stop of input.stops) {
      await this.executor.query(
        `INSERT INTO trip_stops (trip_id, sequence, started_at, ended_at, duration_ms, position)
         VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($6, $7), 4326)::geography)`,
        [
          tripId,
          stop.sequence,
          stop.startedAt,
          stop.endedAt,
          stop.durationMs,
          stop.longitude,
          stop.latitude,
        ],
      );
    }
    await this.executor.query(
      `INSERT INTO trip_summaries (trip_id, generator, content) VALUES ($1, $2, $3)
       ON CONFLICT (trip_id) DO UPDATE SET generator = EXCLUDED.generator, content = EXCLUDED.content`,
      [tripId, input.summary.generator, input.summary.content],
    );
    const { metrics: value } = input;
    await this.executor.query(
      `UPDATE trips SET status = 'FINISHED', finished_at = $2,
         end_location = ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography,
         distance_meters = $5, total_duration_ms = $6, moving_duration_ms = $7,
         stopped_duration_ms = $8, average_speed_mps = $9, maximum_speed_mps = $10,
         stop_count = $11, updated_at = now() WHERE id = $1`,
      [
        tripId,
        input.finishedAt,
        input.endLocation.longitude,
        input.endLocation.latitude,
        value.distanceMeters,
        value.totalDurationMs,
        value.movingDurationMs,
        value.stoppedDurationMs,
        value.averageSpeedMps,
        value.maximumSpeedMps,
        value.stopCount,
      ],
    );
  }

  async listFinished(
    userId: string,
    options: { limit: number; cursor?: string | undefined },
  ): Promise<HistoryPage> {
    let cursor: { startedAt: string; id: string } | undefined;
    if (options.cursor)
      cursor = JSON.parse(
        Buffer.from(options.cursor, 'base64url').toString('utf8'),
      ) as typeof cursor;
    const result = await this.executor.query<TripRow>(
      `SELECT ${TRIP_COLUMNS} FROM trips t
       WHERE t.user_id = $1 AND t.status = 'FINISHED'
         AND ($2::timestamptz IS NULL OR (t.started_at, t.id) < ($2, $3::uuid))
       ORDER BY t.started_at DESC, t.id DESC LIMIT $4`,
      [userId, cursor?.startedAt ?? null, cursor?.id ?? null, options.limit + 1],
    );
    const hasNext = result.rows.length > options.limit;
    const rows = result.rows.slice(0, options.limit);
    const last = rows.at(-1);
    return {
      items: rows.map(mapTrip),
      nextCursor:
        hasNext && last
          ? Buffer.from(
              JSON.stringify({ startedAt: iso(last.started_at), id: last.trip_id }),
            ).toString('base64url')
          : null,
    };
  }

  async getDetail(tripId: string): Promise<TripDetailRecord | null> {
    const trip = await this.findById(tripId);
    if (!trip) return null;
    const [points, stopsResult, summaryResult] = await Promise.all([
      this.getLocations(tripId),
      this.executor.query<{
        id: string;
        sequence: number;
        started_at: Date;
        ended_at: Date;
        duration_ms: string;
        latitude: number;
        longitude: number;
      }>(
        `SELECT id, sequence, started_at, ended_at, duration_ms,
           ST_Y(position::geometry) AS latitude, ST_X(position::geometry) AS longitude
         FROM trip_stops WHERE trip_id = $1 ORDER BY sequence`,
        [tripId],
      ),
      this.executor.query<{ generator: 'deterministic-v1'; content: string }>(
        'SELECT generator, content FROM trip_summaries WHERE trip_id = $1',
        [tripId],
      ),
    ]);
    return {
      ...trip,
      points,
      stops: stopsResult.rows.map((row) => ({
        id: row.id,
        sequence: row.sequence,
        startedAt: iso(row.started_at),
        endedAt: iso(row.ended_at),
        durationMs: Number(row.duration_ms),
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
      })),
      summary: summaryResult.rows[0] ?? null,
    };
  }
}
