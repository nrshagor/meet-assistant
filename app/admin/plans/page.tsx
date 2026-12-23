import { getPlans, type Plan } from "../../../lib/billing.ts";
import { requireAdmin } from "../../../lib/session.ts";
import ActionForm from "../../action-form.tsx";
import { savePlan } from "../actions.ts";

function Fields({ plan }: { plan?: Plan }) {
  return (
    <>
      {plan && <input type="hidden" name="id" value={plan.id} />}
      <label>Name<input name="name" defaultValue={plan?.name} required maxLength={40} /></label>
      <label>Price in taka<input name="price" type="number" min={0} defaultValue={plan?.price} required /></label>
      <label>Hours<input name="hours" type="number" min={1} defaultValue={plan && Math.round(plan.minutes / 60)} required /></label>
      <label>Valid for days<input name="days" type="number" min={1} defaultValue={plan?.days ?? 30} required /></label>
      <label>Description<input name="description" defaultValue={plan?.description} maxLength={100} /></label>
      <label className="check"><input name="active" type="checkbox" defaultChecked={plan?.active ?? true} /> On sale</label>
    </>
  );
}

export default async function Page() {
  await requireAdmin();
  const plans = await getPlans(true);
  return (
    <>
      <h1>Packages</h1>
      <p className="meta">Changes apply to new purchases only. Time that was already bought stays the same.</p>
      {plans.map((p) => <div className="card" key={p.id}><ActionForm action={savePlan} submit="Save" className="form fields"><Fields plan={p} /></ActionForm></div>)}
      <h2>New package</h2>
      <div className="card"><ActionForm action={savePlan} submit="Add package" className="form fields"><Fields /></ActionForm></div>
    </>
  );
}
