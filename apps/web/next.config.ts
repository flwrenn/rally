import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // `next dev` otherwise writes its own apps/web/AGENTS.md. Agent instructions
  // for this repo are written by hand in the root AGENTS.md.
  agentRules: false,
  // @rally/ingest exports its TypeScript source, with no build step of its own.
  transpilePackages: ["@rally/ingest", "@rally/db", "@rally/engine"],
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
