"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { act, field, type FormResult, whole } from "../../lib/act.ts";
import { createReset } from "../../lib/auth.ts";
import { addAdminTime, approveOrder, endCredit, rejectOrder, saveSettings } from "../../lib/billing.ts";
import { query } from "../../lib/db.ts";
import { UserError } from "../../lib/errors.ts";
import { requireAdmin } from "../../lib/session.ts";

/** Checks the admin before anything else runs, then refreshes the admin pages. */
const admin = (work: (adminId: string) => Promise<string | void>) => act(async () => {
  const { id } = await requireAdmin();
  const message = await work(id);
  revalidatePath("/", "layout");
  return message;
});

const uuid = (form: FormData, name: string) => {
  const v = field(form, name);
  if (!/^[0-9a-f-]{36}$/.test(v)) throw new UserError("User not found.");
  return v;
};

export async function decide(approve: boolean, _: FormResult, form: FormData) {
  return admin(async (me) => {
    const id = whole(form, "id", "Order", 1, 2 ** 31 - 1);
    if (approve === true) await approveOrder(id, me);
    else await rejectOrder(id, me, field(form, "note").slice(0, 200));
  });
}

export async function savePlan(_: FormResult, form: FormData) {
  return admin(async () => {
    const name = field(form, "name").slice(0, 40);
    if (!name) throw new UserError("Enter a name.");
    const values = [name, field(form, "description").slice(0, 100), whole(form, "price", "Price", 0, 1_000_000),
      whole(form, "hours", "Hours", 1, 10_000) * 60, whole(form, "days", "Days", 1, 3650), form.get("active") === "on"];
    const id = field(form, "id");
    if (id) await query("update plans set name=$1, description=$2, price=$3, minutes=$4, days=$5, active=$6 where id=$7", [...values, Number(id)]);
    else await query("insert into plans (name, description, price, minutes, days, active) values ($1,$2,$3,$4,$5,$6)", values);
    return "Saved.";
  });
}

export async function addCoupon(_: FormResult, form: FormData) {
  return admin(async () => {
    const code = field(form, "code").toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw new UserError("The code needs 3 to 30 letters or numbers, without spaces.");
    const kind = field(form, "kind") === "taka" ? "taka" : "percent";
    const amount = whole(form, "amount", "Discount", 1, kind === "percent" ? 100 : 1_000_000);
    const uses = field(form, "max_uses") ? whole(form, "max_uses", "Number of uses", 1, 1_000_000) : null;
    const until = field(form, "until");
    if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new UserError("Choose a valid last day.");
    const { rowCount } = await query(
      `insert into coupons (code, kind, amount, max_uses, expires_at)
       values ($1,$2,$3,$4, ($5::date + 1)::timestamp at time zone 'Asia/Dhaka') on conflict (code) do nothing`,
      [code, kind, amount, uses, until || null]);
    if (!rowCount) throw new UserError("This code already exists.");
    return `${code} is ready to use.`;
  });
}

export async function toggleCoupon(_: FormResult, form: FormData) {
  return admin(async () => { await query("update coupons set active = not active where id = $1", [whole(form, "id", "Coupon", 1, 2 ** 31 - 1)]); });
}

export async function addTime(_: FormResult, form: FormData) {
  return admin(async () => {
    const minutes = whole(form, "minutes", "Minutes", 1, 600_000);
    await addAdminTime(uuid(form, "user"), minutes, whole(form, "days", "Days", 1, 3650), field(form, "name").slice(0, 60));
    return "Time added.";
  });
}

export async function stopCredit(_: FormResult, form: FormData) {
  return admin(async () => { await endCredit(whole(form, "id", "Time block", 1, 2 ** 31 - 1)); });
}

export async function toggleBlock(_: FormResult, form: FormData) {
  return admin(async (me) => {
    const id = uuid(form, "user");
    if (id === me) throw new UserError("You cannot block yourself.");
    await query("update users set blocked = not blocked where id = $1", [id]);
    await query("delete from sessions where user_id = $1", [id]);
  });
}

export async function resetLink(_: FormResult, form: FormData) {
  return admin(async () => {
    const h = await headers();
    const base = process.env.APP_URL?.replace(/\/+$/, "") || `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
    const token = await createReset(uuid(form, "user"));
    return `Send this link to the user. It works once, for 24 hours: ${base}/reset/${token}`;
  });
}

export async function updateSettings(_: FormResult, form: FormData) {
  return admin(async () => {
    const phone = (name: string, label: string) => {
      const v = field(form, name).replace(/[\s-]/g, "");
      if (v && !/^01[3-9]\d{8}$/.test(v)) throw new UserError(`${label} must be an 11-digit number.`);
      return v;
    };
    await saveSettings({
      bkash_number: phone("bkash_number", "bKash number"), nagad_number: phone("nagad_number", "Nagad number"),
      support: field(form, "support").slice(0, 120), free_minutes: String(whole(form, "free_minutes", "Free minutes", 0, 10_000)),
      monthly_costs: String(whole(form, "monthly_costs", "Monthly costs", 0, 100_000_000)),
      usd_rate: String(whole(form, "usd_rate", "Dollar rate", 1, 10_000)),
    });
    return "Saved.";
  });
}
