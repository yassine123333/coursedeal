import { reviewInstructorSubmission } from "@/app/admin/(protected)/actions";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { InstructorSubmissionRow } from "@/lib/supabase/types";

const STATUS_VARIANT = {
  pending: "warning",
  approved: "success",
  rejected: "neutral",
} as const;

export default async function AdminInstructorSubmissionsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("instructor_submissions")
    .select("*")
    .order("created_at", { ascending: false });
  const submissions = (data ?? []) as InstructorSubmissionRow[];

  return (
    <div>
      <h1 className="text-xl font-bold text-foreground">Instructor submissions</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Review queue — nothing is listed until an admin approves it here.
      </p>

      <ul className="mt-6 flex flex-col gap-4">
        {submissions.length === 0 && <li className="text-sm text-muted-foreground">No submissions yet.</li>}
        {submissions.map((submission) => (
          <li key={submission.id} className="rounded-md border border-border p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{submission.title}</p>
                <a
                  href={submission.course_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-brand hover:underline"
                >
                  {submission.course_url}
                </a>
                <p className="mt-1 text-sm text-muted-foreground">
                  {submission.instructor_email} · submitted {formatDate(submission.created_at)}
                </p>
              </div>
              <Badge variant={STATUS_VARIANT[submission.status]}>{submission.status}</Badge>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">List price</dt>
                <dd className="text-foreground">
                  {submission.list_price != null && submission.currency
                    ? formatMoney(submission.list_price, submission.currency)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Advertised price</dt>
                <dd className="text-foreground">
                  {submission.advertised_price != null && submission.currency
                    ? formatMoney(submission.advertised_price, submission.currency)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Coupon</dt>
                <dd className="text-foreground">{submission.coupon_code ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Coupon expires</dt>
                <dd className="text-foreground">
                  {submission.coupon_expires_at ? formatDate(submission.coupon_expires_at) : "—"}
                </dd>
              </div>
            </dl>

            {submission.status === "pending" ? (
              <form action={reviewInstructorSubmission} className="mt-4 flex flex-col gap-3">
                <input type="hidden" name="id" value={submission.id} />
                <textarea
                  name="adminNotes"
                  rows={2}
                  placeholder="Admin notes (optional)"
                  defaultValue={submission.admin_notes ?? ""}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    name="decision"
                    value="approved"
                    className="rounded-md bg-success px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="submit"
                    name="decision"
                    value="rejected"
                    className="rounded-md bg-danger px-3 py-1.5 text-sm font-semibold text-white"
                  >
                    Reject
                  </button>
                </div>
              </form>
            ) : (
              submission.admin_notes && (
                <p className="mt-3 text-sm text-muted-foreground">Notes: {submission.admin_notes}</p>
              )
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
