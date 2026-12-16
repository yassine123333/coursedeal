import Link from "next/link";

import type { Category } from "@/lib/supabase/types";

export function CategoryCard({ category, href }: { category: Category; href?: string }) {
  return (
    <Link
      href={href ?? `/categories/${category.slug}`}
      className="block rounded-lg border border-border bg-background p-5 transition-colors hover:border-brand"
    >
      <h3 className="font-semibold text-foreground">{category.name}</h3>
      {category.description && (
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{category.description}</p>
      )}
    </Link>
  );
}
