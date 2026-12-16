import Link from "next/link";

import { CategoryCard } from "@/components/category-card";
import { CourseCard } from "@/components/course-card";
import { Container } from "@/components/ui/container";
import { safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { Category, CourseCard as CourseCardRow } from "@/lib/supabase/types";

// This page reads live Supabase data per request; it can't be statically prerendered, so it's a
// blocking (non-streamed) dynamic route rather than wrapped in Suspense.
export const instant = false;

const SECTION_SIZE = 8;
const CATEGORY_GRID_SIZE = 8;

export default async function HomePage() {
  const supabase = await createClient();

  const [popularData, recentData, categoriesData] = await Promise.all([
    safeData<CourseCardRow[]>(
      supabase.from("course_cards").select("*").order("popularity_score", { ascending: false }).limit(SECTION_SIZE),
    ),
    safeData<CourseCardRow[]>(
      supabase.from("course_cards").select("*").order("updated_at", { ascending: false }).limit(SECTION_SIZE),
    ),
    safeData<Category[]>(
      supabase
        .from("categories")
        .select("*")
        .is("parent_id", null)
        .order("sort_order", { ascending: true })
        .limit(CATEGORY_GRID_SIZE),
    ),
  ]);

  const popular = popularData ?? [];
  const recent = recentData ?? [];
  const categories = categoriesData ?? [];

  return (
    <>
      <section className="border-b border-border bg-muted/40">
        <Container className="py-16 sm:py-20">
          <h1 className="text-3xl font-bold text-foreground sm:text-4xl">
            CourseDeal — find honest course deals
          </h1>
          <p className="mt-3 max-w-xl text-muted-foreground">
            CourseDeal lists courses only from sources that authorize it, and labels every price
            exactly as advertised, verified, or list — never invented.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/categories"
              className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
            >
              Browse categories
            </Link>
            <Link
              href="/popular"
              className="rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground hover:border-brand"
            >
              See popular courses
            </Link>
          </div>
        </Container>
      </section>

      <Container className="py-12 sm:py-16">
        <SectionHeader title="Popular courses" href="/popular" />
        {popular.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {popular.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState />
        )}
      </Container>

      <Container className="py-12 sm:py-16">
        <SectionHeader title="Recently updated" href="/recent" />
        {recent.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recent.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState />
        )}
      </Container>

      <Container className="py-12 sm:py-16">
        <SectionHeader title="Browse by category" href="/categories" />
        {categories.length > 0 ? (
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {categories.map((category) => (
              <CategoryCard key={category.id} category={category} />
            ))}
          </div>
        ) : (
          <EmptyState />
        )}
      </Container>
    </>
  );
}

function SectionHeader({ title, href }: { title: string; href: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h2 className="text-2xl font-bold text-foreground">{title}</h2>
      <Link href={href} className="text-sm font-medium text-brand hover:underline">
        View all →
      </Link>
    </div>
  );
}

function EmptyState() {
  return <p className="mt-6 text-sm text-muted-foreground">Nothing to show here yet.</p>;
}
