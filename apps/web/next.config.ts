import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` otherwise writes its own apps/web/AGENTS.md. Agent instructions
  // for this repo are written by hand in the root AGENTS.md.
  agentRules: false,
  // The workspace packages export their TypeScript source, with no build step of their own.
  transpilePackages: ["@rally/db", "@rally/engine", "@rally/ingest"],
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
