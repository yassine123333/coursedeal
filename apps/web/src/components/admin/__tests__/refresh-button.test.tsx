import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RefreshButton } from "@/components/admin/refresh-button";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("RefreshButton", () => {
  it("shows success and sends the source after the dispatch is accepted", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 202 }),
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    render(<RefreshButton source="udemy" />);
    await user.click(screen.getByRole("button", { name: "Refresh now" }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/sync started/i));

    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ source: "udemy" });
  });

  it("shows the server's error message when the dispatch is rejected", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify({ error: "Not an admin" }), { status: 403 }),
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    render(<RefreshButton />);
    await user.click(screen.getByRole("button", { name: "Refresh now" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Not an admin"));
  });

  it("shows a generic error when the request itself fails", async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn(async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;

    render(<RefreshButton />);
    await user.click(screen.getByRole("button", { name: "Refresh now" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/could not reach the server/i));
  });

  it("sends an empty source when none is given", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response(null, { status: 202 }),
    );
    global.fetch = fetchSpy as unknown as typeof fetch;

    render(<RefreshButton />);
    await user.click(screen.getByRole("button", { name: "Refresh now" }));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ source: "" });
  });
});
