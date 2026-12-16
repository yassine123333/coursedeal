import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { handleInstructorSubmission as HandleInstructorSubmission } from "@/app/api/instructor-submissions/route";

const createAdminClientMock = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminClientMock(),
}));

const verifyTurnstileMock = vi.fn();
vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: (...args: unknown[]) => verifyTurnstileMock(...args),
}));

let handleInstructorSubmission: typeof HandleInstructorSubmission;
beforeAll(async () => {
  ({ handleInstructorSubmission } = await import("@/app/api/instructor-submissions/route"));
});

function fakeAdmin(insertError: unknown = null) {
  return {
    from: (table: string) => {
      if (table !== "instructor_submissions") throw new Error(`unexpected table ${table}`);
      return { insert: async () => ({ error: insertError }) };
    },
  };
}

const validInput = {
  instructorEmail: "instructor@example.com",
  courseUrl: "https://example.com/course",
  title: "Learn Testing",
  attestsOwnership: true,
  turnstileToken: "token",
};

describe("handleInstructorSubmission", () => {
  beforeEach(() => {
    createAdminClientMock.mockReset();
    verifyTurnstileMock.mockReset();
  });

  it("rejects when ownership is not attested", async () => {
    const result = await handleInstructorSubmission({ ...validInput, attestsOwnership: false }, "10.2.0.1");
    expect(result.status).toBe(400);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("rejects a coupon code without an expiry date", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    const result = await handleInstructorSubmission({ ...validInput, couponCode: "SAVE10" }, "10.2.0.2");
    expect(result.status).toBe(400);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("rejects when the captcha fails", async () => {
    verifyTurnstileMock.mockResolvedValue(false);
    const result = await handleInstructorSubmission(validInput, "10.2.0.3");
    expect(result.status).toBe(400);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("stores the submission as pending on success", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin());
    const result = await handleInstructorSubmission(validInput, "10.2.0.4");
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ ok: true });
  });
});
