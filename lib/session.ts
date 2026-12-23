import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { createSession, endSession, SESSION_DAYS, type User, userByToken } from "./auth.ts";

const COOKIE = "session";

// The last address is the one our own reverse proxy added; earlier ones can be faked.
export const clientIp = async () => (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";

export const getUser = cache(async (): Promise<User | null> => userByToken((await cookies()).get(COOKIE)?.value));

export async function requireUser(): Promise<User> {
  return (await getUser()) ?? redirect("/login");
}

/** Every admin page and admin action calls this itself. */
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (!user.is_admin) notFound();
  return user;
}

export async function startSession(userId: string) {
  const secure = (await headers()).get("x-forwarded-proto") === "https";
  (await cookies()).set(COOKIE, await createSession(userId), {
    httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: SESSION_DAYS * 86400,
  });
}

export async function stopSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await endSession(token);
  jar.delete(COOKIE);
}
