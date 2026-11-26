import type { NextConfig } from "next";
const config: NextConfig = {
  distDir: process.env.PH_BUILD_DIR || ".next",
  devIndicators: false,
  outputFileTracingExcludes: {
    "/*": [
      "./.data/**/*",
      "./.env*",
      "./test-results/**/*",
      "./docs/screenshots/**/*",
    ],
  },
  poweredByHeader: false,
  // Com JAVA_API_URL definida, as rotas abaixo passam a ser atendidas pela API Java (backend/).
  // Contas de cliente (/api/auth, /api/client), upload e imagens continuam no próprio site.
  async rewrites() {
    const target = process.env.JAVA_API_URL?.replace(/\/+$/, "");
    if (!target) return [];
    const routes = [
      "me", "login", "logout", "slots", "book", "public", "reservation", "waitlist", "offer",
      "deposit", "payments", "cron", "share", "snapshot", "customers", "catalog", "finance",
      "reports", "growth", "retention", "notifications", "action",
    ];
    return {
      beforeFiles: routes.flatMap((name) => [
        { source: `/api/${name}`, destination: `${target}/api/${name}` },
        { source: `/api/${name}/:rest*`, destination: `${target}/api/${name}/:rest*` },
      ]),
      afterFiles: [],
      fallback: [],
    };
  },
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
