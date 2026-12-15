import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["sharp"],
  outputFileTracingIncludes: {
    "/api/**/*": ["./bot-package/**/*", "./public/samples/**/*", "./src/data/**/*"],
  },
};

export default nextConfig;
