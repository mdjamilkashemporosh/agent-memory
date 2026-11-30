import type { NextConfig } from "next";

// Base URLs for the Express backends. Override with env vars if your services
// run somewhere other than localhost.
const SHORT_API = process.env.SHORT_API_URL ?? "http://localhost:3000";
const LONG_API = process.env.LONG_API_URL ?? "http://localhost:3001";
const VECTOR_API = process.env.VECTOR_API_URL ?? "http://localhost:3002";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Proxy the backends through this app so the browser never hits them
  // cross-origin (the Express servers do not send CORS headers).
  async rewrites() {
    return [
      { source: "/api/short/:path*", destination: `${SHORT_API}/:path*` },
      { source: "/api/long/:path*", destination: `${LONG_API}/:path*` },
      { source: "/api/vector/:path*", destination: `${VECTOR_API}/:path*` },
    ];
  },
};

export default nextConfig;
