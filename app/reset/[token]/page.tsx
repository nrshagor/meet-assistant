import ActionForm from "../../action-form.tsx";
import { resetPassword } from "../../actions.ts";

export const metadata = { title: "New password", robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return (
    <div className="narrow">
      <h1>Choose a new password</h1>
      <ActionForm action={resetPassword} submit="Save password">
        <input type="hidden" name="token" value={(await params).token} />
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>At least 8 characters</small></label>
      </ActionForm>
    </div>
  );
}
