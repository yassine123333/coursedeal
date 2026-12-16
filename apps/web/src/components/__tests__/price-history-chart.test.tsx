import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PriceHistoryChart } from "@/components/price-history-chart";
import type { PriceHistoryRow } from "@/lib/supabase/types";

function row(overrides: Partial<PriceHistoryRow>): PriceHistoryRow {
  return {
    kind: "list",
    amount: 100,
    currency: "USD",
    coupon_code: null,
    coupon_expires_at: null,
    verified_at: null,
    observed_at: "2026-01-01T00:00:00Z",
    source_name: "Acme",
    ...overrides,
  };
}

describe("PriceHistoryChart", () => {
  it("shows an empty state with no history", () => {
    render(<PriceHistoryChart history={[]} />);
    expect(screen.getByText("No price history recorded yet.")).toBeInTheDocument();
  });

  it("renders one table row per history point, oldest history included", () => {
    const history = [
      row({ kind: "list", amount: 100, observed_at: "2026-01-01T00:00:00Z" }),
      row({ kind: "advertised", amount: 80, observed_at: "2026-02-01T00:00:00Z" }),
      row({ kind: "verified", amount: 75, observed_at: "2026-03-01T00:00:00Z", verified_at: "2026-03-01T00:00:00Z" }),
    ];
    render(<PriceHistoryChart history={history} />);
    const table = screen.getByRole("table");
    const rows = table.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(3);
  });

  it("never labels an advertised row as verified, even when it has a coupon", () => {
    const history = [row({ kind: "advertised", amount: 50, coupon_code: "SAVE10", coupon_expires_at: "2099-01-01T00:00:00Z" })];
    render(<PriceHistoryChart history={history} />);
    // The legend always lists all three series names; what must never happen is the one data
    // row being labelled "Verified price" in the table.
    const table = screen.getByRole("table");
    expect(within(table).getByText("Advertised price")).toBeInTheDocument();
    expect(within(table).queryByText("Verified price")).not.toBeInTheDocument();
  });

  it("marks an expired coupon as expired rather than hiding it", () => {
    const history = [
      row({
        kind: "advertised",
        amount: 50,
        coupon_code: "OLD10",
        coupon_expires_at: "2020-01-01T00:00:00Z",
      }),
    ];
    render(<PriceHistoryChart history={history} />);
    expect(screen.getByText("OLD10 — expired")).toBeInTheDocument();
  });

  it("marks a live coupon as active", () => {
    const history = [
      row({
        kind: "advertised",
        amount: 50,
        coupon_code: "NEW10",
        coupon_expires_at: "2099-01-01T00:00:00Z",
      }),
    ];
    render(<PriceHistoryChart history={history} />);
    expect(screen.getByText("NEW10 — active")).toBeInTheDocument();
  });

  it("renders a point for each series present", () => {
    const history = [
      row({ kind: "list", amount: 100 }),
      row({ kind: "advertised", amount: 80 }),
      row({ kind: "verified", amount: 75, verified_at: "2026-01-01T00:00:00Z" }),
    ];
    const { container } = render(<PriceHistoryChart history={history} />);
    const circles = container.querySelectorAll("circle");
    expect(circles).toHaveLength(3);
  });
});
