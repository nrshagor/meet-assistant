import { hours, taka, usedTime } from "../lib/format.ts";
import type { Order, Plan } from "../lib/billing.ts";

export function Meter({ used, total, label }: { used: number; total: number; label?: string }) {
  return <meter className={total - used < total * 0.1 ? "low" : ""} min={0} max={total || 1} value={used} aria-label={label ?? "Time used"}>{usedTime(used)} of {hours(total)}</meter>;
}

export function PlanCard({ plan, children }: { plan: Plan; children?: React.ReactNode }) {
  return (
    <div className="plan">
      <h3>{plan.name}</h3>
      <p className="price">{taka(plan.price)}</p>
      <p><b>{hours(plan.minutes * 60)}</b> of recordings, valid {plan.days} days</p>
      <p className="meta">{plan.description}{plan.description && ". "}About {taka(Math.round((plan.price / plan.minutes) * 60))} per hour.</p>
      {children}
    </div>
  );
}

const STATUS: Record<Order["status"], string> = { pending: "Waiting for approval", approved: "Paid", rejected: "Not accepted", cancelled: "Cancelled" };
export const Status = ({ status }: { status: Order["status"] }) => <span className={`tag ${status}`}>{STATUS[status]}</span>;
