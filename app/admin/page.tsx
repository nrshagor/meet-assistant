import Link from "next/link";
import { config } from "../../lib/config.ts";
import { query } from "../../lib/db.ts";
import { hours, taka } from "../../lib/format.ts";
import { requireAdmin } from "../../lib/session.ts";

const MONTH = "date_trunc('month', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'";

export default async function Page() {
  await requireAdmin();
  const { rows: [s] } = await query(`select
    (select count(*)::int from orders where status = 'pending') as pending,
    (select coalesce(sum(total), 0)::int from orders where status = 'approved' and decided_at >= ${MONTH}) as income,
    (select count(*)::int from orders where status = 'approved' and total > 0 and decided_at >= ${MONTH}) as sales,
    (select count(*)::int from users) as users,
    (select count(*)::int from users where created_at >= ${MONTH}) as new_users,
    (select count(distinct user_id)::int from credits where source = 'order' and expires_at > now()) as paying,
    (select coalesce(sum(seconds), 0)::int from usage where created_at >= ${MONTH}) as seconds,
    (select count(distinct meeting_id)::int from usage where created_at >= ${MONTH}) as meetings,
    (select count(*)::int from meetings where status in ('queued','processing')) as waiting,
    (select count(*)::int from meetings where status = 'failed') as failed,
    -- list prices per 1M tokens, checked December 2026: 3.1 Flash Lite 0.50 / 1.50, 3.5 Flash Lite 0.30 / 2.50
    (select coalesce(sum(case when model like 'gemini-3.1%' then input_tokens * 0.5 + output_tokens * 1.5
       else input_tokens * 0.3 + output_tokens * 2.5 end), 0)::float / 1e6 from gemini_calls where created_at >= ${MONTH}) as cost`);
  return (
    <>
      <h1>This month</h1>
      {s.pending > 0 && <p className="notice"><b>{s.pending} {s.pending === 1 ? "payment is" : "payments are"} waiting.</b> <Link href="/admin/payments">Check now</Link></p>}
      <dl className="stats">
        <div><dt>Income</dt><dd>{taka(s.income)}</dd><small>{s.sales} {s.sales === 1 ? "sale" : "sales"}</small></div>
        <div><dt>Paying users</dt><dd>{s.paying}</dd><small>{s.users} users, {s.new_users} new</small></div>
        <div><dt>Recordings processed</dt><dd>{hours(s.seconds)}</dd><small>{s.meetings} meetings</small></div>
        <div><dt>Gemini cost, estimate</dt><dd>${s.cost.toFixed(2)}</dd><small>{config.paidTier ? "At list price" : "Free key now. This is what a paid key would cost."}</small></div>
      </dl>
      <p className="meta">{s.waiting} waiting or in progress now. {s.failed} failed in the last {config.keepHours} hours.</p>
      {!config.paidTier && <p className="notice">The site is using the free Gemini tier. Google may review the audio, so switch to a paid key before real customers upload meetings.</p>}
    </>
  );
}
