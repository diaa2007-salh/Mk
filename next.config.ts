import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  agentRules: false,
  poweredByHeader: false,
  reactStrictMode: true,
  serverExternalPackages: ["argon2"],
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
