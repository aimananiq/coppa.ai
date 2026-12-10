import type { NextConfig } from "next";

// Cache Components is intentionally disabled for the foundation phase.
// Nearly every route is tenant- and session-scoped, so prerendered shells add
// complexity without benefit yet. See docs/DECISIONS.md (ADR-004).
const nextConfig: NextConfig = {
  // E2E builds use their own directory so `pnpm test:e2e` never rewrites the `.next` cache of a running
  // `pnpm dev` (that corrupted Turbopack's HMR state and made the dev site reload in a loop).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["bullmq", "ioredis", "exceljs", "unpdf", "mammoth", "pdfmake", "docxtemplater", "pizzip"],
  // Runtime agent skills and the PDF fonts are read from disk at runtime: ship them with the standalone build.
  outputFileTracingIncludes: {
    "/api/**/*": ["./src/lib/agents/skills/**/SKILL.md", "./node_modules/pdfmake/fonts/**/*", "./src/lib/whatsapp/standards/*.txt"],
    "/workspace/**/*": ["./src/lib/agents/skills/**/SKILL.md"],
  },
  experimental: {
    // Knowledge uploads are up to 10 MB plus multipart overhead; the proxy buffers request bodies.
    proxyClientMaxBodySize: "11mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
