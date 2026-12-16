import { describe, expect, it } from "vitest";

import { isOpenRequestStatus, resolveStatusFilter } from "@/lib/admin-requests";

describe("resolveStatusFilter", () => {
  it("defaults to open when no status param is present", () => {
    expect(resolveStatusFilter(undefined)).toBe("open");
  });

  it("defaults to open for an empty string", () => {
    expect(resolveStatusFilter("")).toBe("open");
  });

  it("passes through a recognized filter", () => {
    expect(resolveStatusFilter("completed")).toBe("completed");
    expect(resolveStatusFilter("all")).toBe("all");
  });

  it("defaults to open when given an array (shouldn't happen for a single-value param)", () => {
    expect(resolveStatusFilter(["completed", "all"])).toBe("open");
  });
});

describe("isOpenRequestStatus", () => {
  it("treats new, in_progress and contacted as open", () => {
    expect(isOpenRequestStatus("new")).toBe(true);
    expect(isOpenRequestStatus("in_progress")).toBe(true);
    expect(isOpenRequestStatus("contacted")).toBe(true);
  });

  it("treats completed, cancelled and rejected as not open", () => {
    expect(isOpenRequestStatus("completed")).toBe(false);
    expect(isOpenRequestStatus("cancelled")).toBe(false);
    expect(isOpenRequestStatus("rejected")).toBe(false);
  });
});
