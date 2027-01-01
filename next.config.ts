import type { NextConfig } from "next";

const buildTimestamp = new Date().toISOString();

const nextConfig: NextConfig = {
  generateBuildId: async () => process.env.VERCEL_GIT_COMMIT_SHA ?? buildTimestamp.replace(/[^0-9]/g, ""),
  env: {
    NEXT_PUBLIC_BUILD_TIMESTAMP: buildTimestamp,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Pragma",
            value: "no-cache",
          },
          {
            key: "Expires",
            value: "0",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              // https: keeps Cloudflare Turnstile (challenges.cloudflare.com),
              // Reown/AppKit, WalletConnect and RPC providers working.
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data:",
              "connect-src 'self' https: wss:",
              "frame-src 'self' https:",
              "worker-src 'self' blob:",
              "manifest-src 'self'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
