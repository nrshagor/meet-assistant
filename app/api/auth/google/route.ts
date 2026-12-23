import { cookies } from "next/headers";
import { appUrl, googleOn, OAUTH_COOKIE, startLogin } from "../../../../lib/google.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!googleOn()) return Response.redirect(`${appUrl()}/login`);
  const { url, attempt } = startLogin();
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify(attempt), {
    httpOnly: true, sameSite: "lax", secure: appUrl().startsWith("https:"), path: "/api/auth/google", maxAge: 600,
  });
  return Response.redirect(url);
}
