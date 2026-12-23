import Link from "next/link";
import { query } from "../../../lib/db.ts";
import { day, hours, taka, usedTime } from "../../../lib/format.ts";
import { requireAdmin } from "../../../lib/session.ts";

type Row = { id: string; name: string; email: string; blocked: boolean; is_admin: boolean; created_at: Date; used: number; total: number; spent: number };

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  await requireAdmin();
  const q = String((await searchParams).q ?? "").trim();
  const { rows } = await query<Row>(
    `select u.id, u.name, u.email, u.blocked, u.is_admin, u.created_at,
       coalesce(c.used, 0)::int as used, coalesce(c.total, 0)::int as total, coalesce(o.spent, 0)::int as spent
     from users u
     left join lateral (select sum(seconds_used) as used, sum(seconds_total) as total from credits where user_id = u.id and expires_at > now()) c on true
     left join lateral (select sum(total) as spent from orders where user_id = u.id and status = 'approved') o on true
     where $1 = '' or position(lower($1) in u.email) > 0 or position(lower($1) in lower(u.name)) > 0
     order by u.created_at desc limit 100`, [q]);
  return (
    <>
      <h1>Users</h1>
      <form className="coupon"><label>Find by name or email<input name="q" defaultValue={q} type="search" /></label><button className="second">Search</button></form>
      <p className="meta">{rows.length === 100 ? "Showing the newest 100. Search to find others." : `${rows.length} ${rows.length === 1 ? "user" : "users"}`}</p>
      <div className="table"><table>
        <thead><tr><th>User</th><th>Joined</th><th>Time used</th><th>Paid in total</th></tr></thead>
        <tbody>{rows.map((u) => (
          <tr key={u.id}><td><Link href={`/admin/users/${u.id}`}>{u.name}</Link><small>{u.email}{u.is_admin && ", admin"}{u.blocked && ", blocked"}</small></td>
            <td>{day(u.created_at)}</td><td>{usedTime(u.used)} of {hours(u.total)}</td><td>{taka(u.spent)}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
