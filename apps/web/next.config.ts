import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Lets `npm run dev` resolve Cloudflare bindings (none declared yet) the same way the deployed
// Worker would, so local dev and Cloudflare stay in sync as bindings get added later.
initOpenNextCloudflareForDev();

export default nextConfig;
