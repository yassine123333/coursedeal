import type { Metadata } from "next";

import { CourseCard } from "@/components/course-card";
import { Container } from "@/components/ui/container";
import { safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { CourseCard as CourseCardRow } from "@/lib/supabase/types";

// Reads live Supabase data per request — a blocking dynamic route rather than Suspense-streamed.
export const instant = false;

interface SearchPageProps {
  searchParams: Promise<{ q?: string }>;
}

export async function generateMetadata({ searchParams }: SearchPageProps): Promise<Metadata> {
  const { q } = await searchParams;
  return {
    title: q ? `Search: ${q}` : "Search",
    description: "Search CourseDeal's course listings.",
  };
}

/** Full-text search with an ilike-on-title fallback for typos (pg_trgm backs the title index). */
async function searchCourses(query: string): Promise<CourseCardRow[]> {
  const supabase = await createClient();

  const ftsRows = await safeData<{ slug: string }[]>(
    supabase
      .from("courses")
      .select("slug")
      .eq("status", "active")
      .textSearch("search_vector", query, { type: "websearch", config: "simple" })
      .limit(50),
  );

  let slugs = (ftsRows ?? []).map((row) => row.slug);

  if (slugs.length === 0) {
    const fallbackRows = await safeData<{ slug: string }[]>(
      supabase.from("courses").select("slug").eq("status", "active").ilike("title", `%${query}%`).limit(50),
    );
    slugs = (fallbackRows ?? []).map((row) => row.slug);
  }

  if (slugs.length === 0) return [];

  const data = await safeData<CourseCardRow[]>(
    supabase.from("course_cards").select("*").in("slug", slugs).order("popularity_score", { ascending: false }),
  );

  return data ?? [];
}

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const { q } = await searchParams;
  const query = q?.trim() ?? "";
  const results = query ? await searchCourses(query) : [];

  return (
    <Container className="py-12 sm:py-16">
      <h1 className="text-3xl font-bold text-foreground">Search</h1>
      {query ? (
        <p className="mt-2 text-muted-foreground">
          {results.length > 0
            ? `${results.length} result${results.length === 1 ? "" : "s"} for "${query}"`
            : `No results for "${query}". Try a different spelling or fewer words.`}
        </p>
      ) : (
        <p className="mt-2 text-muted-foreground">Enter a search term in the header to find courses.</p>
      )}

      {results.length > 0 && (
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {results.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      )}
    </Container>
  );
}
