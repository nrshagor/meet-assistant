import { getSettings } from "../../../lib/billing.ts";
import { requireAdmin } from "../../../lib/session.ts";
import ActionForm from "../../action-form.tsx";
import { updateSettings } from "../actions.ts";

export default async function Page() {
  await requireAdmin();
  const s = await getSettings();
  return (
    <div className="narrow">
      <h1>Settings</h1>
      <ActionForm action={updateSettings} submit="Save settings">
        <label>bKash number<input name="bkash_number" inputMode="tel" defaultValue={s.bkash_number} placeholder="01XXXXXXXXX" /><small>Customers send money here. Leave empty to turn bKash off.</small></label>
        <label>Nagad number<input name="nagad_number" inputMode="tel" defaultValue={s.nagad_number} placeholder="01XXXXXXXXX" /></label>
        <label>Support contact<input name="support" defaultValue={s.support} placeholder="Email or WhatsApp number" maxLength={120} /><small>Shown on the login and payment pages.</small></label>
        <label>Free minutes for each user every 30 days<input name="free_minutes" type="number" min={0} defaultValue={s.free_minutes} required /><small>A change applies when a user&apos;s next free period starts. 0 turns free time off.</small></label>
        <label>Your monthly costs in taka<input name="monthly_costs" type="number" min={0} defaultValue={s.monthly_costs} required /><small>Server, marketing and your own salary together. Used for the profit on the Overview page. Gemini is counted separately.</small></label>
        <label>Taka for one dollar<input name="usd_rate" type="number" min={1} defaultValue={s.usd_rate} required /></label>
      </ActionForm>
    </div>
  );
}
