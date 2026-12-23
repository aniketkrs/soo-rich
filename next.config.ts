import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, experimental: { cpus: 1, workerThreads: true },
  serverExternalPackages: ["@electric-sql/pglite"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
