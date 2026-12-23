import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { charge, expireUnpaidMeetings, getBalance, PAID, refund } from "../lib/billing.ts";
import { config } from "../lib/config.ts";
import { pool, query } from "../lib/db.ts";
import { UserError } from "../lib/errors.ts";
import { hours } from "../lib/format.ts";
import { prepareAudio } from "./audio.ts";
import { summarize } from "./gemini.ts";

// Run exactly one worker: it processes one meeting at a time, which also respects the per-minute limits.
if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is missing. Add it to .env and start again.");
  process.exit(1);
}

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { stopping = true; });

type Job = { id: string; user_id: string; language: string; people: string; attempts: number };
const uploadPath = (id: string) => path.join(config.uploadDir, id);

async function claim(): Promise<Job | undefined> {
  const { rows } = await query<Job>(
    `update meetings set status = 'processing', attempts = attempts + 1
     where id = (select id from meetings where status = 'queued' order by created_at limit 1 for update skip locked)
     returning id, user_id, language, people, attempts`);
  return rows[0];
}

// A paid user's summary is kept (no expiry); everything else gets the free deadline.
const finish = (id: string, status: "done" | "failed", values: { result?: unknown; error?: string }) => query(
  `update meetings m set status = $2, result = $3, error = $4, people = '',
     expires_at = case when $2 = 'done' and exists (
         select 1 from credits c where c.user_id = m.user_id and c.${PAID} and c.expires_at > now())
       then null else now() + make_interval(secs => $5) end
   where id = $1`,
  [id, status, values.result ? JSON.stringify(values.result) : null, values.error ?? null, config.keepHours * 3600]);

async function processJob(job: Job) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "meeting-"));
  try {
    const { duration, chunks } = await prepareAudio(uploadPath(job.id), dir, config.maxMinutes, config.chunkMinutes);
    await query("update meetings set duration_seconds = $2 where id = $1", [job.id, Math.round(duration)]);
    await getBalance(job.user_id); // gives this month's free time if it is due
    const seconds = Math.ceil(duration);
    const paid = await charge(job.user_id, job.id, seconds);
    if (!paid.ok) {
      throw new UserError(`This recording is ${hours(seconds)} long, but you have ${hours(paid.left)} left. Buy more time and upload it again.`);
    }
    await finish(job.id, "done", { result: await summarize(chunks, job.language, job.people) });
    console.log(`${job.id} done (${Math.round(duration / 60)} min of audio)`);
  } catch (e) {
    console.error(`${job.id} failed:`, (e as Error).message);
    await refund(job.user_id, job.id);
    await finish(job.id, "failed", {
      error: e instanceof UserError ? e.message : "Something went wrong while making the summary. Please upload again.",
    });
  } finally {
    // The recording is deleted whether or not the summary worked.
    await rm(uploadPath(job.id), { force: true });
    await rm(dir, { recursive: true, force: true });
  }
}

async function recover() {
  // Anything still "processing" at startup was cut off by a restart. Retry it, but not forever.
  await query("update meetings set status = 'queued' where status = 'processing' and attempts < 3");
  const { rows } = await query<{ id: string; user_id: string }>("select id, user_id from meetings where status = 'processing'");
  for (const { id, user_id } of rows) {
    await refund(user_id, id);
    await finish(id, "failed", { error: "This recording could not be processed." });
  }
}

async function cleanup() {
  await query("delete from meetings where expires_at < now()");
  await query("delete from meetings where status = 'uploading' and created_at < now() - interval '6 hours'");
  await expireUnpaidMeetings();
  await query("delete from rate_events where created_at < now() - interval '2 days'");
  await query("delete from sessions where expires_at < now()");
  await query("delete from password_resets where expires_at < now()");
  await query("delete from gemini_calls where created_at < now() - interval '90 days'");
  // Remove recordings that no longer belong to a waiting meeting.
  const { rows } = await query<{ id: string }>("select id from meetings where status in ('uploading','queued','processing')");
  const active = new Set(rows.map((r) => r.id));
  for (const name of await readdir(config.uploadDir)) {
    const info = await stat(uploadPath(name)).catch(() => null);
    if (info?.isFile() && !active.has(name) && Date.now() - info.mtimeMs > 60_000) await rm(uploadPath(name), { force: true });
  }
}

async function cleanupLoop() {
  while (!stopping) {
    await cleanup().catch((e) => console.error("cleanup:", e.message));
    for (let i = 0; i < 60 && !stopping; i++) await sleep(1000);
  }
}

await mkdir(config.uploadDir, { recursive: true });
for (;;) {
  try { await recover(); break; } catch (e) {
    console.error("waiting for database:", (e as Error).message);
    await sleep(3000);
  }
}
console.log(`worker ready, models: ${config.models.join(", ")}`);
const cleaning = cleanupLoop();
while (!stopping) {
  try {
    const job = await claim();
    if (job) await processJob(job); else await sleep(2000);
  } catch (e) {
    console.error("worker:", (e as Error).message);
    await sleep(5000);
  }
}
await cleaning;
await pool.end();
