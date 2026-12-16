import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { handleCourseRequest as HandleCourseRequest } from "@/app/api/requests/route";

const createAdminClientMock = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminClientMock(),
}));

const verifyTurnstileMock = vi.fn();
vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: (...args: unknown[]) => verifyTurnstileMock(...args),
}));

let handleCourseRequest: typeof HandleCourseRequest;
beforeAll(async () => {
  ({ handleCourseRequest } = await import("@/app/api/requests/route"));
});

function fakeAdmin(opts: { customerError?: unknown; requestError?: unknown } = {}) {
  return {
    from: (table: string) => {
      if (table === "customers") {
        return {
          upsert: () => ({
            select: () => ({
              single: async () => ({
                data: opts.customerError ? null : { id: "cust-1" },
                error: opts.customerError ?? null,
              }),
            }),
          }),
        };
      }
      if (table === "course_requests") {
        return { insert: async () => ({ error: opts.requestError ?? null }) };
      }
      throw new Error(`unexpected table ${table}`);
    },
  };
}

const validInput = {
  email: "student@example.com",
  courseId: "11111111-1111-4111-8111-111111111111",
  facebookProfileUrl: "",
  message: "",
  consent: true,
  turnstileToken: "token",
};

describe("handleCourseRequest", () => {
  beforeEach(() => {
    createAdminClientMock.mockReset();
    verifyTurnstileMock.mockReset();
  });

  it("rejects invalid input before checking the captcha or hitting the database", async () => {
    const result = await handleCourseRequest({ ...validInput, email: "not-an-email" }, "10.0.0.1");
    expect(result.status).toBe(400);
    expect(result.body.ok).toBe(false);
    expect(verifyTurnstileMock).not.toHaveBeenCalled();
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("rejects when consent is not given", async () => {
    const result = await handleCourseRequest({ ...validInput, consent: false }, "10.0.0.2");
    expect(result.status).toBe(400);
  });

  it("rejects when the captcha fails", async () => {
    verifyTurnstileMock.mockResolvedValue(false);
    const result = await handleCourseRequest(validInput, "10.0.0.3");
    expect(result.status).toBe(400);
    expect(result.body).toEqual({ ok: false, error: "Captcha verification failed" });
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("upserts the customer and inserts the request on success", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin());
    const result = await handleCourseRequest(validInput, "10.0.0.4");
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ ok: true });
  });

  it("returns a clear 409 when an open request for this course already exists", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin({ requestError: { code: "23505" } }));
    const result = await handleCourseRequest(validInput, "10.0.0.5");
    expect(result.status).toBe(409);
    expect(result.body.ok).toBe(false);
    if (!result.body.ok) expect(result.body.error).toMatch(/already have an open request/i);
  });

  it("rate limits repeated submissions from the same IP", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin());
    const ip = "10.0.0.6";
    let last;
    for (let i = 0; i < 6; i++) {
      last = await handleCourseRequest(validInput, ip);
    }
    expect(last?.status).toBe(429);
  });
});
