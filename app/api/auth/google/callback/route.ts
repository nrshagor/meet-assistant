import { cookies } from "next/headers";
import { googleUser } from "../../../../../lib/auth.ts";
import { UserError } from "../../../../../lib/errors.ts";
import { appUrl, type Attempt, finishLogin, googleOn, OAUTH_COOKIE } from "../../../../../lib/google.ts";
import { startSession } from "../../../../../lib/session.ts";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const back = (reason: string) => Response.redirect(`${appUrl()}/login?google=${reason}`);
  if (!googleOn()) return back("failed");
  const jar = await cookies();
  const saved = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/auth/google" });
  const q = new URL(req.url).searchParams;
  if (q.get("error")) return back("cancelled");
  try {
    const attempt = JSON.parse(saved ?? "null") as Attempt | null;
    const code = q.get("code");
    if (!attempt || !code || q.get("state") !== attempt.state) return back("failed");
    await startSession(await googleUser(await finishLogin(code, attempt)));
  } catch (e) {
    console.error("google login:", (e as Error).message);
    return back(e instanceof UserError ? "refused" : "failed");
  }
  return Response.redirect(`${appUrl()}/app`);
}
