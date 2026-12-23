import { createHash, randomBytes } from "node:crypto";

// Google's OpenID Connect sign-in (authorization code with PKCE).
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token"; // changed only by tests

export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
export const googleOn = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const callback = () => `${appUrl()}/api/auth/google/callback`;

export const OAUTH_COOKIE = "google-login";
export type Attempt = { state: string; nonce: string; verifier: string };

export function startLogin(): { url: string; attempt: Attempt } {
  const random = () => randomBytes(32).toString("base64url");
  const attempt = { state: random(), nonce: random(), verifier: random() };
  const url = `${AUTH_URL}?${new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: callback(), response_type: "code", scope: "openid email profile",
    state: attempt.state, nonce: attempt.nonce, prompt: "select_account",
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"), code_challenge_method: "S256",
  })}`;
  return { url, attempt };
}

export async function finishLogin(code: string, attempt: Attempt) {
  const res = await fetch(TOKEN_URL, {
    method: "POST", signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: callback(), grant_type: "authorization_code", code_verifier: attempt.verifier,
    }),
  });
  const data = await res.json() as { id_token?: string; error?: string };
  if (!res.ok || !data.id_token) throw new Error(`Google token request failed: ${res.status} ${data.error ?? ""}`);
  // The token comes straight from Google over HTTPS, so its claims are checked but its signature need not be.
  const c = JSON.parse(Buffer.from(data.id_token.split(".")[1], "base64url").toString());
  if (!["https://accounts.google.com", "accounts.google.com"].includes(c.iss)) throw new Error("wrong issuer");
  if (c.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error("token is for another app");
  if (c.nonce !== attempt.nonce) throw new Error("wrong nonce");
  if (!(c.exp * 1000 > Date.now())) throw new Error("token expired");
  if (c.email_verified !== true || !c.sub || !c.email) throw new Error("Google email is not verified");
  return { sub: String(c.sub), email: String(c.email), name: String(c.name ?? "") };
}
