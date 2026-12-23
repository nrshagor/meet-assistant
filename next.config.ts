import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  // Other projects may live in the parent folder. Without this Next may take that folder as the root.
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  async headers() {
    // A meeting link is the only key to its summary, so never leak it.
    return [
      { source: "/:path*", headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
      ] },
      { source: "/m/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};
export default config;
