import Link from "next/link";
import { notFound } from "next/navigation";

import { updateRequestStatus } from "@/app/admin/(protected)/actions";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const STATUSES = ["new", "in_progress", "contacted", "completed", "cancelled", "rejected"] as const;

interface RequestDetail {
  id: string;
  status: string;
  message: string | null;
  admin_notes: string | null;
  created_at: string;
  customers: { email: string; facebook_profile_url: string | null } | null;
  courses: { title: string; slug: string } | null;
}

interface StatusEvent {
  id: number;
  from_status: string | null;
  to_status: string;
  changed_at: string;
}

export default async function AdminRequestDetailPage({ params }: PageProps<"/admin/requests/[id]">) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from("course_requests")
    .select("id, status, message, admin_notes, created_at, customers(email, facebook_profile_url), courses(title, slug)")
    .eq("id", id)
    .maybeSingle();

  if (!data) notFound();
  const request = data as unknown as RequestDetail;

  const { data: eventsData } = await supabase
    .from("request_status_events")
    .select("id, from_status, to_status, changed_at")
    .eq("request_id", id)
    .order("changed_at", { ascending: true });
  const events = (eventsData ?? []) as StatusEvent[];

  return (
    <div>
      <Link href="/admin/requests" className="text-sm text-brand hover:underline">
        ← Back to requests
      </Link>

      <h1 className="mt-4 text-xl font-bold text-foreground">{request.courses?.title ?? "Unknown course"}</h1>
      {request.courses?.slug && (
        <Link href={`/courses/${request.courses.slug}`} className="text-sm text-brand hover:underline">
          View course page
        </Link>
      )}

      <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Customer email</dt>
          <dd className="text-foreground">{request.customers?.email ?? "Unknown"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Facebook profile</dt>
          <dd className="text-foreground">{request.customers?.facebook_profile_url ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Submitted</dt>
          <dd className="text-foreground">{formatDate(request.created_at)}</dd>
        </div>
      </dl>

      {request.message && (
        <div className="mt-4">
          <p className="text-sm text-muted-foreground">Message</p>
          <p className="mt-1 rounded-md border border-border bg-muted p-3 text-sm text-foreground">
            {request.message}
          </p>
        </div>
      )}

      <form action={updateRequestStatus} className="mt-6 flex flex-col gap-4">
        <input type="hidden" name="id" value={request.id} />
        <div>
          <label htmlFor="status" className="mb-1 block text-sm font-medium text-foreground">
            Status
          </label>
          <select
            id="status"
            name="status"
            defaultValue={request.status}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="adminNotes" className="mb-1 block text-sm font-medium text-foreground">
            Admin notes
          </label>
          <textarea
            id="adminNotes"
            name="adminNotes"
            rows={4}
            defaultValue={request.admin_notes ?? ""}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="self-start rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground"
        >
          Save
        </button>
      </form>

      {events.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-semibold text-foreground">Status history</h2>
          <ul className="mt-2 flex flex-col gap-1 text-sm text-muted-foreground">
            {events.map((event) => (
              <li key={event.id}>
                {formatDate(event.changed_at)}: {event.from_status ?? "created"} → {event.to_status}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
