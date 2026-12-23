import Link from "next/link";
import { getBalance, getPlans } from "../../lib/billing.ts";
import { config } from "../../lib/config.ts";
import { query } from "../../lib/db.ts";
import { dayTime, hours, usedTime } from "../../lib/format.ts";
import { requireUser } from "../../lib/session.ts";
import { Meter, PlanCard } from "../ui.tsx";
import UploadForm from "../upload-form.tsx";

export const metadata = { title: "Meetings" };

type Row = { id: string; status: string; file_name: string; title: string | null; tasks: number | null; duration_seconds: number | null; created_at: Date; expires_at: Date | null };
const STATE: Record<string, string> = { uploading: "Uploading", queued: "Waiting", processing: "Working on it", failed: "Failed" };

export default async function Page() {
  const user = await requireUser();
  const [balance, plans, { rows }] = await Promise.all([
    getBalance(user.id),
    getPlans(),
    query<Row>(
      `select id, status, file_name, result->>'title' as title, jsonb_array_length(result->'tasks') as tasks, duration_seconds, created_at, expires_at
       from meetings where user_id = $1 and status <> 'uploading' and (expires_at is null or expires_at > now()) order by created_at desc limit 100`, [user.id]),
  ]);
  return (
    <>
      {balance.total > 0 && <section className="balance">
        <div>
          <p className="big"><b>{hours(balance.left)}</b> left</p>
          <Meter used={balance.used} total={balance.total} />
          <p className="meta">{usedTime(balance.used)} used of {hours(balance.total)}</p>
        </div>
        <Link className="button" href="/billing">Buy more time</Link>
      </section>}

      {balance.left > 0
        ? <UploadForm maxMb={config.maxUploadMb} maxHours={hours(config.maxMinutes * 60)} keepHours={balance.paid ? null : config.keepHours} paidTier={config.paidTier} />
        : balance.total > 0
          ? <p className="lead">You have used all your time. <Link href="/billing">Buy more</Link> to upload another meeting.</p>
          : <section>
              <h1>Choose a package to start</h1>
              <p>Pay with bKash or Nagad. You can upload meetings as soon as we have checked the payment. Already paid? See <Link href="/billing">Time and billing</Link>.</p>
              <div className="plans">{plans.map((p) => <PlanCard key={p.id} plan={p}><Link className="button" href={`/billing/buy/${p.id}`}>Choose {p.name}</Link></PlanCard>)}</div>
            </section>}

      {(balance.left > 0 || rows.length > 0) && <h2>Your meetings</h2>}
      {balance.left > 0 && !rows.length && (
        <div className="card">
          <h3>Your first summary</h3>
          <ol>
            <li>Choose a recording above. A 5 to 10 minute one is good for a first try.</li>
            <li>Pick the summary language and type the names of the people who were there.</li>
            <li>Press <b>Make summary</b>. It appears here in a few minutes.</li>
          </ol>
          <p><Link href="/guide">See the full guide in Bangla</Link></p>
        </div>
      )}
      <ul className="meetings">
        {rows.map((m) => (
          <li key={m.id}>
            <Link href={`/m/${m.id}`}>{m.title || m.file_name}</Link>
            <span className="meta">
              {[dayTime(m.created_at), m.duration_seconds && hours(m.duration_seconds), STATE[m.status] ?? `${m.tasks} ${m.tasks === 1 ? "task" : "tasks"}`,
                m.status === "done" && m.expires_at && `deleted ${dayTime(m.expires_at)}`].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
