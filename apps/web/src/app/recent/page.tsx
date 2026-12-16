import type { Metadata } from "next";

import { CourseCard } from "@/components/course-card";
import { Pagination } from "@/components/ui/pagination";
import { Container } from "@/components/ui/container";
import { resolvePage } from "@/lib/pagination";
import { safeCount, safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { CourseCard as CourseCardRow } from "@/lib/supabase/types";

// Reads live Supabase data per request — a blocking dynamic route rather than Suspense-streamed.
export const instant = false;

export const metadata: Metadata = {
  title: "Recently updated",
  description: "Courses on CourseDeal with the most recently updated prices.",
};

export default async function RecentPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { page: rawPage } = await searchParams;
  const supabase = await createClient();

  const count = await safeCount(supabase.from("course_cards").select("id", { count: "exact", head: true }));
  const { page, from, to, totalPages } = resolvePage(rawPage, count);

  const data = await safeData<CourseCardRow[]>(
    supabase.from("course_cards").select("*").order("updated_at", { ascending: false }).range(from, to),
  );

  const courses = data ?? [];

  return (
    <Container className="py-12 sm:py-16">
      <h1 className="text-3xl font-bold text-foreground">Recently updated</h1>
      {courses.length > 0 ? (
        <>
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
          <Pagination page={page} totalPages={totalPages} basePath="/recent" />
        </>
      ) : (
        <p className="mt-8 text-sm text-muted-foreground">No courses yet.</p>
      )}
    </Container>
  );
}
