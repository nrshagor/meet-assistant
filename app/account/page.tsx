import { query } from "../../lib/db.ts";
import { requireUser } from "../../lib/session.ts";
import ActionForm from "../action-form.tsx";
import { changePassword } from "../actions.ts";

export const metadata = { title: "Account" };

export default async function Page() {
  const user = await requireUser();
  const { rows: [{ has }] } = await query<{ has: boolean }>("select password_hash is not null as has from users where id = $1", [user.id]);
  return (
    <div className="narrow">
      <h1>Account</h1>
      <p>{user.name}<br /><span className="meta">{user.email}</span></p>
      <h2>{has ? "Change password" : "Set a password"}</h2>
      {!has && <p className="meta">You log in with Google. Set a password if you also want to log in with your email.</p>}
      <ActionForm action={changePassword} submit={has ? "Change password" : "Set password"}>
        {has && <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>}
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>At least 8 characters</small></label>
      </ActionForm>
    </div>
  );
}
