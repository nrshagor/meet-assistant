import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getOrders, getPlans, getSettings } from "../../../../lib/billing.ts";
import { hours } from "../../../../lib/format.ts";
import { requireUser } from "../../../../lib/session.ts";
import Checkout from "./checkout.tsx";

export const metadata = { title: "Buy time" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const [plans, settings, orders] = await Promise.all([getPlans(), getSettings(), getOrders(user.id)]);
  if (orders.some((o) => o.status === "pending")) redirect("/billing");
  const plan = plans.find((p) => String(p.id) === id);
  if (!plan) notFound();
  return (
    <div className="narrow">
      <h1>Buy {plan.name}</h1>
      <p className="lead">{hours(plan.minutes * 60)} of recordings, valid {plan.days} days after approval.</p>
      <Checkout planId={plan.id} price={plan.price} numbers={{ bkash: settings.bkash_number, nagad: settings.nagad_number }} support={settings.support} />
      <p><Link href="/billing">Back to packages</Link></p>
    </div>
  );
}
