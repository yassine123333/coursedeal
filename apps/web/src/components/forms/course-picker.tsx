"use client";

import { useEffect, useRef, useState } from "react";

import { createClient } from "@/lib/supabase/browser";

interface CourseOption {
  id: string;
  title: string;
  slug: string;
}

/** Search-and-select against the public `course_cards` view (anon key, read-only). */
export function CoursePicker({
  selected,
  onSelect,
}: {
  selected: CourseOption | null;
  onSelect: (course: CourseOption | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<CourseOption[]>([]);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (trimmedQuery.length < 2) {
      return;
    }
    debounceRef.current = setTimeout(() => {
      setLoading(true);
      const supabase = createClient();
      supabase
        .from("course_cards")
        .select("id, title, slug")
        .ilike("title", `%${trimmedQuery}%`)
        .limit(8)
        .then(({ data }) => {
          setOptions((data as CourseOption[] | null) ?? []);
          setLoading(false);
        });
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [trimmedQuery]);

  const visibleOptions = trimmedQuery.length < 2 ? [] : options;

  if (selected) {
    return (
      <div className="flex items-center justify-between rounded-md border border-border bg-muted px-3 py-2">
        <span className="text-sm text-foreground">{selected.title}</span>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="text-xs font-medium text-brand hover:underline"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div>
      <label htmlFor="course-picker-input" className="sr-only">
        Search for a course
      </label>
      <input
        id="course-picker-input"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search for a course by title…"
        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        autoComplete="off"
      />
      {loading && <p className="mt-1 text-xs text-muted-foreground">Searching…</p>}
      {visibleOptions.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border">
          {visibleOptions.map((course) => (
            <li key={course.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(course);
                  setQuery("");
                  setOptions([]);
                }}
                className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
              >
                {course.title}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export type { CourseOption };
