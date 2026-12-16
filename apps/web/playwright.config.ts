import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  // The mock Supabase URL (an unused local port) fails instantly, but @supabase/supabase-js
  // retries a failed request a few times with backoff before giving up (~7s total) — sound
  // production resilience against a transient blip, but it means every DB-touching page pays
  // that cost once (or twice, e.g. search's FTS-then-ilike fallback) against a backend that's
  // *permanently* unreachable here. Give assertions and tests enough headroom rather than
  // fighting a resilience feature we want to keep.
  expect: { timeout: 25_000 },
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3100",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run start -- -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "mock-anon-key",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
      SUPABASE_SERVICE_ROLE_KEY: "mock-service-role-key",
      TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA",
    },
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
});
