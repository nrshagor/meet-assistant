import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "../../lib/session.ts";
import ActionForm from "../action-form.tsx";
import { signup } from "../actions.ts";
import GoogleButton from "../google-button.tsx";

export const metadata = { title: "Create an account" };

export default async function Page() {
  if (await getUser()) redirect("/app");
  return (
    <div className="narrow">
      <h1>Create your account</h1>
      <GoogleButton />
      <ActionForm action={signup} submit="Create account">
        <label>Name<input name="name" autoComplete="name" required maxLength={80} /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>At least 8 characters</small></label>
      </ActionForm>
      <p>Already have an account? <Link href="/login">Log in</Link></p>
    </div>
  );
}
