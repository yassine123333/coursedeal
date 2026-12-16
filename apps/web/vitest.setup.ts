import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://mock.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "mock-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "mock-service-role-key";
