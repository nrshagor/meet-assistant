import Link from "next/link";
import { redirect } from "next/navigation";
import { getSettings } from "../../lib/billing.ts";
import { getUser } from "../../lib/session.ts";
import ActionForm from "../action-form.tsx";
import { login } from "../actions.ts";

export const metadata = { title: "Log in" };

export default async function Page({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await getUser()) redirect("/app");
  const [{ reset }, { support }] = await Promise.all([searchParams, getSettings()]);
  return (
    <div className="narrow">
      <h1>Log in</h1>
      {reset && <p className="ok" role="status">Your password was changed. Log in with the new one.</p>}
      <ActionForm action={login} submit="Log in">
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <p>New here? <Link href="/signup">Create an account</Link></p>
      <p className="meta">Forgot your password? Contact {support || "support"} and we will send you a reset link.</p>
    </div>
  );
}
