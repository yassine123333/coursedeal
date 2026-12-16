import type { Category } from "@/lib/supabase/types";

export interface CategoryResolution {
  /** Breadcrumb trail from top-level to the resolved category, inclusive. */
  trail: Category[];
  /** The category the URL resolved to. */
  leaf: Category;
  /** `category_slug` values (from `course_cards`) whose courses belong under this page. */
  matchingSlugs: string[];
}

/**
 * Resolves a `/categories/[...slug]` path against the category tree.
 * Supports exactly one level of nesting: `[top]` or `[top, child]`. Anything else (0 segments,
 * more than 2, or a segment that doesn't match) returns null so the caller can 404.
 *
 * When the path resolves to a top-level category, matching slugs include its direct children
 * (courses are listed "in that category and its children"). When it resolves to a child, only
 * that child's own slug matches — there is no third level.
 */
export function resolveCategoryPath(
  topLevel: Category[],
  children: Category[],
  slugs: string[],
): CategoryResolution | null {
  if (slugs.length < 1 || slugs.length > 2) return null;

  const top = topLevel.find((c) => c.slug === slugs[0]);
  if (!top) return null;

  if (slugs.length === 1) {
    const childSlugs = children.filter((c) => c.parent_id === top.id).map((c) => c.slug);
    return { trail: [top], leaf: top, matchingSlugs: [top.slug, ...childSlugs] };
  }

  const child = children.find((c) => c.parent_id === top.id && c.slug === slugs[1]);
  if (!child) return null;
  return { trail: [top, child], leaf: child, matchingSlugs: [child.slug] };
}
