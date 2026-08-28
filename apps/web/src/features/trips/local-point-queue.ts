import type { LocationSample } from '@trip/shared';

import { ApiError, type TripApi } from '../../infrastructure/api/trip-api-client.js';

interface QueuedPoint {
  tripId: string;
  sample: LocationSample;
}
export interface FlushResult {
  status: 'empty' | 'flushed' | 'offline' | 'conflict';
  acknowledged: number;
  pending: number;
}

function databaseError(error: DOMException | null): Error {
  return error ?? new Error('A fila local não pôde acessar o armazenamento do dispositivo.');
}

export class LocalPointQueue {
  constructor(private readonly databaseName = 'trip-point-queue') {}

  async enqueue(tripId: string, sample: LocationSample): Promise<void> {
    const db = await this.open();
    try {
      await this.transaction(db, 'readwrite', (store) =>
        store.put({ tripId, sample } satisfies QueuedPoint, sample.clientPointId),
      );
    } finally {
      db.close();
    }
  }

  async list(tripId: string): Promise<LocationSample[]> {
    const db = await this.open();
    try {
      const rows = await this.transaction<QueuedPoint[]>(db, 'readonly', (store) => store.getAll());
      return rows
        .filter((row) => row.tripId === tripId)
        .map((row) => row.sample)
        .sort(
          (a, b) =>
            a.recordedAt.localeCompare(b.recordedAt) ||
            a.clientPointId.localeCompare(b.clientPointId),
        );
    } finally {
      db.close();
    }
  }

  /** Drops everything queued for a trip that will never accept points again. */
  async discard(tripId: string): Promise<void> {
    await this.remove((await this.list(tripId)).map((sample) => sample.clientPointId));
  }

  async flush(tripId: string, api: TripApi, batchSize = 100): Promise<FlushResult> {
    const all = await this.list(tripId);
    const batch = all.slice(0, batchSize);
    if (batch.length === 0) return { status: 'empty', acknowledged: 0, pending: 0 };
    try {
      const response = await api.recordLocations(tripId, batch);
      const acknowledged = new Set([
        ...response.acceptedClientPointIds,
        ...response.rejectedClientPointIds,
      ]);
      await this.remove([...acknowledged]);
      return {
        status: 'flushed',
        acknowledged: acknowledged.size,
        pending: (await this.list(tripId)).length,
      };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) {
        return { status: 'offline', acknowledged: 0, pending: all.length };
      }
      await this.discardUnacceptable(tripId, batch, api);
      return { status: 'conflict', acknowledged: 0, pending: (await this.list(tripId)).length };
    }
  }

  /**
   * A 409 means the batch can never be accepted as sent, so keeping it would retry the
   * same head forever and strand every later point behind it. Drop exactly what the API
   * can no longer take: the whole trip when it is no longer active, otherwise every point
   * the trip already moved past.
   */
  private async discardUnacceptable(
    tripId: string,
    batch: LocationSample[],
    api: TripApi,
  ): Promise<void> {
    const active = await Promise.resolve()
      .then(() => api.getActiveTrip())
      .catch(() => null);
    if (!active || active.tripId !== tripId) {
      await this.remove((await this.list(tripId)).map((sample) => sample.clientPointId));
      return;
    }
    const lastPersisted = active.acceptedPoints.at(-1)?.recordedAt ?? active.startedAt;
    const frontier = Date.parse(lastPersisted);
    const superseded = batch.filter((sample) => Date.parse(sample.recordedAt) <= frontier);
    const head = batch[0];
    await this.remove(
      superseded.length > 0
        ? superseded.map((sample) => sample.clientPointId)
        : head
          ? [head.clientPointId]
          : [],
    );
  }

  private async remove(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = await this.open();
    try {
      await this.transaction(db, 'readwrite', (store) => {
        ids.forEach((id) => store.delete(id));
      });
    } finally {
      db.close();
    }
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('points');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(databaseError(request.error));
    });
  }

  private transaction<T = void>(
    db: IDBDatabase,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T> | void,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('points', mode);
      const request = run(transaction.objectStore('points'));
      let value: T;
      if (request)
        request.onsuccess = () => {
          value = request.result;
        };
      transaction.oncomplete = () => resolve(value);
      transaction.onerror = () => reject(databaseError(transaction.error));
      transaction.onabort = () => reject(databaseError(transaction.error));
    });
  }
}
