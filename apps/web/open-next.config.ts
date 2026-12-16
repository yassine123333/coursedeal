// OpenNext config for Cloudflare Workers. No R2 incremental cache or image-optimization binding
// yet — the app doesn't use ISR/revalidation (every data-backed page reads live per request,
// see `instant = false` / `connection()` across app/*) or next/image (course images come from
// arbitrary external hosts, so a plain <img> is used instead). Add those bindings in
// wrangler.jsonc if that changes.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
