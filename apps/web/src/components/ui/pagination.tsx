import Link from "next/link";

import { cn } from "@/lib/cn";

/**
 * Prev/next pagination for listing pages. Plain `<Link>`s so it's keyboard-navigable (Tab +
 * Enter) with no extra JS, and disabled ends are removed from the tab order rather than merely
 * styled as disabled.
 */
export function Pagination({
  page,
  totalPages,
  basePath,
  searchParams,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  /** Other query params to preserve across page links, e.g. `{ q: "python" }`. */
  searchParams?: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      if (value) params.set(key, value);
    }
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };

  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav aria-label="Pagination" className="mt-8 flex items-center justify-center gap-3">
      {hasPrev ? (
        <Link
          href={hrefFor(page - 1)}
          className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:border-brand"
        >
          Previous
        </Link>
      ) : (
        <span
          aria-hidden="true"
          className={cn("rounded-md border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground opacity-50")}
        >
          Previous
        </span>
      )}
      <span className="text-sm text-muted-foreground" aria-current="page">
        Page {page} of {totalPages}
      </span>
      {hasNext ? (
        <Link
          href={hrefFor(page + 1)}
          className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground hover:border-brand"
        >
          Next
        </Link>
      ) : (
        <span
          aria-hidden="true"
          className={cn("rounded-md border border-border px-3 py-1.5 text-sm font-medium text-muted-foreground opacity-50")}
        >
          Next
        </span>
      )}
    </nav>
  );
}
