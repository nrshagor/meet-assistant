import pg from "pg";

const g = globalThis as unknown as { pool?: pg.Pool; schema?: Promise<void> };

export const pool = (g.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 }));
pool.on("error", (e) => console.error("database connection lost:", e.message));

const SCHEMA = `
select pg_advisory_xact_lock(727001);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  password_hash text not null,
  is_admin boolean not null default false,
  blocked boolean not null default false,
  created_at timestamptz not null default now()
);
-- Google sign-in: such an account may have no password.
alter table users alter column password_hash drop not null;
alter table users add column if not exists google_id text unique;
create table if not exists sessions (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create index if not exists sessions_user on sessions (user_id);
create table if not exists password_resets (
  token_hash text primary key,
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null
);
create table if not exists rate_events (
  key text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_events_key on rate_events (key, created_at);
create table if not exists settings (key text primary key, value text not null);

create table if not exists plans (
  id serial primary key,
  name text not null,
  description text not null default '',
  price int not null check (price >= 0),            -- whole taka
  minutes int not null check (minutes > 0),
  days int not null check (days > 0),
  active boolean not null default true
);
insert into plans (name, description, price, minutes, days)
  select * from (values
    ('Starter', 'One meeting a week', 299, 300, 30),
    ('Pro', 'Three or four meetings a week', 799, 900, 30),
    ('Business', 'Meetings every working day', 1999, 2700, 30)
  ) as seed where not exists (select 1 from plans);

create table if not exists coupons (
  id serial primary key,
  code text not null unique,                        -- always upper case
  kind text not null check (kind in ('percent','taka')),
  amount int not null check (amount > 0 and (kind = 'taka' or amount <= 100)),
  max_uses int check (max_uses > 0),                -- null = no limit
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Name, time and price are copied from the plan, so later plan edits never change an old order.
create table if not exists orders (
  id serial primary key,
  user_id uuid not null references users on delete cascade,
  plan_id int not null references plans,
  plan_name text not null,
  minutes int not null,
  days int not null,
  price int not null,
  discount int not null default 0,
  total int not null check (total >= 0),
  coupon_id int references coupons,
  method text not null,
  sender text not null default '',
  trx_id text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  note text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references users on delete set null
);
create unique index if not exists orders_trx on orders (method, trx_id) where status in ('pending','approved') and trx_id is not null;
create unique index if not exists orders_one_pending on orders (user_id) where status = 'pending';
create index if not exists orders_status on orders (status, created_at);

-- A block of meeting time. Time is taken from the block that expires first.
create table if not exists credits (
  id serial primary key,
  user_id uuid not null references users on delete cascade,
  source text not null check (source in ('free','order','admin')),
  name text not null,
  seconds_total int not null check (seconds_total > 0),
  seconds_used int not null default 0 check (seconds_used between 0 and seconds_total),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  order_id int unique references orders on delete set null
);
create index if not exists credits_user on credits (user_id, expires_at);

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
  -- null after completion means "keep": the owner has paid time
  expires_at timestamptz
);
alter table meetings add column if not exists user_id uuid references users on delete cascade;
-- The transcript is written after the summary, so its progress is tracked apart from status.
alter table meetings add column if not exists transcript jsonb;
alter table meetings add column if not exists transcript_state text not null default 'none'
  check (transcript_state in ('none','wanted','queued','working','done','failed'));
alter table meetings add column if not exists transcript_attempts int not null default 0;
create index if not exists meetings_transcript on meetings (transcript_state, created_at) where transcript_state in ('queued','working');
create index if not exists meetings_status on meetings (status, created_at);
create index if not exists meetings_expires on meetings (expires_at);
create index if not exists meetings_user on meetings (user_id, created_at);

-- Kept after the meeting itself is deleted, so usage history stays correct.
create table if not exists usage (
  id bigserial primary key,
  user_id uuid not null references users on delete cascade,
  credit_id int not null references credits on delete cascade,
  meeting_id uuid not null,
  seconds int not null check (seconds > 0),
  created_at timestamptz not null default now()
);
create index if not exists usage_meeting on usage (meeting_id);
create index if not exists usage_user on usage (user_id, created_at);

create table if not exists gemini_calls (
  id bigserial primary key,
  model text not null,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index if not exists gemini_calls_day on gemini_calls (model, created_at);
drop table if exists upload_log;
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

export type Db = pg.PoolClient;

export async function tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
  await ready();
  const db = await pool.connect();
  try {
    await db.query("begin");
    const result = await work(db);
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
