import pg from 'pg';

export interface Database {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string): Promise<pg.QueryResult<T>>;
  end(): Promise<void>;
}

export function createDatabase(databaseUrl: string): Database {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
}
