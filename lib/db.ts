import pg from "pg";

const g = globalThis as unknown as { pool?: pg.Pool; schema?: Promise<void> };

export const pool = (g.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }));
pool.on("error", (e) => console.error("database connection lost:", e.message));

const SCHEMA = `
select pg_advisory_xact_lock(727001);
create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'uploading'
    check (status in ('uploading','queued','processing','done','failed')),
  file_name text not null,
  language text not null,
  people text not null default '',
  duration_seconds int,
  attempts int not null default 0,
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  -- null after completion means "keep": this is what paid plans will use
  expires_at timestamptz
);
create index if not exists meetings_status on meetings (status, created_at);
create index if not exists meetings_expires on meetings (expires_at);
create table if not exists gemini_calls (
  id bigserial primary key,
  model text not null,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index if not exists gemini_calls_day on gemini_calls (model, created_at);
create table if not exists upload_log (
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists upload_log_ip on upload_log (ip_hash, created_at);
`;

/** Creates the tables once per process. Safe when app and worker start together. */
export function ready(): Promise<void> {
  return (g.schema ??= pool.query(`begin; ${SCHEMA} commit;`).then(() => {}, (e) => {
    g.schema = undefined;
    throw e;
  }));
}

export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  await ready();
  return pool.query<T>(sql, params);
}
