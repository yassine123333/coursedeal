import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { CourseCard } from "@/components/course-card";
import { Pagination } from "@/components/ui/pagination";
import { Container } from "@/components/ui/container";
import { resolveCategoryPath } from "@/lib/categories";
import { resolvePage } from "@/lib/pagination";
import { safeCount, safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { Category, CourseCard as CourseCardRow } from "@/lib/supabase/types";

// Reads live Supabase data per request — a blocking dynamic route rather than Suspense-streamed.
export const instant = false;

interface CategoryPageProps {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ page?: string }>;
}

const resolveCategory = cache(async function resolveCategory(slug: string[]) {
  const supabase = await createClient();
  const [topData, childData] = await Promise.all([
    safeData<Category[]>(supabase.from("categories").select("*").is("parent_id", null)),
    safeData<Category[]>(supabase.from("categories").select("*").not("parent_id", "is", null)),
  ]);
  const topLevel = topData ?? [];
  const children = childData ?? [];
  return resolveCategoryPath(topLevel, children, slug);
});

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolution = await resolveCategory(slug);
  if (!resolution) return {};
  return {
    title: resolution.leaf.name,
    description: resolution.leaf.description ?? `Courses in ${resolution.leaf.name} on CourseDeal.`,
    openGraph: { title: `${resolution.leaf.name} · CourseDeal` },
  };
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  // Excludes this route from build-time prerendering (it always needs live per-request data).
  // Note: under Cache Components, the root layout still streams as a static shell ahead of this
  // page's content, so notFound() below intentionally keeps the HTTP status at 200 — Next.js
  // adds a `noindex` meta tag instead (see docs: app/api-reference/file-conventions/loading.md
  // "Status codes"). The e2e tests assert on the rendered 404 UI + noindex tag, not the status.
  await connection();

  const { slug } = await params;
  const { page: rawPage } = await searchParams;
  const resolution = await resolveCategory(slug);
  if (!resolution) notFound();

  const supabase = await createClient();

  const count = await safeCount(
    supabase.from("course_cards").select("id", { count: "exact", head: true }).in("category_slug", resolution.matchingSlugs),
  );

  const { page, from, to, totalPages } = resolvePage(rawPage, count);

  const data = await safeData<CourseCardRow[]>(
    supabase
      .from("course_cards")
      .select("*")
      .in("category_slug", resolution.matchingSlugs)
      .order("popularity_score", { ascending: false })
      .range(from, to),
  );

  const courses = data ?? [];
  const basePath = `/categories/${resolution.trail.map((c) => c.slug).join("/")}`;

  return (
    <Container className="py-12 sm:py-16">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1">
          <li>
            <Link href="/categories" className="hover:text-foreground hover:underline">
              Categories
            </Link>
          </li>
          {resolution.trail.map((category, i) => (
            <li key={category.id} className="flex items-center gap-1">
              <span aria-hidden="true">/</span>
              {i === resolution.trail.length - 1 ? (
                <span aria-current="page" className="font-medium text-foreground">
                  {category.name}
                </span>
              ) : (
                <Link href={`/categories/${category.slug}`} className="hover:text-foreground hover:underline">
                  {category.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <h1 className="mt-2 text-3xl font-bold text-foreground">{resolution.leaf.name}</h1>
      {resolution.leaf.description && <p className="mt-2 text-muted-foreground">{resolution.leaf.description}</p>}

      {courses.length > 0 ? (
        <>
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} basePath={basePath} />
        </>
      ) : (
        <p className="mt-8 text-sm text-muted-foreground">No courses in this category yet.</p>
      )}
    </Container>
  );
}
