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
      const status = error instanceof ApiError && error.status === 409 ? 'conflict' : 'offline';
      return { status, acknowledged: 0, pending: all.length };
    }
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
