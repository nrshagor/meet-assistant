import type { Metadata } from "next";
import { Anek_Bangla } from "next/font/google";
import Link from "next/link";
import { getUser } from "../lib/session.ts";
import { logout } from "./actions.ts";
import "./globals.css";

// One family that draws Bangla and Latin at matching sizes, since most meetings mix both.
const anek = Anek_Bangla({ subsets: ["bengali", "latin"], variable: "--font-anek" });

export const metadata: Metadata = {
  title: { default: "Meet Assistant", template: "%s | Meet Assistant" },
  description: "Upload a meeting recording and get a summary with everyone's tasks.",
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  return (
    <html lang="en" className={anek.variable}>
      <body>
        <header className="top">
          <Link href={user ? "/app" : "/"} className="brand">Meet Assistant</Link>
          <nav>
            {user ? <>
              <Link href="/app">Meetings</Link>
              <Link href="/billing">Time and billing</Link>
              <Link href="/guide">Guide</Link>
              <Link href="/account">Account</Link>
              {user.is_admin && <Link href="/admin">Admin</Link>}
              <form action={logout}><button className="link">Log out</button></form>
            </> : <>
              <Link href="/#how">How it works</Link>
              <Link href="/#pricing">Pricing</Link>
              <Link href="/login">Log in</Link>
              <Link href="/signup" className="button small">Try free</Link>
            </>}
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
