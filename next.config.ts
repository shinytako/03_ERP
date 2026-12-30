import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: false,
  agentRules: false,
  serverExternalPackages: [
    "argon2",
    "postgres",
    "ioredis",
    "pino",
    "yauzl",
    "read-excel-file",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
  ],
};

export default nextConfig;
