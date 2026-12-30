import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Nonce CSP requires per-request rendering. Cache Components / PPR
  // would emit a static shell whose scripts cannot receive the nonce.
  cacheComponents: false,
};

export default nextConfig;
