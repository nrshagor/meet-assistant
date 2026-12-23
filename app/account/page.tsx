import { requireUser } from "../../lib/session.ts";
import ActionForm from "../action-form.tsx";
import { changePassword } from "../actions.ts";

export const metadata = { title: "Account" };

export default async function Page() {
  const user = await requireUser();
  return (
    <div className="narrow">
      <h1>Account</h1>
      <p>{user.name}<br /><span className="meta">{user.email}</span></p>
      <h2>Change password</h2>
      <ActionForm action={changePassword} submit="Change password">
        <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>At least 8 characters</small></label>
      </ActionForm>
    </div>
  );
}
