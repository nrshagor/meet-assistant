import { query } from "../../../lib/db.ts";
import { day, taka } from "../../../lib/format.ts";
import { requireAdmin } from "../../../lib/session.ts";
import ActionForm from "../../action-form.tsx";
import { addCoupon, toggleCoupon } from "../actions.ts";

type Row = { id: number; code: string; kind: string; amount: number; max_uses: number | null; expires_at: Date | null; active: boolean; uses: number; given: number };

export default async function Page() {
  await requireAdmin();
  const { rows } = await query<Row>(
    `select c.*, count(o.id)::int as uses, coalesce(sum(o.discount), 0)::int as given
     from coupons c left join orders o on o.coupon_id = c.id and o.status in ('pending','approved') group by c.id order by c.id desc`);
  return (
    <>
      <h1>Coupons</h1>
      <div className="card">
        <ActionForm action={addCoupon} submit="Create coupon" className="form fields">
          <label>Code<input name="code" placeholder="EID25" autoCapitalize="characters" maxLength={30} required /></label>
          <label>Discount<input name="amount" type="number" min={1} required /></label>
          <label>Type<select name="kind"><option value="percent">Percent off</option><option value="taka">Taka off</option></select></label>
          <label>Number of uses<input name="max_uses" type="number" min={1} placeholder="No limit" /></label>
          <label>Last day<input name="until" type="date" /></label>
        </ActionForm>
      </div>
      <p className="meta">Each user can use a coupon once.</p>
      {rows.length > 0 && <div className="table"><table>
        <thead><tr><th>Code</th><th>Discount</th><th>Used</th><th>Total given</th><th>Last day</th><th></th></tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id}><td><b>{c.code}</b>{!c.active && <small>Turned off</small>}</td><td>{c.kind === "percent" ? `${c.amount}%` : taka(c.amount)}</td>
            <td>{c.uses}{c.max_uses && ` of ${c.max_uses}`}</td><td>{taka(c.given)}</td><td>{c.expires_at ? day(new Date(c.expires_at.getTime() - 1)) : "None"}</td>
            <td><ActionForm action={toggleCoupon} submit={c.active ? "Turn off" : "Turn on"} quiet className="inline"><input type="hidden" name="id" value={c.id} /></ActionForm></td></tr>
        ))}</tbody>
      </table></div>}
    </>
  );
}
