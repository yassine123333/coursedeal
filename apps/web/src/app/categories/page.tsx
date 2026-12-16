import type { Metadata } from "next";

import { CategoryCard } from "@/components/category-card";
import { Container } from "@/components/ui/container";
import { safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { Category } from "@/lib/supabase/types";

// Reads live Supabase data per request — a blocking dynamic route rather than Suspense-streamed.
export const instant = false;

export const metadata: Metadata = {
  title: "Categories",
  description: "Browse CourseDeal's course categories.",
  openGraph: { title: "Categories · CourseDeal" },
};

export default async function CategoriesPage() {
  const supabase = await createClient();
  const data = await safeData<Category[]>(
    supabase
      .from("categories")
      .select("*")
      .is("parent_id", null)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
  );

  const categories = data ?? [];

  return (
    <Container className="py-12 sm:py-16">
      <h1 className="text-3xl font-bold text-foreground">Categories</h1>
      <p className="mt-2 text-muted-foreground">All courses, grouped by topic.</p>
      {categories.length > 0 ? (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {categories.map((category) => (
            <CategoryCard key={category.id} category={category} />
          ))}
        </div>
      ) : (
        <p className="mt-8 text-sm text-muted-foreground">No categories yet.</p>
      )}
    </Container>
  );
}
