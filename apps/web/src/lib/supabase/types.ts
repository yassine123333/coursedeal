/**
 * Hand-written types for the slice of the schema the web app touches.
 * Source of truth is `supabase/migrations/`; keep this in sync by hand until a CLI-generated
 * `database.types.ts` replaces it (requires `supabase link` with real project credentials).
 */

export type PriceKind = "list" | "advertised" | "verified";
export type RequestStatus =
  | "new"
  | "in_progress"
  | "contacted"
  | "completed"
  | "cancelled"
  | "rejected";

/** One row of the public `course_cards` view — everything a course card may show. */
export interface CourseCard {
  id: string;
  slug: string;
  title: string;
  image_url: string | null;
  instructors: string[];
  rating: number | null;
  rating_count: number | null;
  language: string | null;
  canonical_url: string;
  updated_at: string;
  popularity_score: number;
  category_slug: string | null;
  category_name: string | null;
  list_price: number | null;
  list_currency: string | null;
  advertised_price: number | null;
  advertised_currency: string | null;
  advertised_expires_at: string | null;
  verified_price: number | null;
  verified_currency: string | null;
  last_verified_at: string | null;
  price_source_name: string | null;
  listed_by: string[] | null;
}

export interface Category {
  id: string;
  parent_id: string | null;
  slug: string;
  name: string;
  description: string | null;
  sort_order: number;
}

export interface PriceHistoryRow {
  kind: PriceKind;
  amount: number;
  currency: string;
  coupon_code: string | null;
  coupon_expires_at: string | null;
  verified_at: string | null;
  observed_at: string;
  source_name: string;
}

export interface Source {
  id: string;
  slug: string;
  name: string;
  base_url: string;
  access_status: string;
  sync_enabled: boolean;
}

export interface CourseRequestRow {
  id: string;
  customer_id: string;
  course_id: string;
  message: string | null;
  status: RequestStatus;
  admin_notes: string | null;
  contacted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: string;
  email: string;
  facebook_profile_url: string | null;
  consent_at: string;
  consent_version: string;
}

export type InstructorSubmissionStatus = "pending" | "approved" | "rejected";

export interface InstructorSubmissionRow {
  id: string;
  instructor_email: string;
  course_url: string;
  title: string;
  list_price: number | null;
  currency: string | null;
  advertised_price: number | null;
  coupon_code: string | null;
  coupon_expires_at: string | null;
  status: InstructorSubmissionStatus;
  admin_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactMessageRow {
  id: string;
  name: string;
  email: string;
  message: string;
  admin_notes: string | null;
  read_at: string | null;
  created_at: string;
}

export interface SyncLogRow {
  id: string;
  source_id: string;
  trigger: "schedule" | "manual" | "cli";
  status: "running" | "succeeded" | "partial" | "failed";
  started_at: string;
  finished_at: string | null;
  items_seen: number;
  items_inserted: number;
  items_updated: number;
  items_unavailable: number;
  error_count: number;
  error_summary: string | null;
}
