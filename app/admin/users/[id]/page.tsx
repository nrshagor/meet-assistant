import { notFound } from "next/navigation";
import { getBalance, getOrders } from "../../../../lib/billing.ts";
import { query } from "../../../../lib/db.ts";
import { day, hours, taka, usedTime } from "../../../../lib/format.ts";
import { requireAdmin } from "../../../../lib/session.ts";
import ActionForm from "../../../action-form.tsx";
import { Meter, Status } from "../../../ui.tsx";
import { addTime, resetLink, stopCredit, toggleBlock } from "../../actions.ts";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) notFound();
  const { rows: [user] } = await query("select name, email, blocked, created_at from users where id = $1", [id]);
  if (!user) notFound();
  const [balance, orders, { rows: [u] }] = await Promise.all([getBalance(id), getOrders(id),
    query("select count(distinct meeting_id)::int as meetings, coalesce(sum(seconds), 0)::int as seconds from usage where user_id = $1", [id])]);
  const hidden = <input type="hidden" name="user" value={id} />;
  return (
    <>
      <h1>{user.name}</h1>
      <p className="meta">{user.email}, joined {day(user.created_at)}. {u.meetings} meetings, {hours(u.seconds)} in total.</p>
      {user.blocked && <p className="error">This user is blocked and cannot log in.</p>}
      <h2>{hours(balance.left)} left</h2>
      <div className="credits">{balance.credits.map((c) => (
        <div key={c.id}>
          <p><b>{c.name}</b> <span className="meta">until {day(c.expires_at)}</span></p>
          <Meter used={c.seconds_used} total={c.seconds_total} />
          <p className="meta">{usedTime(c.seconds_used)} used of {hours(c.seconds_total)}</p>
          {c.source !== "free" && <ActionForm action={stopCredit} submit="End now" quiet className="inline" confirm={`End ${c.name} now? The user loses the time that is left.`}><input type="hidden" name="id" value={c.id} /></ActionForm>}
        </div>
      ))}</div>
      <h2>Add time</h2>
      <ActionForm action={addTime} submit="Add time" className="form fields">
        {hidden}
        <label>Minutes<input name="minutes" type="number" min={1} required /></label>
        <label>Valid for days<input name="days" type="number" min={1} defaultValue={30} required /></label>
        <label>Name, shown to the user<input name="name" placeholder="Added by support" maxLength={60} /></label>
      </ActionForm>
      <h2>Payments</h2>
      {!orders.length && <p className="meta">No payments yet.</p>}
      {orders.length > 0 && <div className="table"><table><tbody>{orders.map((o) => (
        <tr key={o.id}><td>{day(o.created_at)}</td><td>{o.plan_name}</td><td>{taka(o.total)}</td><td>{o.trx_id}</td><td><Status status={o.status} /></td></tr>
      ))}</tbody></table></div>}
      <h2>Account access</h2>
      <ActionForm action={resetLink} submit="Make password reset link" className="inline">{hidden}</ActionForm>
      <ActionForm action={toggleBlock} submit={user.blocked ? "Unblock user" : "Block user"} quiet className="inline" confirm={user.blocked ? undefined : "Block this user? They are logged out at once."}>{hidden}</ActionForm>
    </>
  );
}
