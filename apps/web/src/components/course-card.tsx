import Link from "next/link";

import { PriceBlock } from "@/components/price-block";
import { formatDate } from "@/lib/format";
import type { CourseCard as CourseCardRow } from "@/lib/supabase/types";

export function CourseCard({ course }: { course: CourseCardRow }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-lg border border-border bg-background">
      <Link href={`/courses/${course.slug}`} className="block">
        <div className="relative aspect-video w-full bg-muted">
          {course.image_url ? (
            // Image hosts vary by source and aren't known ahead of time, so this intentionally
            // uses a plain <img> rather than next/image (which requires an allowlisted domain).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={course.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              No image
            </div>
          )}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        {course.category_name && (
          <Link
            href={`/categories/${course.category_slug}`}
            className="text-xs font-medium text-brand hover:underline"
          >
            {course.category_name}
          </Link>
        )}
        <h3 className="line-clamp-2 font-semibold text-foreground">
          <Link href={`/courses/${course.slug}`} className="hover:underline">
            {course.title}
          </Link>
        </h3>
        {course.instructors.length > 0 && (
          <p className="text-sm text-muted-foreground">{course.instructors.join(", ")}</p>
        )}
        {course.rating != null && (
          <p className="text-sm text-muted-foreground" aria-label={`Rated ${course.rating} out of 5`}>
            ★ {course.rating.toFixed(1)}
            {course.rating_count != null ? ` (${course.rating_count.toLocaleString()})` : ""}
          </p>
        )}
        <div className="mt-auto pt-2">
          <PriceBlock course={course} />
        </div>
        <p className="text-xs text-muted-foreground">
          {course.listed_by && course.listed_by.length > 0 ? course.listed_by.join(", ") : "Unknown source"} ·{" "}
          updated {formatDate(course.updated_at)}
        </p>
        <a
          href={course.canonical_url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="text-xs font-medium text-brand hover:underline"
        >
          View original course page ↗
        </a>
      </div>
    </article>
  );
}
