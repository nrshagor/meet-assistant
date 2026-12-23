import type { Metadata } from "next";
import { Anek_Bangla } from "next/font/google";
import Link from "next/link";
import "./globals.css";

// One family that draws Bangla and Latin at matching sizes, since most meetings mix both.
const anek = Anek_Bangla({ subsets: ["bengali", "latin"], variable: "--font-anek" });

export const metadata: Metadata = {
  title: "Meet Assistant",
  description: "Upload a meeting recording and get a summary with everyone's tasks.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={anek.variable}>
      <body>
        <header className="top"><Link href="/">Meet Assistant</Link></header>
        <main>{children}</main>
      </body>
    </html>
  );
}
