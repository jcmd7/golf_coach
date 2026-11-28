import type { NextConfig } from "next";
const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: "/:path*",
      headers: [{
        key: "Content-Security-Policy",
        // Inference stays on-device. Permit the model/WASM downloads and our
        // own optional metrics API, while blocking the SDK's usage-log host.
        value: `connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com${process.env.NODE_ENV === "development" ? " ws:" : ""};`,
      }],
    }];
  },
};
export default nextConfig;
