import { copyFile, mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { charge, expireUnpaidMeetings, getBalance, PAID, refund } from "../lib/billing.ts";
import { config } from "../lib/config.ts";
import { pool, query } from "../lib/db.ts";
import { UserError } from "../lib/errors.ts";
import { hours } from "../lib/format.ts";
import type { Line, MeetingResult } from "../lib/types.ts";
import { prepareAudio } from "./audio.ts";
import { summarize, transcribe } from "./gemini.ts";

// Run exactly one worker: it makes one summary and one transcript at a time, which also respects the per-minute limits.
if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is missing. Add it to .env and start again.");
  process.exit(1);
}

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { stopping = true; });

type Job = { id: string; user_id: string; language: string; people: string; attempts: number; transcript_state: string };
const uploadPath = (id: string) => path.join(config.uploadDir, id);

async function claim(): Promise<Job | undefined> {
  const { rows } = await query<Job>(
    `update meetings set status = 'processing', attempts = attempts + 1
     where id = (select id from meetings where status = 'queued' order by created_at limit 1 for update skip locked)
     returning id, user_id, language, people, attempts, transcript_state`);
  return rows[0];
}

// A paid user's summary is kept (no expiry); everything else gets the free deadline.
const finish = (id: string, status: "done" | "failed", values: { result?: unknown; error?: string }) => query(
  `update meetings m set status = $2, result = $3, error = $4,
     transcript_state = case when transcript_state = 'wanted' then case when $2 = 'done' then 'queued' else 'none' end else transcript_state end,
     people = case when transcript_state = 'wanted' and $2 = 'done' then people else '' end,
     expires_at = case when $2 = 'done' and exists (
         select 1 from credits c where c.user_id = m.user_id and c.${PAID} and c.expires_at > now())
       then null else now() + make_interval(secs => $5) end
   where id = $1`,
  [id, status, values.result ? JSON.stringify(values.result) : null, values.error ?? null, config.keepHours * 3600]);

async function processJob(job: Job) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "meeting-"));
  let keepAudio = false;
  try {
    const { duration, mp3, chunks } = await prepareAudio(uploadPath(job.id), dir, config.maxMinutes, config.chunkMinutes);
    await query("update meetings set duration_seconds = $2 where id = $1", [job.id, Math.round(duration)]);
    await getBalance(job.user_id); // gives this month's free time if it is due
    const seconds = Math.ceil(duration);
    const paid = await charge(job.user_id, job.id, seconds);
    if (!paid.ok) {
      throw new UserError(`This recording is ${hours(seconds)} long, but you have ${hours(paid.left)} left. Buy more time and upload it again.`);
    }
    const result = await summarize(chunks, job.language, job.people);
    if (job.transcript_state === "wanted") {
      // The transcript needs only the small copy, so the original goes away now.
      await copyFile(mp3, uploadPath(job.id));
      keepAudio = true;
    }
    await finish(job.id, "done", { result });
    console.log(`${job.id} done (${Math.round(duration / 60)} min of audio)`);
  } catch (e) {
    console.error(`${job.id} failed:`, (e as Error).message);
    keepAudio = false;
    await refund(job.user_id, job.id);
    await finish(job.id, "failed", {
      error: e instanceof UserError ? e.message : "Something went wrong while making the summary. Please upload again.",
    });
  } finally {
    // The recording is deleted whether or not the summary worked, unless the transcript still needs it.
    if (!keepAudio) await rm(uploadPath(job.id), { force: true });
    await rm(dir, { recursive: true, force: true });
  }
}

type TranscriptJob = { id: string; people: string; result: MeetingResult };

async function claimTranscript(): Promise<TranscriptJob | undefined> {
  const { rows } = await query<TranscriptJob>(
    `update meetings set transcript_state = 'working', transcript_attempts = transcript_attempts + 1
     where id = (select id from meetings where transcript_state = 'queued' order by created_at limit 1 for update skip locked)
     returning id, people, result`);
  return rows[0];
}

const finishTranscript = (id: string, lines: Line[] | null) => query(
  "update meetings set transcript_state = $2, transcript = $3, people = '' where id = $1",
  [id, lines ? "done" : "failed", lines && JSON.stringify(lines)]);

async function processTranscript(job: TranscriptJob) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "meeting-"));
  try {
    const { chunks } = await prepareAudio(uploadPath(job.id), dir, config.maxMinutes, config.transcriptMinutes);
    const names = [...job.people.split(/[,;\n]/), ...job.result.tasks.map((t) => t.assignee)].map((n) => n.trim()).filter(Boolean);
    const lines = await transcribe(chunks, [...new Set(names)]);
    await finishTranscript(job.id, lines);
    console.log(`${job.id} transcript done (${lines.length} lines)`);
  } catch (e) {
    console.error(`${job.id} transcript failed:`, (e as Error).message);
    await finishTranscript(job.id, null); // the summary is already there and stays
  } finally {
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
  await query(`update meetings set transcript_state = case when transcript_attempts < 3 then 'queued' else 'failed' end where transcript_state = 'working'`);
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
  const { rows } = await query<{ id: string }>("select id from meetings where status in ('uploading','queued','processing') or transcript_state in ('queued','working')");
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

async function loop<T>(take: () => Promise<T | undefined>, work: (job: T) => Promise<void>) {
  while (!stopping) {
    try {
      const job = await take();
      if (job) await work(job); else await sleep(2000);
    } catch (e) {
      console.error("worker:", (e as Error).message);
      await sleep(5000);
    }
  }
}
// Side by side, so a long transcript never makes the next person wait for a summary.
await Promise.all([loop(claim, processJob), loop(claimTranscript, processTranscript)]);
await cleaning;
await pool.end();
