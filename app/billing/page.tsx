import Link from "next/link";
import { getBalance, getOrders, getPlans, METHODS, type Method } from "../../lib/billing.ts";
import { query } from "../../lib/db.ts";
import { day, dayTime, hours, taka, usedTime } from "../../lib/format.ts";
import { requireUser } from "../../lib/session.ts";
import ActionForm from "../action-form.tsx";
import { cancel } from "../actions.ts";
import { Meter, PlanCard, Status } from "../ui.tsx";

export const metadata = { title: "Time and billing" };

export default async function Page({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const user = await requireUser();
  const [{ order }, balance, plans, orders, usage] = await Promise.all([
    searchParams, getBalance(user.id), getPlans(), getOrders(user.id),
    query<{ meeting_id: string; seconds: number; at: Date; title: string | null }>(
      `select u.meeting_id, sum(u.seconds)::int as seconds, min(u.created_at) as at, max(coalesce(m.result->>'title', m.file_name)) as title
       from usage u left join meetings m on m.id = u.meeting_id and (m.expires_at is null or m.expires_at > now())
       where u.user_id = $1 group by u.meeting_id order by at desc limit 30`, [user.id]),
  ]);
  const pending = orders.find((o) => o.status === "pending");
  return (
    <>
      <h1>{hours(balance.left)} left</h1>
      {order === "approved" && <p className="ok" role="status">Done. Your time has been added.</p>}
      {pending && (
        <div className="notice" role="status">
          <p><b>We are checking your payment of {taka(pending.total)}.</b> Your {hours(pending.minutes * 60)} will be added as soon as it is approved.</p>
          <ActionForm action={cancel} submit="Cancel this request" confirm="Cancel this request? Only do this if you have not sent the money." quiet className="inline"><input type="hidden" name="id" value={pending.id} /></ActionForm>
        </div>
      )}
      <div className="credits">
        {balance.credits.map((c) => (
          <div key={c.id}>
            <p><b>{c.name}</b> <span className="meta">until {day(c.expires_at)}</span></p>
            <Meter used={c.seconds_used} total={c.seconds_total} label={`${c.name}: time used`} />
            <p className="meta">{usedTime(c.seconds_used)} used of {hours(c.seconds_total)}</p>
          </div>
        ))}
      </div>

      <h2>Buy time</h2>
      <p className="meta">New hours are added to what you have. The time that ends first is used first.</p>
      <div className="plans">{plans.map((p) => <PlanCard key={p.id} plan={p}>{!pending && <Link className="button" href={`/billing/buy/${p.id}`}>Buy {p.name}</Link>}</PlanCard>)}</div>

      {orders.length > 0 && <>
        <h2>Payments</h2>
        <div className="table"><table>
          <thead><tr><th>Date</th><th>Package</th><th>Amount</th><th>Payment</th><th>Status</th></tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}>
              <td>{day(o.created_at)}</td><td>{o.plan_name}, {hours(o.minutes * 60)}</td>
              <td>{taka(o.total)}{o.coupon && <small>{o.coupon}, {taka(o.discount)} off</small>}</td>
              <td>{METHODS[o.method as Method] ?? "Coupon"}{o.trx_id && <small>{o.trx_id}</small>}</td>
              <td><Status status={o.status} />{o.note && <small>{o.note}</small>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </>}

      {usage.rows.length > 0 && <>
        <h2>Where your time went</h2>
        <div className="table"><table>
          <thead><tr><th>Date</th><th>Meeting</th><th>Time used</th></tr></thead>
          <tbody>{usage.rows.map((u) => <tr key={u.meeting_id}><td>{dayTime(u.at)}</td><td>{u.title ?? "Deleted meeting"}</td><td>{hours(u.seconds)}</td></tr>)}</tbody>
        </table></div>
      </>}
    </>
  );
}
