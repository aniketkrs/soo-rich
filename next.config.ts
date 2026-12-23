import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, experimental: { cpus: 1, workerThreads: true },
  serverExternalPackages: ["@electric-sql/pglite"],
  // Files read at runtime that a deployment's server bundle must carry.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/@electric-sql/pglite/dist/*.{wasm,data}"],
    "/api/card/[token]": ["./public/*.svg"],
    "/docs": ["./docs/*.md"],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
