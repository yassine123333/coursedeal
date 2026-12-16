import type { RequestStatus } from "@/lib/supabase/types";

/** Statuses that count as "open" (not yet resolved either way) for admin filtering/counts. */
export const OPEN_REQUEST_STATUSES: readonly RequestStatus[] = ["new", "in_progress", "contacted"];

export type RequestStatusFilter = "open" | "completed" | "all" | RequestStatus;

/** Normalizes a `?status=` search param into a known filter, defaulting to "open". */
export function resolveStatusFilter(raw: string | string[] | undefined): RequestStatusFilter {
  if (typeof raw !== "string" || raw.length === 0) return "open";
  return raw as RequestStatusFilter;
}

export function isOpenRequestStatus(status: string): boolean {
  return (OPEN_REQUEST_STATUSES as readonly string[]).includes(status);
}
