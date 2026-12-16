import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney } from "@/lib/format";
import type { CourseCard } from "@/lib/supabase/types";

/**
 * The one place that decides how a price is labelled. Never invents a price: shows exactly
 * what the `course_cards` view returns, with the provenance CLAUDE.md requires.
 *   - verified price -> "Verified on <date>" (only ever set by an authorized feed)
 *   - advertised price -> "Advertised by the instructor, not verified" + coupon expiry
 *   - list price -> "List price (reported by <source>)"
 * `course_cards` already hides expired coupons, so if `advertised_price` is present here it is
 * still live.
 */
export function PriceBlock({ course }: { course: CourseCard }) {
  if (course.verified_price != null && course.verified_currency) {
    return (
      <div>
        <p className="text-lg font-semibold text-foreground">
          {formatMoney(course.verified_price, course.verified_currency)}
        </p>
        <Badge variant="success">
          Verified{course.last_verified_at ? ` on ${formatDate(course.last_verified_at)}` : ""}
        </Badge>
      </div>
    );
  }

  if (course.advertised_price != null && course.advertised_currency) {
    return (
      <div>
        <div className="flex items-baseline gap-2">
          <p className="text-lg font-semibold text-foreground">
            {formatMoney(course.advertised_price, course.advertised_currency)}
          </p>
          {course.list_price != null && course.list_price !== course.advertised_price && (
            <p className="text-sm text-muted-foreground line-through">
              {formatMoney(course.list_price, course.list_currency ?? course.advertised_currency)}
            </p>
          )}
        </div>
        <Badge variant="warning">Advertised by the instructor, not verified</Badge>
        {course.advertised_expires_at && (
          <p className="mt-1 text-xs text-muted-foreground">
            Offer ends {formatDate(course.advertised_expires_at)}
          </p>
        )}
      </div>
    );
  }

  if (course.list_price != null && course.list_currency) {
    return (
      <div>
        <p className="text-lg font-semibold text-foreground">
          {formatMoney(course.list_price, course.list_currency)}
        </p>
        <Badge variant="neutral">
          List price{course.price_source_name ? ` (reported by ${course.price_source_name})` : ""}
        </Badge>
      </div>
    );
  }

  return <p className="text-sm text-muted-foreground">Price not reported</p>;
}
