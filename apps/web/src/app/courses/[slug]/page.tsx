import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { PriceBlock } from "@/components/price-block";
import { PriceHistoryChart } from "@/components/price-history-chart";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { formatDate } from "@/lib/format";
import { safeData } from "@/lib/safe-query";
import { createClient } from "@/lib/supabase/server";
import type { CourseCard as CourseCardRow, PriceHistoryRow } from "@/lib/supabase/types";

// Reads live Supabase data per request — a blocking dynamic route rather than Suspense-streamed.
export const instant = false;

interface CoursePageProps {
  params: Promise<{ slug: string }>;
}

const getCourse = cache(async function getCourse(slug: string) {
  const supabase = await createClient();
  const [card, summaryRow] = await Promise.all([
    safeData<CourseCardRow>(supabase.from("course_cards").select("*").eq("slug", slug).maybeSingle()),
    safeData<{ id: string; summary: string | null }>(
      supabase.from("courses").select("id, summary").eq("slug", slug).maybeSingle(),
    ),
  ]);
  if (!card) return null;
  const summary = summaryRow?.summary ?? null;
  return { card, summary };
});

async function getPriceHistory(courseId: string): Promise<PriceHistoryRow[]> {
  const supabase = await createClient();
  const data = await safeData<Array<{
    kind: PriceHistoryRow["kind"];
    amount: number;
    currency: string;
    coupon_code: string | null;
    coupon_expires_at: string | null;
    verified_at: string | null;
    observed_at: string;
    sources: { name: string } | { name: string }[] | null;
  }>>(
    supabase
      .from("price_history")
      .select("kind, amount, currency, coupon_code, coupon_expires_at, verified_at, observed_at, sources(name)")
      .eq("course_id", courseId)
      .order("observed_at", { ascending: true }),
  );

  if (!data) return [];
  return data.map((row) => {
    const source = row.sources;
    const sourceName = Array.isArray(source) ? source[0]?.name : source?.name;
    return {
      kind: row.kind,
      amount: row.amount,
      currency: row.currency,
      coupon_code: row.coupon_code,
      coupon_expires_at: row.coupon_expires_at,
      verified_at: row.verified_at,
      observed_at: row.observed_at,
      source_name: sourceName ?? "Unknown source",
    } satisfies PriceHistoryRow;
  });
}

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCourse(slug);
  if (!result) return {};
  const { card, summary } = result;
  const description = summary ?? `${card.title} — price history and details on CourseDeal.`;
  return {
    title: card.title,
    description,
    openGraph: {
      title: card.title,
      description,
      type: "website",
      images: card.image_url ? [{ url: card.image_url }] : undefined,
    },
  };
}

export default async function CoursePage({ params }: CoursePageProps) {
  // Excludes this route from build-time prerendering (it always needs live per-request data).
  // Note: under Cache Components, the root layout still streams as a static shell ahead of this
  // page's content, so notFound() below intentionally keeps the HTTP status at 200 — Next.js
  // adds a `noindex` meta tag instead (see docs: app/api-reference/file-conventions/loading.md
  // "Status codes"). The e2e tests assert on the rendered 404 UI + noindex tag, not the status.
  await connection();

  const { slug } = await params;
  const result = await getCourse(slug);
  if (!result) notFound();
  const { card, summary } = result;
  const history = await getPriceHistory(card.id);

  return (
    <Container className="py-12 sm:py-16">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {card.category_name && card.category_slug && (
            <Link href={`/categories/${card.category_slug}`} className="text-sm font-medium text-brand hover:underline">
              {card.category_name}
            </Link>
          )}
          <h1 className="mt-1 text-3xl font-bold text-foreground">{card.title}</h1>
          {card.instructors.length > 0 && (
            <p className="mt-2 text-muted-foreground">By {card.instructors.join(", ")}</p>
          )}
          {card.rating != null && (
            <p className="mt-1 text-sm text-muted-foreground" aria-label={`Rated ${card.rating} out of 5`}>
              ★ {card.rating.toFixed(1)}
              {card.rating_count != null ? ` (${card.rating_count.toLocaleString()} ratings)` : ""}
            </p>
          )}

          <div className="relative mt-6 aspect-video w-full overflow-hidden rounded-lg bg-muted">
            {card.image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.image_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No image</div>
            )}
          </div>

          {summary && (
            <section className="mt-8">
              <h2 className="text-xl font-bold text-foreground">About this course</h2>
              <p className="mt-2 whitespace-pre-line text-muted-foreground">{summary}</p>
            </section>
          )}

          <section className="mt-8">
            <h2 className="text-xl font-bold text-foreground">Price history</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Every price we&apos;ve observed, including expired coupons — unlike the current price above, this
              view doesn&apos;t hide the past.
            </p>
            <div className="mt-4">
              <PriceHistoryChart history={history} />
            </div>
          </section>
        </div>

        <aside className="lg:col-span-1">
          <div className="rounded-lg border border-border p-6">
            <PriceBlock course={card} />
            <a
              href={card.canonical_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="mt-4 block rounded-md bg-brand px-4 py-2 text-center text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
            >
              View original course page ↗
            </a>
            <p className="mt-4 text-xs text-muted-foreground">
              {card.listed_by && card.listed_by.length > 0 ? `Listed by ${card.listed_by.join(", ")}` : "Unknown source"}
              {" · "}
              Updated {formatDate(card.updated_at)}
            </p>
            {card.language && (
              <div className="mt-3">
                <Badge variant="neutral">{card.language.toUpperCase()}</Badge>
              </div>
            )}
          </div>
        </aside>
      </div>
    </Container>
  );
}
