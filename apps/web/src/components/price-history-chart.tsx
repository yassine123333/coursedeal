import { formatDate, formatMoney } from "@/lib/format";
import type { PriceHistoryRow } from "@/lib/supabase/types";

const SERIES: Record<PriceHistoryRow["kind"], { label: string; color: string }> = {
  list: { label: "List price", color: "var(--color-muted-foreground)" },
  advertised: { label: "Advertised price", color: "var(--color-warning)" },
  verified: { label: "Verified price", color: "var(--color-success)" },
};

const KINDS: PriceHistoryRow["kind"][] = ["list", "advertised", "verified"];

const WIDTH = 640;
const HEIGHT = 240;
const PADDING = { top: 16, right: 16, bottom: 28, left: 16 };

function isExpired(row: PriceHistoryRow) {
  return Boolean(row.coupon_expires_at && new Date(row.coupon_expires_at).getTime() < Date.now());
}

/**
 * Dependency-free SVG line chart of a course's price history: one series per `price_kind`
 * (list / advertised / verified), each in a distinct color. Unlike the live `course_cards` view,
 * this is historical — expired coupons are shown too, just marked (hollow point + "expired" in
 * the tooltip and the table below). A plain HTML table carries the same data for assistive tech
 * and for anyone who wants exact figures.
 */
export function PriceHistoryChart({ history }: { history: PriceHistoryRow[] }) {
  if (history.length === 0) {
    return <p className="text-sm text-muted-foreground">No price history recorded yet.</p>;
  }

  const sorted = [...history].sort(
    (a, b) => new Date(a.observed_at).getTime() - new Date(b.observed_at).getTime(),
  );
  const amounts = sorted.map((p) => p.amount);
  const times = sorted.map((p) => new Date(p.observed_at).getTime());
  const minAmount = Math.min(0, ...amounts);
  const maxAmount = Math.max(...amounts, 1);
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const timeSpan = maxTime - minTime || 1;
  const amountSpan = maxAmount - minAmount || 1;

  const plotWidth = WIDTH - PADDING.left - PADDING.right;
  const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
  const singlePoint = sorted.length === 1 || timeSpan === 0;

  const xFor = (t: number) => (singlePoint ? PADDING.left + plotWidth / 2 : PADDING.left + ((t - minTime) / timeSpan) * plotWidth);
  const yFor = (amount: number) => PADDING.top + plotHeight - ((amount - minAmount) / amountSpan) * plotHeight;

  const byKind: Record<PriceHistoryRow["kind"], PriceHistoryRow[]> = { list: [], advertised: [], verified: [] };
  for (const point of sorted) byKind[point.kind].push(point);

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Price history over time, showing list, advertised and verified prices"
        className="h-auto w-full"
      >
        <line
          x1={PADDING.left}
          y1={HEIGHT - PADDING.bottom}
          x2={WIDTH - PADDING.right}
          y2={HEIGHT - PADDING.bottom}
          stroke="var(--color-border)"
        />
        {KINDS.map((kind) => {
          const points = byKind[kind];
          if (points.length === 0) return null;
          const path = points
            .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(new Date(p.observed_at).getTime())},${yFor(p.amount)}`)
            .join(" ");
          return (
            <g key={kind}>
              {points.length > 1 && <path d={path} fill="none" stroke={SERIES[kind].color} strokeWidth={2} />}
              {points.map((p, i) => {
                const expired = isExpired(p);
                return (
                  <circle
                    key={`${kind}-${p.observed_at}-${i}`}
                    cx={xFor(new Date(p.observed_at).getTime())}
                    cy={yFor(p.amount)}
                    r={4}
                    fill={expired ? "var(--color-background)" : SERIES[kind].color}
                    stroke={SERIES[kind].color}
                    strokeWidth={2}
                  >
                    <title>
                      {SERIES[kind].label} — {formatMoney(p.amount, p.currency)} on {formatDate(p.observed_at)}
                      {p.coupon_code ? ` — coupon ${p.coupon_code}${expired ? " (expired)" : " (active)"}` : ""}
                    </title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>

      <ul className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {KINDS.map((kind) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: SERIES[kind].color }}
            />
            {SERIES[kind].label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full border-2 border-muted-foreground" />
          Hollow point = expired coupon
        </li>
      </ul>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <caption className="sr-only">Full price history, including expired coupons</caption>
          <thead>
            <tr className="border-b border-border text-xs uppercase text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Date
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Kind
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Amount
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Source
              </th>
              <th scope="col" className="py-2 font-medium">
                Coupon
              </th>
            </tr>
          </thead>
          <tbody>
            {[...sorted].reverse().map((p, i) => {
              const expired = isExpired(p);
              return (
                <tr key={`${p.observed_at}-${i}`} className="border-b border-border/60">
                  <td className="py-2 pr-4">{formatDate(p.observed_at)}</td>
                  <td className="py-2 pr-4">{SERIES[p.kind].label}</td>
                  <td className="py-2 pr-4">{formatMoney(p.amount, p.currency)}</td>
                  <td className="py-2 pr-4">{p.source_name}</td>
                  <td className="py-2">
                    {p.coupon_code ? `${p.coupon_code} — ${expired ? "expired" : "active"}` : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
