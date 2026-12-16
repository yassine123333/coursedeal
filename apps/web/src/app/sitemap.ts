import type { MetadataRoute } from "next";

import { safeData } from "@/lib/safe-query";
import { createSitemapClient } from "@/lib/supabase/sitemap-client";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const STATIC_ROUTES = ["/", "/categories", "/popular", "/recent", "/search"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supabase = createSitemapClient();

  const [courses, topLevelRows, childRows] = await Promise.all([
    safeData<{ slug: string; updated_at: string }[]>(supabase.from("course_cards").select("slug, updated_at")),
    safeData<{ id: string; slug: string }[]>(supabase.from("categories").select("id, slug").is("parent_id", null)),
    safeData<{ slug: string; parent_id: string | null }[]>(
      supabase.from("categories").select("slug, parent_id").not("parent_id", "is", null),
    ),
  ]);

  const staticEntries: MetadataRoute.Sitemap = STATIC_ROUTES.map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: "daily",
    priority: path === "/" ? 1 : 0.6,
  }));

  const courseEntries: MetadataRoute.Sitemap = (courses ?? []).map((course) => ({
    url: `${SITE_URL}/courses/${course.slug}`,
    lastModified: course.updated_at,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const topLevel = topLevelRows ?? [];
  const categoryEntries: MetadataRoute.Sitemap = topLevel.map((category) => ({
    url: `${SITE_URL}/categories/${category.slug}`,
    changeFrequency: "daily",
    priority: 0.5,
  }));

  // One level of nested categories: /categories/<parent-slug>/<child-slug>.
  const parentSlugById = new Map(topLevel.map((category) => [category.id, category.slug]));
  const children = childRows ?? [];
  const childEntries: MetadataRoute.Sitemap = children
    .filter((child) => child.parent_id && parentSlugById.has(child.parent_id))
    .map((child) => ({
      url: `${SITE_URL}/categories/${parentSlugById.get(child.parent_id as string)}/${child.slug}`,
      changeFrequency: "daily",
      priority: 0.4,
    }));

  return [...staticEntries, ...categoryEntries, ...childEntries, ...courseEntries];
}
