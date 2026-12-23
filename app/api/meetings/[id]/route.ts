import { rm } from "node:fs/promises";
import path from "node:path";
import { config } from "../../../../lib/config.ts";
import { query } from "../../../../lib/db.ts";
import { getUser } from "../../../../lib/session.ts";
import type { MeetingView } from "../../../../lib/types.ts";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const loggedOut = () => Response.json({ error: "Log in first." }, { status: 401 });
const gone = () => Response.json({ error: "not found" }, { status: 404 });

export async function GET(_req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return loggedOut();
  const { id } = await params;
  if (!UUID.test(id)) return gone();
  const { rows } = await query<MeetingView>(
    `select id, status, file_name, duration_seconds, result, error, created_at, expires_at, transcript, transcript_state,
       (select count(*)::int from meetings o where m.status = 'queued'
          and o.status in ('queued','processing') and o.created_at < m.created_at) as ahead
     from meetings m where id = $1 and user_id = $2 and (expires_at is null or expires_at > now())`, [id, user.id]);
  return rows[0] ? Response.json(rows[0], { headers: { "Cache-Control": "no-store" } }) : gone();
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const user = await getUser();
  if (!user) return loggedOut();
  const { id } = await params;
  if (!UUID.test(id)) return gone();
  const { rowCount } = await query("delete from meetings where id = $1 and user_id = $2", [id, user.id]);
  if (!rowCount) return gone();
  await rm(path.join(config.uploadDir, id), { force: true });
  return new Response(null, { status: 204 });
}
