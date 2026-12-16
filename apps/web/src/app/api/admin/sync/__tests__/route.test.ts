import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getUserMock, maybeSingleMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  maybeSingleMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: getUserMock },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: maybeSingleMock,
        }),
      }),
    }),
  })),
}));

vi.mock("@/lib/env", () => ({
  serverEnv: vi.fn(() => ({
    GITHUB_DISPATCH_TOKEN: "test-token-should-never-leak",
    GITHUB_REPOSITORY: "acme/coursedeal",
  })),
}));

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/admin/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/admin/sync", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    getUserMock.mockReset();
    maybeSingleMock.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("rejects an unauthenticated caller with 401 and never calls GitHub", async () => {
    getUserMock.mockResolvedValue({ data: { user: null } });
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(jsonRequest({}));

    expect(response.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects an authenticated non-admin with 403 and never calls GitHub", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "user-1" } } });
    maybeSingleMock.mockResolvedValue({ data: null });
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(jsonRequest({}));

    expect(response.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("dispatches the sync workflow with the correct URL, headers and body for an admin", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "admin-1" } } });
    maybeSingleMock.mockResolvedValue({ data: { user_id: "admin-1" } });
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(jsonRequest({ source: "udemy" }));

    expect(response.status).toBe(202);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const call = fetchSpy.mock.calls[0]!;
    const url = call[0] as string;
    const init = call[1] as RequestInit;
    expect(url).toBe("https://api.github.com/repos/acme/coursedeal/actions/workflows/sync.yml/dispatches");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-token-should-never-leak");
    expect(JSON.parse(init.body as string)).toEqual({ ref: "master", inputs: { source: "udemy" } });
  });

  it("defaults source to an empty string when the body omits it", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "admin-1" } } });
    maybeSingleMock.mockResolvedValue({ data: { user_id: "admin-1" } });
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 }));
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(
      new Request("http://localhost/api/admin/sync", { method: "POST" }),
    );

    expect(response.status).toBe(202);
    const init = (fetchSpy.mock.calls[0]![1]) as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ ref: "master", inputs: { source: "" } });
  });

  it("returns a generic error and never leaks the token when GitHub rejects the dispatch", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "admin-1" } } });
    maybeSingleMock.mockResolvedValue({ data: { user_id: "admin-1" } });
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response("bad credentials", { status: 401 }));
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(jsonRequest({}));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(502);
    expect(body.error).not.toContain("test-token-should-never-leak");
  });

  it("returns 502 without throwing when the fetch to GitHub itself fails", async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: "admin-1" } } });
    maybeSingleMock.mockResolvedValue({ data: { user_id: "admin-1" } });
    const fetchSpy = vi.fn(async () => {
      throw new Error("network down, token=test-token-should-never-leak");
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { POST } = await import("../route");
    const response = await POST(jsonRequest({}));
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(502);
    expect(body.error).not.toContain("test-token-should-never-leak");
  });
});
