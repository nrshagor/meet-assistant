import { createHmac } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebStream } from "node:stream/web";
import { config } from "../../../lib/config.ts";
import { pool, query, ready } from "../../../lib/db.ts";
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

function ipHash(req: Request) {
  // The last entry is the one our own reverse proxy added; earlier ones can be faked.
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  return createHmac("sha256", process.env.APP_SECRET || "dev").update(ip).digest("hex");
}

/** Checks the limits and reserves a slot in one transaction, so parallel uploads can't slip past. */
async function reserve(req: Request, fileName: string, language: string, people: string) {
  await ready();
  const db = await pool.connect();
  try {
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(727002)");
    const ip = ipHash(req);
    const { rows: [n] } = await db.query(
      `select (select count(*)::int from upload_log where ip_hash = $1 and created_at > now() - interval '1 day') as mine,
              (select count(*)::int from meetings where status in ('uploading','queued','processing')) as busy`, [ip]);
    if (n.mine >= config.uploadsPerIp || n.busy >= config.maxQueue) {
      await db.query("rollback");
      return { error: n.mine >= config.uploadsPerIp
        ? `You can upload ${config.uploadsPerIp} recordings a day. Please try again tomorrow.`
        : "Too many meetings are waiting right now. Please try again in a few minutes." };
    }
    await db.query("insert into upload_log (ip_hash) values ($1)", [ip]);
    const { rows: [m] } = await db.query(
      "insert into meetings (file_name, language, people) values ($1, $2, $3) returning id",
      [fileName, language, people]);
    await db.query("commit");
    return { id: m.id as string };
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}

// The file is the raw request body, streamed to disk so a 500 MB upload never sits in memory.
export async function POST(req: Request) {
  const max = config.maxUploadMb * 1024 * 1024;
  const tooLarge = `This file is larger than ${config.maxUploadMb} MB.`;
  if (!req.body) return fail(400, "No file was received.");
  if (Number(req.headers.get("content-length")) > max) return fail(413, tooLarge);
  const language = header(req, "x-language", 20);
  const slot = await reserve(
    req,
    header(req, "x-file-name", 200) || "recording",
    Object.hasOwn(LANGUAGES, language) ? language : "auto",
    header(req, "x-people", 500),
  );
  if (!slot.id) return fail(429, slot.error!);

  const file = path.join(config.uploadDir, slot.id);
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
    await query("update meetings set status = 'queued' where id = $1", [slot.id]);
    return Response.json({ id: slot.id }, { status: 201 });
  } catch (e) {
    await rm(file, { force: true });
    await query("delete from meetings where id = $1", [slot.id]);
    if (e instanceof TooLarge) return fail(413, tooLarge);
    console.error("upload failed:", (e as Error).message);
    return fail(400, "The upload did not finish. Please try again.");
  }
}
