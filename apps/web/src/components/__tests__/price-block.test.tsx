import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PriceBlock } from "@/components/price-block";
import type { CourseCard } from "@/lib/supabase/types";

const base: CourseCard = {
  id: "1",
  slug: "course",
  title: "Course",
  image_url: null,
  instructors: [],
  rating: null,
  rating_count: null,
  language: null,
  canonical_url: "https://example.com/course",
  updated_at: "2026-12-01T00:00:00Z",
  popularity_score: 0,
  category_slug: null,
  category_name: null,
  list_price: null,
  list_currency: null,
  advertised_price: null,
  advertised_currency: null,
  advertised_expires_at: null,
  verified_price: null,
  verified_currency: null,
  last_verified_at: null,
  price_source_name: null,
  listed_by: null,
};

describe("PriceBlock", () => {
  it("labels a verified price with its verification date", () => {
    render(
      <PriceBlock
        course={{ ...base, verified_price: 9.99, verified_currency: "USD", last_verified_at: "2026-12-10T00:00:00Z" }}
      />,
    );
    expect(screen.getByText("$9.99")).toBeInTheDocument();
    expect(screen.getByText(/Verified on/)).toBeInTheDocument();
  });

  it("never labels an advertised price as verified", () => {
    render(
      <PriceBlock
        course={{
          ...base,
          advertised_price: 0,
          advertised_currency: "USD",
          advertised_expires_at: "2027-01-01T00:00:00Z",
        }}
      />,
    );
    expect(screen.getByText("Advertised by the instructor, not verified")).toBeInTheDocument();
    expect(screen.queryByText(/Verified on/)).not.toBeInTheDocument();
  });

  it("falls back to the list price with its source", () => {
    render(<PriceBlock course={{ ...base, list_price: 49.99, list_currency: "USD", price_source_name: "Acme" }} />);
    expect(screen.getByText("List price (reported by Acme)")).toBeInTheDocument();
  });

  it("never invents a price when none is reported", () => {
    render(<PriceBlock course={base} />);
    expect(screen.getByText("Price not reported")).toBeInTheDocument();
  });
});
