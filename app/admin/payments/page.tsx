import Link from "next/link";
import { METHODS, type Method, type Order } from "../../../lib/billing.ts";
import { query } from "../../../lib/db.ts";
import { dayTime, hours, taka } from "../../../lib/format.ts";
import { requireAdmin } from "../../../lib/session.ts";
import ActionForm from "../../action-form.tsx";
import { Status } from "../../ui.tsx";
import { decide } from "../actions.ts";

type Row = Order & { email: string };

export default async function Page() {
  await requireAdmin();
  const { rows } = await query<Row>(
    `select o.*, c.code as coupon, u.email from orders o join users u on u.id = o.user_id left join coupons c on c.id = o.coupon_id
     order by (o.status = 'pending') desc, o.id desc limit 200`);
  const pending = rows.filter((o) => o.status === "pending"), done = rows.filter((o) => o.status !== "pending");
  return (
    <>
      <h1>Payments</h1>
      <p className="meta">Find the transaction ID in your own bKash or Nagad app and check the amount before you approve.</p>
      {!pending.length && <p>No payments are waiting.</p>}
      {pending.map((o) => (
        <div className="order" key={o.id}>
          <dl>
            <div><dt>Amount</dt><dd>{taka(o.total)}</dd></div>
            <div><dt>{METHODS[o.method as Method]} TrxID</dt><dd>{o.trx_id}</dd></div>
            <div><dt>Paid from</dt><dd>{o.sender}</dd></div>
          </dl>
          <p className="meta"><Link href={`/admin/users/${o.user_id}`}>{o.email}</Link>, {o.plan_name} {hours(o.minutes * 60)}, {dayTime(o.created_at)}{o.coupon && `, coupon ${o.coupon} (${taka(o.discount)} off)`}</p>
          <div className="row">
            <ActionForm action={decide.bind(null, true)} submit="Approve" className="inline"><input type="hidden" name="id" value={o.id} /></ActionForm>
            <ActionForm action={decide.bind(null, false)} submit="Reject" quiet className="inline" confirm="Reject this payment?">
              <input type="hidden" name="id" value={o.id} /><input name="note" aria-label="Reason, shown to the user" placeholder="Reason, shown to the user" maxLength={200} />
            </ActionForm>
          </div>
        </div>
      ))}
      <h2>Earlier payments</h2>
      <div className="table"><table>
        <thead><tr><th>Date</th><th>User</th><th>Package</th><th>Amount</th><th>TrxID</th><th>Status</th></tr></thead>
        <tbody>{done.map((o) => (
          <tr key={o.id}><td>{dayTime(o.created_at)}</td><td><Link href={`/admin/users/${o.user_id}`}>{o.email}</Link></td><td>{o.plan_name}</td>
            <td>{taka(o.total)}{o.coupon && <small>{o.coupon}</small>}</td><td>{o.trx_id}</td><td><Status status={o.status} />{o.note && <small>{o.note}</small>}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
