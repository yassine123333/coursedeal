import { describe, expect, it } from "vitest";

import { PAGE_SIZE, resolvePage } from "@/lib/pagination";

describe("resolvePage", () => {
  it("defaults to page 1 with no query param", () => {
    const result = resolvePage(undefined, 100);
    expect(result.page).toBe(1);
    expect(result.from).toBe(0);
    expect(result.to).toBe(PAGE_SIZE - 1);
  });

  it("computes totalPages from the count and page size", () => {
    const result = resolvePage("1", 25, 10);
    expect(result.totalPages).toBe(3);
  });

  it("computes the range for a later page", () => {
    const result = resolvePage("2", 25, 10);
    expect(result.page).toBe(2);
    expect(result.from).toBe(10);
    expect(result.to).toBe(19);
  });

  it("clamps a page past the end down to the last page", () => {
    const result = resolvePage("99", 25, 10);
    expect(result.page).toBe(3);
  });

  it("falls back to page 1 for non-numeric input", () => {
    const result = resolvePage("not-a-number", 25, 10);
    expect(result.page).toBe(1);
  });

  it("falls back to page 1 for zero or negative input", () => {
    expect(resolvePage("0", 25, 10).page).toBe(1);
    expect(resolvePage("-5", 25, 10).page).toBe(1);
  });

  it("handles an empty result set without dividing by zero", () => {
    const result = resolvePage("1", 0, 10);
    expect(result.totalPages).toBe(1);
    expect(result.page).toBe(1);
  });

  it("takes the first value when the param is repeated", () => {
    const result = resolvePage(["2", "3"], 25, 10);
    expect(result.page).toBe(2);
  });
});
