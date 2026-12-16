import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Disabled for Cloudflare: Cache Components' resume mechanism depends on a setTimeout()
  // behavior the Workers runtime doesn't implement the way Next.js expects, which hangs every
  // request (confirmed live — even fully static pages — until Cloudflare's watchdog kills it
  // with a 500). OpenNext's build warned about this ("Cache Components are not fully supported
  // on Cloudflare yet"); this is that warning turning into an outage. Every page that used
  // `instant`/`connection()` to opt out of prerendering still works without Cache Components —
  // those exports are simply ignored now, which is harmless.
  // cacheComponents: true,
  // partialPrefetching: true,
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
