import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { handleContactMessage as HandleContactMessage } from "@/app/api/contact/route";

const createAdminClientMock = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminClientMock(),
}));

const verifyTurnstileMock = vi.fn();
vi.mock("@/lib/turnstile", () => ({
  verifyTurnstile: (...args: unknown[]) => verifyTurnstileMock(...args),
}));

let handleContactMessage: typeof HandleContactMessage;
beforeAll(async () => {
  ({ handleContactMessage } = await import("@/app/api/contact/route"));
});

function fakeAdmin(insertError: unknown = null) {
  return {
    from: (table: string) => {
      if (table !== "contact_messages") throw new Error(`unexpected table ${table}`);
      return { insert: async () => ({ error: insertError }) };
    },
  };
}

const validInput = {
  name: "Jane Doe",
  email: "jane@example.com",
  message: "Hello, I have a question.",
  turnstileToken: "token",
};

describe("handleContactMessage", () => {
  beforeEach(() => {
    createAdminClientMock.mockReset();
    verifyTurnstileMock.mockReset();
  });

  it("rejects an empty message", async () => {
    const result = await handleContactMessage({ ...validInput, message: "" }, "10.1.0.1");
    expect(result.status).toBe(400);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("rejects when the captcha fails", async () => {
    verifyTurnstileMock.mockResolvedValue(false);
    const result = await handleContactMessage(validInput, "10.1.0.2");
    expect(result.status).toBe(400);
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("stores the message on success", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin());
    const result = await handleContactMessage(validInput, "10.1.0.3");
    expect(result.status).toBe(201);
    expect(result.body).toEqual({ ok: true });
  });

  it("rate limits repeated submissions from the same IP", async () => {
    verifyTurnstileMock.mockResolvedValue(true);
    createAdminClientMock.mockReturnValue(fakeAdmin());
    const ip = "10.1.0.4";
    let last;
    for (let i = 0; i < 6; i++) {
      last = await handleContactMessage(validInput, ip);
    }
    expect(last?.status).toBe(429);
  });
});
