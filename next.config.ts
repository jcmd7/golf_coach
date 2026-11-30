import type { NextConfig } from "next";
const buildDirectory = process.env.FAIRWAY_BUILD_DIR || ".next";
if (!/^\.next(?:-[a-z-]+)?$/.test(buildDirectory))
  throw new Error("Invalid Fairway build directory.");
const nextConfig: NextConfig = {
  distDir: buildDirectory,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            // Model and runtime are versioned same-origin assets. Vendor telemetry stays blocked.
            value: `connect-src 'self'${process.env.NODE_ENV === "development" ? " ws:" : ""};`,
          },
        ],
      },
      {
        source: "/vision/v1/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
