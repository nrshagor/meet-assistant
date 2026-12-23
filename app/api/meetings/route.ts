import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebStream } from "node:stream/web";
import { getBalance } from "../../../lib/billing.ts";
import { config } from "../../../lib/config.ts";
import { query, tx } from "../../../lib/db.ts";
import { UserError } from "../../../lib/errors.ts";
import { getUser } from "../../../lib/session.ts";
import { LANGUAGES } from "../../../lib/types.ts";

export const dynamic = "force-dynamic";

class TooLarge extends Error {}
const fail = (status: number, error: string) => Response.json({ error }, { status });

function header(req: Request, name: string, max: number) {
  try {
    return decodeURIComponent(req.headers.get(name) ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
  } catch {
    return "";
  }
}

/** Checks the queue and reserves a slot in one transaction, so parallel uploads can't slip past. */
const reserve = (userId: string, fileName: string, language: string, people: string, transcript: boolean) => tx(async (db) => {
  await db.query("select pg_advisory_xact_lock(727002)");
  const { rows: [n] } = await db.query(
    `select count(*)::int as busy, count(*) filter (where user_id = $1)::int as mine
     from meetings where status in ('uploading','queued','processing')`, [userId]);
  if (n.mine >= config.maxQueuePerUser) throw new UserError(`You already have ${n.mine} meetings in progress. Wait for one to finish.`);
  if (n.busy >= config.maxQueue) throw new UserError("Too many meetings are waiting right now. Please try again in a few minutes.");
  const { rows: [m] } = await db.query(
    "insert into meetings (user_id, file_name, language, people, transcript_state) values ($1, $2, $3, $4, $5) returning id",
    [userId, fileName, language, people, transcript ? "wanted" : "none"]);
  return m.id as string;
});

// The file is the raw request body, streamed to disk so a 500 MB upload never sits in memory.
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return fail(401, "Log in first.");
  const max = config.maxUploadMb * 1024 * 1024;
  const tooLarge = `This file is larger than ${config.maxUploadMb} MB.`;
  if (!req.body) return fail(400, "No file was received.");
  if (Number(req.headers.get("content-length")) > max) return fail(413, tooLarge);
  const language = header(req, "x-language", 20);
  if ((await getBalance(user.id)).left <= 0) return fail(402, "You have no recording time left. Buy a package to upload a meeting.");
  let id: string;
  try {
    id = await reserve(user.id, header(req, "x-file-name", 200) || "recording",
      Object.hasOwn(LANGUAGES, language) ? language : "auto", header(req, "x-people", 500), header(req, "x-transcript", 1) === "1");
  } catch (e) {
    if (e instanceof UserError) return fail(429, e.message);
    throw e;
  }

  const file = path.join(config.uploadDir, id);
  let size = 0;
  const limit = new Transform({
    transform(chunk, _enc, done) {
      size += chunk.length;
      done(size > max ? new TooLarge() : null, chunk);
    },
  });
  try {
    await mkdir(config.uploadDir, { recursive: true });
    await pipeline(Readable.fromWeb(req.body as unknown as WebStream), limit, createWriteStream(file));
    if (!size) throw new Error("empty upload");
    await query("update meetings set status = 'queued' where id = $1", [id]);
    return Response.json({ id }, { status: 201 });
  } catch (e) {
    await rm(file, { force: true });
    await query("delete from meetings where id = $1", [id]);
    if (e instanceof TooLarge) return fail(413, tooLarge);
    console.error("upload failed:", (e as Error).message);
    return fail(400, "The upload did not finish. Please try again.");
  }
}
