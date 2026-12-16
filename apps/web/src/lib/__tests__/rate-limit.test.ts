import { describe, expect, it } from "vitest";

import { rateLimit } from "@/lib/rate-limit";

describe("rateLimit", () => {
  it("allows up to the limit, then rejects", () => {
    const key = "test-key-1";
    for (let i = 0; i < 3; i++) {
      expect(rateLimit(key, 3, 60_000).ok).toBe(true);
    }
    expect(rateLimit(key, 3, 60_000).ok).toBe(false);
  });

  it("tracks separate keys independently", () => {
    expect(rateLimit("test-key-2a", 1, 60_000).ok).toBe(true);
    expect(rateLimit("test-key-2b", 1, 60_000).ok).toBe(true);
    expect(rateLimit("test-key-2a", 1, 60_000).ok).toBe(false);
  });

  it("reports remaining hits", () => {
    const key = "test-key-3";
    expect(rateLimit(key, 2, 60_000).remaining).toBe(1);
    expect(rateLimit(key, 2, 60_000).remaining).toBe(0);
    expect(rateLimit(key, 2, 60_000).remaining).toBe(0);
  });
});
