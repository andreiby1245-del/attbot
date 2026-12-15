import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["sharp"],
  outputFileTracingIncludes: {
    "/api/update": ["./bot-package/**/*"],
    "/api/update/zip": ["./bot-package/**/*"],
    "/api/github/check": ["./bot-package/**/*"],
    "/api/github/sync": ["./bot-package/**/*"],
    "/api/overview": ["./bot-package/**/*"],
  },
};

export default nextConfig;
