import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { query, tx } from "./db.ts";
import { UserError } from "./errors.ts";

export type User = { id: string; email: string; name: string; is_admin: boolean };
export const SESSION_DAYS = 30;
const RESET_HOURS = 24;

const COST: ScryptOptions = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize("NFKC"), salt, 32, COST, (e, key) => (e ? reject(e) : resolve(key))));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(".").map((p) => Buffer.from(p, "base64"));
  return timingSafeEqual(await derive(password, salt), key);
}

// Only hashes are stored, so a leaked database does not contain usable login tokens.
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function checkPassword(password: string) {
  if (password.length < 8) throw new UserError("Use at least 8 characters for the password.");
  if (password.length > 200) throw new UserError("This password is too long.");
}

/** Counts an event and refuses when there were too many. Keys hold a keyed hash, never a raw IP or email. */
export async function limit(kind: string, value: string, max: number, minutes: number, message: string) {
  const key = `${kind}:${createHmac("sha256", process.env.APP_SECRET || "dev").update(value).digest("hex")}`;
  await tx(async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtext($1))", [key]);
    const { rows } = await db.query(
      "select count(*)::int as n from rate_events where key = $1 and created_at > now() - make_interval(mins => $2)", [key, minutes]);
    if (rows[0].n >= max) throw new UserError(message);
    await db.query("insert into rate_events (key) values ($1)", [key]);
  });
}

export async function createUser(input: { name: string; email: string; password: string }): Promise<string> {
  const name = input.name.trim().slice(0, 80);
  const email = normalizeEmail(input.email);
  if (!name) throw new UserError("Enter your name.");
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError("Enter a valid email address.");
  checkPassword(input.password);
  const { rows } = await query<{ id: string }>(
    "insert into users (name, email, password_hash) values ($1, $2, $3) on conflict (email) do nothing returning id",
    [name, email, await hashPassword(input.password)]);
  if (!rows[0]) throw new UserError("There is already an account with this email. Log in instead.");
  return rows[0].id;
}

let dummy: Promise<string> | undefined;

export async function checkLogin(email: string, password: string): Promise<string> {
  const { rows: [user] } = await query<{ id: string; password_hash: string | null; blocked: boolean }>(
    "select id, password_hash, blocked from users where email = $1", [normalizeEmail(email)]);
  // Do the same work for an unknown email, so response time does not reveal who has an account.
  const ok = await verifyPassword(password.slice(0, 200), user?.password_hash ?? await (dummy ??= hashPassword("x")));
  if (!user?.password_hash || !ok) throw new UserError("The email or password is wrong.");
  if (user.blocked) throw new UserError("This account is blocked. Contact support.");
  return user.id;
}

/** Finds or creates the account for a Google identity whose email Google has verified. */
export async function googleUser(g: { sub: string; email: string; name: string }): Promise<string> {
  const email = normalizeEmail(g.email);
  return tx(async (db) => {
    await db.query("select pg_advisory_xact_lock(hashtext($1))", [`google:${email}`]);
    let { rows: [user] } = await db.query("select id, blocked from users where google_id = $1", [g.sub]);
    if (!user) {
      ({ rows: [user] } = await db.query("select id, blocked, google_id from users where email = $1 for update", [email]));
      if (user?.google_id) throw new UserError("This email is connected to a different Google account. Contact support.");
      if (user) {
        // We never checked who opened this account with that email. Google just proved who owns it,
        // so drop the old password and logins: a stranger may have set them up in advance.
        await db.query("update users set google_id = $2, password_hash = null where id = $1", [user.id, g.sub]);
        await db.query("delete from sessions where user_id = $1", [user.id]);
        await db.query("delete from password_resets where user_id = $1", [user.id]);
      } else {
        ({ rows: [user] } = await db.query("insert into users (name, email, google_id) values ($1, $2, $3) returning id, false as blocked",
          [g.name.trim().slice(0, 80) || email.split("@")[0], email, g.sub]));
      }
    }
    if (user.blocked) throw new UserError("This account is blocked. Contact support.");
    // Only here, never for password sign-up: Google has proved that this person owns the address.
    if (process.env.ADMIN_EMAIL && email === normalizeEmail(process.env.ADMIN_EMAIL)) {
      await db.query("update users set is_admin = true where id = $1", [user.id]);
    }
    return user.id as string;
  });
}

export async function createSession(userId: string): Promise<string> {
  const token = newToken();
  await query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), userId, SESSION_DAYS]);
  return token;
}

export async function userByToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const { rows } = await query<User>(
    `select u.id, u.email, u.name, u.is_admin from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now() and not u.blocked`, [hashToken(token)]);
  return rows[0] ?? null;
}

export const endSession = (token: string) => query("delete from sessions where token_hash = $1", [hashToken(token)]);

/** Changing the password logs out every device. */
export async function setPassword(userId: string, password: string) {
  checkPassword(password);
  const hash = await hashPassword(password);
  await tx(async (db) => {
    await db.query("update users set password_hash = $2 where id = $1", [userId, hash]);
    await db.query("delete from sessions where user_id = $1", [userId]);
    await db.query("delete from password_resets where user_id = $1", [userId]);
  });
}

export async function changePassword(userId: string, current: string, next: string) {
  const { rows: [user] } = await query<{ password_hash: string | null }>("select password_hash from users where id = $1", [userId]);
  // Someone who signed up with Google has no password yet and is setting the first one.
  if (!user || (user.password_hash && !await verifyPassword(current.slice(0, 200), user.password_hash))) throw new UserError("The current password is wrong.");
  await setPassword(userId, next);
}

export async function createReset(userId: string): Promise<string> {
  const token = newToken();
  await tx(async (db) => {
    await db.query("delete from password_resets where user_id = $1", [userId]);
    await db.query("insert into password_resets values ($1, $2, now() + make_interval(hours => $3))", [hashToken(token), userId, RESET_HOURS]);
  });
  return token;
}

export async function useReset(token: string, password: string) {
  checkPassword(password);
  const { rows } = await query<{ user_id: string }>(
    "delete from password_resets where token_hash = $1 and expires_at > now() returning user_id", [hashToken(token)]);
  if (!rows[0]) throw new UserError("This link has expired or was already used. Ask support for a new one.");
  await setPassword(rows[0].user_id, password);
}
