/** Shared pagination math for listing pages (popular, recent, category, search). */

export const PAGE_SIZE = 12;

export interface PageInfo {
  /** 1-based current page, clamped to [1, totalPages]. */
  page: number;
  /** Inclusive 0-based range start, for Supabase `.range(from, to)`. */
  from: number;
  /** Inclusive 0-based range end, for Supabase `.range(from, to)`. */
  to: number;
  totalPages: number;
}

/**
 * Resolves a `?page=` search param against a known total count.
 * Never throws on bad input (NaN, negative, decimals, out of range) — falls back to page 1,
 * or clamps down to the last page.
 */
export function resolvePage(
  rawPage: string | string[] | undefined,
  totalCount: number,
  pageSize = PAGE_SIZE,
): PageInfo {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const value = Array.isArray(rawPage) ? rawPage[0] : rawPage;
  const requested = Number.parseInt(value ?? "1", 10);
  const page = Number.isFinite(requested) && requested > 0 ? Math.min(requested, totalPages) : 1;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return { page, from, to, totalPages };
}
