// Keeps the SaaS store in PostgreSQL when DATABASE_URL is set.
// Reads come from memory, so only ONE server process may use the database.
import pg from 'pg';

let pool: pg.Pool | null = null;
let cache: string | null = null;
let queue: Promise<void> = Promise.resolve();
let flushScheduled = false;
let retry: NodeJS.Timeout | null = null;

export async function initSaasDb(seedFromFile: () => unknown): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log('Data store: JSON file (DATABASE_URL not set)');
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: url, max: 3, connectionTimeoutMillis: 5000 });
    pool.on('error', (err) => console.error('PostgreSQL connection error:', err.message));
    await pool.query(`CREATE TABLE IF NOT EXISTS saas_store (
      id int PRIMARY KEY CHECK (id = 1),
      data json NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now())`);
    const found = await pool.query('SELECT data::text AS data FROM saas_store WHERE id = 1');
    if (found.rows.length) {
      cache = found.rows[0].data;
    } else {
      const seed = JSON.stringify(seedFromFile());
      await pool.query('INSERT INTO saas_store (id, data) VALUES (1, $1)', [seed]);
      cache = seed;
      console.log('Data store: copied saas-store.json into PostgreSQL');
    }
    console.log('Data store: PostgreSQL');
  } catch (err) {
    console.warn('[AI Studio] PostgreSQL not connected — falling back to JSON file store:', (err as Error).message);
    await pool?.end().catch(() => {});
    pool = null;
    cache = null;
  }
}

export function readSaasDb<T>(): T | null {
  return cache === null ? null : (JSON.parse(cache) as T);
}

export function writeSaasDb(store: unknown): void {
  if (cache === null) return;
  cache = JSON.stringify(store);
  scheduleFlush();
}

function scheduleFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;
  queue = queue.then(async () => {
    flushScheduled = false;
    const activePool = pool;
    const snapshot = cache;
    if (!activePool || snapshot === null) return;
    try {
      await activePool.query('UPDATE saas_store SET data = $1, updated_at = now() WHERE id = 1', [snapshot]);
    } catch (err) {
      console.error('Could not save to PostgreSQL, retrying:', (err as Error).message);
      if (!retry) retry = setTimeout(() => { retry = null; scheduleFlush(); }, 5000);
    }
  });
}
