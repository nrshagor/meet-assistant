import Link from "next/link";
import { requireAdmin } from "../../lib/session.ts";

export const metadata = { title: "Admin", robots: { index: false } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <nav className="tabs" aria-label="Admin">
        <Link href="/admin">Overview</Link><Link href="/admin/payments">Payments</Link><Link href="/admin/users">Users</Link>
        <Link href="/admin/plans">Packages</Link><Link href="/admin/coupons">Coupons</Link><Link href="/admin/settings">Settings</Link>
      </nav>
      {children}
    </>
  );
}
