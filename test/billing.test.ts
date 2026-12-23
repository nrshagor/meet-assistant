// Needs an empty throwaway database: npm run test:db starts one in Docker.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, before } from "node:test";
import * as auth from "../lib/auth.ts";
import * as b from "../lib/billing.ts";
import { pool, query } from "../lib/db.ts";

before(async () => b.saveSettings({ ...await b.getSettings(), free_minutes: "60" }));
after(() => pool.end());
let n = 0;
const user = () => auth.createUser({ name: "T", email: `t${++n}@example.com`, password: "password1" });
const pay = (total: number, trxId = `TRX${String(++n).padStart(6, "0")}`, coupon = "") =>
  ({ planId: 1, coupon, expectedTotal: total, method: "bkash", sender: "01711-111111", trxId });
const orderOf = async (id: string) => (await b.getOrders(id))[0];
const coupon = (code: string, kind: string, amount: number, max: number | null = null, expires: string | null = null) =>
  query("insert into coupons (code, kind, amount, max_uses, expires_at) values ($1,$2,$3,$4,$5)", [code, kind, amount, max, expires]);

test("accounts: login, sessions, block, reset", async () => {
  const id = await auth.createUser({ name: "Rahim", email: " Rahim@Example.com ", password: "correct horse" });
  await assert.rejects(auth.createUser({ name: "X", email: "rahim@example.com", password: "password1" }), /already an account/);
  await assert.rejects(auth.createUser({ name: "X", email: "bad", password: "password1" }), /valid email/);
  await assert.rejects(auth.createUser({ name: "X", email: "a@b.co", password: "short" }), /8 characters/);
  await assert.rejects(auth.checkLogin("rahim@example.com", "wrong"), /wrong/);
  await assert.rejects(auth.checkLogin("nobody@example.com", "wrong"), /wrong/);
  assert.equal(await auth.checkLogin("RAHIM@example.com", "correct horse"), id);
  const token = await auth.createSession(id);
  assert.equal((await auth.userByToken(token))?.id, id);
  assert.equal(await auth.userByToken(token + "x"), null);
  await query("update users set blocked = true where id = $1", [id]);
  assert.equal(await auth.userByToken(token), null);
  await assert.rejects(auth.checkLogin("rahim@example.com", "correct horse"), /blocked/);
  await query("update users set blocked = false where id = $1", [id]);
  const reset = await auth.createReset(id);
  await auth.useReset(reset, "new password");
  assert.equal(await auth.userByToken(token), null, "reset logs out old sessions");
  await assert.rejects(auth.useReset(reset, "new password"), /already used/);
  assert.equal(await auth.checkLogin("rahim@example.com", "new password"), id);
});

test("rate limit holds under parallel requests", async () => {
  const r = await Promise.allSettled(Array.from({ length: 10 }, () => auth.limit("t", "ip", 3, 10, "slow down")));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 3);
});

test("free time is given once per 30 days, even in parallel", async () => {
  const u = await user();
  await Promise.all(Array.from({ length: 5 }, () => b.getBalance(u)));
  let bal = await b.getBalance(u);
  assert.deepEqual([bal.credits.length, bal.left, bal.paid], [1, 3600, false]);
  await query("update credits set expires_at = now() where user_id = $1", [u]);
  bal = await b.getBalance(u);
  assert.deepEqual([bal.credits.length, bal.left], [1, 3600]);
});

test("no free time when it is turned off", async () => {
  await b.saveSettings({ ...await b.getSettings(), free_minutes: "0" });
  const bal = await b.getBalance(await user());
  await b.saveSettings({ ...await b.getSettings(), free_minutes: "60" });
  assert.deepEqual([bal.credits.length, bal.left], [0, 0]);
});

test("charging uses the earliest-expiring time, never twice, and refunds exactly", async () => {
  const u = await user();
  await b.getBalance(u);
  await b.addAdminTime(u, 60, 60, "");
  const m = randomUUID();
  await Promise.all([b.charge(u, m, 5000), b.charge(u, m, 5000)]);
  let bal = await b.getBalance(u);
  assert.deepEqual(bal.credits.map((c) => c.seconds_used), [3600, 1400]);
  assert.deepEqual(await b.charge(u, randomUUID(), 2201), { ok: false, left: 2200 });
  await b.refund(u, m);
  await b.refund(u, m);
  assert.equal((await b.getBalance(u)).used, 0);
  const r = await Promise.all(Array.from({ length: 4 }, () => b.charge(u, randomUUID(), 3000)));
  assert.equal(r.filter((x) => x.ok).length, 2, "parallel meetings cannot overspend");
});

test("an order gives time once, after approval only", async () => {
  const u = await user(), admin = await user();
  await b.getBalance(u);
  const { rows: [m] } = await query<{ id: string }>(
    "insert into meetings (user_id, status, file_name, language, expires_at) values ($1,'done','a','auto', now() + interval '1 hour') returning id", [u]);
  assert.equal((await b.createOrder(u, pay(299, "abc 123 xyz"))).status, "pending");
  assert.equal((await b.getBalance(u)).left, 3600);
  await assert.rejects(b.createOrder(u, pay(299)), /waiting for approval/);
  const other = await user();
  await assert.rejects(b.createOrder(other, pay(299, "ABC123XYZ")), /already used/);
  const o = await orderOf(u);
  const r = await Promise.allSettled([b.approveOrder(o.id, admin), b.approveOrder(o.id, admin)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(b.rejectOrder(o.id, admin, ""), /already handled/);
  const bal = await b.getBalance(u);
  assert.deepEqual([bal.left, bal.paid], [3600 + 300 * 60, true]);
  assert.equal((await query("select expires_at from meetings where id = $1", [m.id])).rows[0].expires_at, null, "paid users keep summaries");
  await b.expireUnpaidMeetings();
  assert.equal((await query("select expires_at from meetings where id = $1", [m.id])).rows[0].expires_at, null);
  await query("update credits set expires_at = now() - interval '31 days' where user_id = $1", [u]);
  await b.expireUnpaidMeetings();
  assert.ok((await query("select expires_at from meetings where id = $1", [m.id])).rows[0].expires_at);
});

test("a rejected transaction ID can be sent again", async () => {
  const u = await user(), admin = await user();
  await b.createOrder(u, pay(299, "REJECT001"));
  await b.rejectOrder((await orderOf(u)).id, admin, "Not received");
  assert.equal((await b.createOrder(u, pay(299, "REJECT001"))).status, "pending");
  await b.cancelOrder((await orderOf(u)).id, admin);
  assert.equal((await orderOf(u)).status, "pending", "other people cannot cancel it");
});

test("payment details and price are checked", async () => {
  const u = await user();
  await assert.rejects(b.createOrder(u, pay(1)), /price has changed/);
  await assert.rejects(b.createOrder(u, pay(299, "x")), /TrxID/);
  await assert.rejects(b.createOrder(u, { ...pay(299), sender: "123" }), /11-digit/);
  await assert.rejects(b.createOrder(u, { ...pay(299), method: "constructor" }), /how you paid/);
});

test("coupons: discount, limits, expiry, free order", async () => {
  await coupon("HALF", "percent", 50, 2);
  await coupon("BIG", "taka", 5000);
  await coupon("OLD", "percent", 10, null, "2020-01-01");
  const u = await user();
  assert.deepEqual((await b.quote(u, 1, " half ")).total, 150);
  for (const bad of ["OLD", "NOPE"]) await assert.rejects(b.quote(u, 1, bad), /not valid/);
  const buyers = await Promise.all([user(), user(), user(), user()]);
  const r = await Promise.allSettled(buyers.map((x) => b.createOrder(x, pay(150, undefined, "HALF"))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 2, "parallel buyers cannot pass the limit");
  assert.equal((await b.createOrder(u, { ...pay(0, "", "BIG"), sender: "" })).status, "approved");
  assert.equal((await b.getBalance(u)).paid, true);
  await assert.rejects(b.quote(u, 1, "BIG"), /already used/);
});

test("Google login: new account, same account again, and safe linking", async () => {
  const g = { sub: "g1", email: "Sumi@Gmail.com", name: "Sumi" };
  const ids = await Promise.all([auth.googleUser(g), auth.googleUser(g)]);
  assert.equal(ids[0], ids[1]);
  assert.equal(await auth.googleUser({ ...g, email: "renamed@gmail.com" }), ids[0], "matched by Google ID, not email");
  await assert.rejects(auth.checkLogin("sumi@gmail.com", "x"), /wrong/, "no password means no password login");
  await assert.rejects(auth.googleUser({ ...g, sub: "g2" }), /different Google account/);
  await auth.changePassword(ids[0], "", "first password");
  assert.equal(await auth.checkLogin("sumi@gmail.com", "first password"), ids[0]);
  await assert.rejects(auth.changePassword(ids[0], "", "second password"), /current password/);

  const early = await auth.createUser({ name: "Stranger", email: "victim@gmail.com", password: "strangers-pass" });
  const token = await auth.createSession(early);
  assert.equal(await auth.googleUser({ sub: "g3", email: "victim@gmail.com", name: "V" }), early);
  assert.equal(await auth.userByToken(token), null, "old sessions end");
  await assert.rejects(auth.checkLogin("victim@gmail.com", "strangers-pass"), /wrong/, "old password ends");
  await query("update users set blocked = true where id = $1", [early]);
  await assert.rejects(auth.googleUser({ sub: "g3", email: "victim@gmail.com", name: "V" }), /blocked/);
});

test("ADMIN_EMAIL becomes admin through Google only", async () => {
  process.env.ADMIN_EMAIL = "Owner@Gmail.com";
  const isAdmin = async (id: string) => (await query("select is_admin from users where id = $1", [id])).rows[0].is_admin;
  const id = await auth.createUser({ name: "O", email: "owner@gmail.com", password: "password1" });
  await auth.checkLogin("owner@gmail.com", "password1");
  assert.equal(await isAdmin(id), false, "a password sign-up proves nothing");
  assert.equal(await auth.googleUser({ sub: "o1", email: "owner@gmail.com", name: "O" }), id);
  assert.equal(await isAdmin(id), true);
  assert.equal(await isAdmin(await auth.googleUser({ sub: "o2", email: "other@gmail.com", name: "X" })), false);
  delete process.env.ADMIN_EMAIL;
});
