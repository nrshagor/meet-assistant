import { type Db, query, tx } from "./db.ts";
import { UserError } from "./errors.ts";
import { METHOD_NAMES } from "./methods.ts";

export type Plan = { id: number; name: string; description: string; price: number; minutes: number; days: number; active: boolean };
export type Credit = {
  id: number; source: "free" | "order" | "admin"; name: string;
  seconds_total: number; seconds_used: number; starts_at: Date; expires_at: Date;
};
export type Order = {
  id: number; user_id: string; plan_name: string; minutes: number; days: number; price: number; discount: number; total: number;
  coupon: string | null; method: string; sender: string; trx_id: string | null; status: "pending" | "approved" | "rejected" | "cancelled";
  note: string; created_at: Date;
};

export { METHOD_NAMES as METHODS, type Method } from "./methods.ts";

// Summaries of someone who stops paying stay this long after their last paid time ends.
const GRACE_DAYS = 30;
export const PAID = "source in ('order','admin')";

/* ---- settings ---- */

const DEFAULTS = { bkash_number: "", nagad_number: "", support: "", free_minutes: "30", monthly_costs: "0", usd_rate: "122" };
export type Settings = typeof DEFAULTS;

export async function getSettings(): Promise<Settings> {
  const { rows } = await query<{ key: string; value: string }>("select key, value from settings");
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}

export async function saveSettings(values: Settings) {
  for (const [key, value] of Object.entries(values)) {
    await query("insert into settings values ($1, $2) on conflict (key) do update set value = excluded.value", [key, value]);
  }
}

/** Gemini 3.5 Flash Lite at list price, for one hour of recording with its transcript. */
export const USD_PER_HOUR = 0.17; // measured on a 20-minute Bangla meeting: transcript $0.13, notes $0.04

/* ---- time balance ---- */

// Every change to a user's time starts here, so two changes for one user never run together.
const lockUser = (db: Db, userId: string) => db.query("select 1 from users where id = $1 for update", [userId]);

/** Gives the free time for the next 30 days, once the previous free block has ended. */
async function ensureFree(userId: string) {
  const minutes = Number((await getSettings()).free_minutes);
  if (!(minutes > 0)) return;
  const current = "select 1 from credits where user_id = $1 and source = 'free' and expires_at > now()";
  if ((await query(current, [userId])).rows.length) return;
  await tx(async (db) => {
    await lockUser(db, userId);
    if ((await db.query(current, [userId])).rows.length) return;
    await db.query(
      `insert into credits (user_id, source, name, seconds_total, expires_at) values ($1, 'free', 'Free', $2, now() + interval '30 days')`,
      [userId, minutes * 60]);
  });
}

export async function getBalance(userId: string) {
  await ensureFree(userId);
  const { rows } = await query<Credit>(
    "select * from credits where user_id = $1 and expires_at > now() order by expires_at, id", [userId]);
  const total = rows.reduce((n, c) => n + c.seconds_total, 0);
  const used = rows.reduce((n, c) => n + c.seconds_used, 0);
  return { credits: rows, total, used, left: total - used, paid: rows.some((c) => c.source !== "free") };
}

/** Takes the time for a meeting. Safe to call again for the same meeting after a crash. */
export function charge(userId: string, meetingId: string, seconds: number): Promise<{ ok: boolean; left: number }> {
  return tx(async (db) => {
    await lockUser(db, userId);
    if ((await db.query("select 1 from usage where meeting_id = $1", [meetingId])).rows.length) return { ok: true, left: 0 };
    const { rows } = await db.query<{ id: number; free: number }>(
      `select id, seconds_total - seconds_used as free from credits
       where user_id = $1 and expires_at > now() and seconds_used < seconds_total order by expires_at, id`, [userId]);
    const left = rows.reduce((n, c) => n + c.free, 0);
    if (left < seconds) return { ok: false, left };
    let need = seconds;
    for (const c of rows) {
      const take = Math.min(need, c.free);
      if (!take) break;
      await db.query("update credits set seconds_used = seconds_used + $2 where id = $1", [c.id, take]);
      await db.query("insert into usage (user_id, credit_id, meeting_id, seconds) values ($1, $2, $3, $4)", [userId, c.id, meetingId, take]);
      need -= take;
    }
    return { ok: true, left: left - seconds };
  });
}

/** Gives the time back when a meeting could not be summarized. */
export function refund(userId: string, meetingId: string) {
  return tx(async (db) => {
    await lockUser(db, userId);
    const { rows } = await db.query<{ credit_id: number; seconds: number }>(
      "delete from usage where meeting_id = $1 returning credit_id, seconds", [meetingId]);
    for (const u of rows) await db.query("update credits set seconds_used = seconds_used - $2 where id = $1", [u.credit_id, u.seconds]);
  });
}

export async function addAdminTime(userId: string, minutes: number, days: number, name: string) {
  await tx(async (db) => {
    await lockUser(db, userId);
    await db.query(
      `insert into credits (user_id, source, name, seconds_total, expires_at) values ($1, 'admin', $2, $3, now() + make_interval(days => $4))`,
      [userId, name || "Added by support", minutes * 60, days]);
    await keepMeetings(db, userId);
  });
}

export const endCredit = (id: number) => query("update credits set expires_at = now() where id = $1 and expires_at > now()", [id]);

const keepMeetings = (db: Db, userId: string) =>
  db.query("update meetings set expires_at = null where user_id = $1 and status = 'done' and expires_at > now()", [userId]);

/** Starts the delete clock for people whose paid time ended a while ago. */
export const expireUnpaidMeetings = () => query(
  `update meetings m set expires_at = now() + interval '7 days'
   where m.status = 'done' and m.expires_at is null and not exists (
     select 1 from credits c where c.user_id = m.user_id and c.${PAID} and c.expires_at > now() - make_interval(days => $1))`, [GRACE_DAYS]);

/* ---- plans, coupons, orders ---- */

export async function getPlans(all = false): Promise<Plan[]> {
  return (await query<Plan>(`select * from plans ${all ? "" : "where active"} order by active desc, price, id`)).rows;
}

const USED = "status in ('pending','approved')";

async function priceWith(db: Pick<Db, "query">, userId: string, price: number, code: string, lock: boolean) {
  code = code.trim().toUpperCase();
  if (!code) return { couponId: null, discount: 0, total: price };
  const { rows: [c] } = await db.query(
    `select id, kind, amount, max_uses, active and (expires_at is null or expires_at > now()) as live
     from coupons where code = $1 ${lock ? "for update" : ""}`, [code]);
  if (!c?.live) throw new UserError("This coupon is not valid or has expired.");
  const { rows: [n] } = await db.query(
    `select count(*)::int as all, count(*) filter (where user_id = $2)::int as mine from orders where coupon_id = $1 and ${USED}`, [c.id, userId]);
  if (n.mine) throw new UserError("You have already used this coupon.");
  if (c.max_uses && n.all >= c.max_uses) throw new UserError("This coupon has been used up.");
  const discount = Math.min(price, c.kind === "percent" ? Math.floor((price * c.amount) / 100) : c.amount);
  return { couponId: c.id as number, discount, total: price - discount };
}

const activePlan = async (db: Pick<Db, "query">, id: number): Promise<Plan> => {
  const { rows } = await db.query("select * from plans where id = $1 and active", [id]);
  if (!rows[0]) throw new UserError("This package is no longer available.");
  return rows[0];
};

export async function quote(userId: string, planId: number, code: string) {
  const db = { query } as unknown as Pick<Db, "query">;
  return priceWith(db, userId, (await activePlan(db, planId)).price, code, false);
}

export async function createOrder(userId: string, input: {
  planId: number; coupon: string; expectedTotal: number; method: string; sender: string; trxId: string;
}): Promise<{ status: "pending" | "approved" }> {
  try {
    return await tx(async (db) => {
      await lockUser(db, userId);
      const plan = await activePlan(db, input.planId);
      const { couponId, discount, total } = await priceWith(db, userId, plan.price, input.coupon, true);
      if (total !== input.expectedTotal) throw new UserError("The price has changed. Reload the page and check it again.");
      const trx = input.trxId.replace(/\s/g, "").toUpperCase();
      const sender = input.sender.replace(/[\s-]/g, "");
      if (total > 0) {
        if (!Object.hasOwn(METHOD_NAMES, input.method)) throw new UserError("Choose how you paid.");
        if (!/^(\+?88)?01[3-9]\d{8}$/.test(sender)) throw new UserError("Enter the 11-digit number you paid from.");
        if (!/^[A-Z0-9]{6,20}$/.test(trx)) throw new UserError("Enter the transaction ID (TrxID) from the payment message.");
      }
      const { rows: [order] } = await db.query<{ id: number }>(
        `insert into orders (user_id, plan_id, plan_name, minutes, days, price, discount, total, coupon_id, method, sender, trx_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
        [userId, plan.id, plan.name, plan.minutes, plan.days, plan.price, discount, total, couponId,
          total ? input.method : "free", total ? sender : "", total ? trx : null]);
      if (total > 0) return { status: "pending" };
      await approve(db, order.id, null);
      return { status: "approved" };
    });
  } catch (e) {
    const constraint = (e as { constraint?: string }).constraint;
    if (constraint === "orders_trx") throw new UserError("This transaction ID was already used.");
    if (constraint === "orders_one_pending") throw new UserError("You already have a payment waiting for approval.");
    throw e;
  }
}

async function approve(db: Db, orderId: number, adminId: string | null) {
  // Only a pending order can change, so a double click never gives the time twice.
  const { rows: [o] } = await db.query(
    `update orders set status = 'approved', decided_at = now(), decided_by = $2 where id = $1 and status = 'pending'
     returning user_id, plan_name, minutes, days`, [orderId, adminId]);
  if (!o) throw new UserError("This payment was already handled.");
  await db.query(
    `insert into credits (user_id, source, name, seconds_total, expires_at, order_id)
     values ($1, 'order', $2, $3, now() + make_interval(days => $4), $5)`, [o.user_id, o.plan_name, o.minutes * 60, o.days, orderId]);
  await keepMeetings(db, o.user_id);
}

export const approveOrder = (orderId: number, adminId: string) => tx((db) => approve(db, orderId, adminId));

export async function rejectOrder(orderId: number, adminId: string, note: string) {
  const { rowCount } = await query(
    "update orders set status = 'rejected', decided_at = now(), decided_by = $2, note = $3 where id = $1 and status = 'pending'",
    [orderId, adminId, note]);
  if (!rowCount) throw new UserError("This payment was already handled.");
}

export const cancelOrder = (orderId: number, userId: string) =>
  query("update orders set status = 'cancelled', decided_at = now() where id = $1 and user_id = $2 and status = 'pending'", [orderId, userId]);

export async function getOrders(userId: string): Promise<Order[]> {
  return (await query<Order>(
    "select o.*, c.code as coupon from orders o left join coupons c on c.id = o.coupon_id where o.user_id = $1 order by o.id desc limit 50", [userId])).rows;
}
