import Link from "next/link";

import { OPEN_REQUEST_STATUSES, resolveStatusFilter } from "@/lib/admin-requests";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const FILTERS = [
  { value: "open", label: "Open" },
  { value: "completed", label: "Completed" },
  { value: "all", label: "All" },
] as const;

interface RequestRow {
  id: string;
  status: string;
  message: string | null;
  created_at: string;
  customers: { email: string } | null;
  courses: { title: string } | null;
}

export default async function AdminRequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  const params = await searchParams;
  const statusFilter = resolveStatusFilter(params.status);

  const supabase = await createClient();
  let query = supabase
    .from("course_requests")
    .select("id, status, message, created_at, customers(email), courses(title)")
    .order("created_at", { ascending: false });

  if (statusFilter === "open") query = query.in("status", OPEN_REQUEST_STATUSES);
  else if (statusFilter !== "all") query = query.eq("status", statusFilter);

  const { data } = await query;
  const requests = (data ?? []) as unknown as RequestRow[];

  const [{ count: openCount }, { count: completedCount }] = await Promise.all([
    supabase.from("course_requests").select("id", { count: "exact", head: true }).in("status", OPEN_REQUEST_STATUSES),
    supabase.from("course_requests").select("id", { count: "exact", head: true }).eq("status", "completed"),
  ]);

  return (
    <div>
      <h1 className="text-xl font-bold text-foreground">Requests</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {openCount ?? 0} open · {completedCount ?? 0} completed
      </p>

      <nav aria-label="Filter by status" className="mt-4 flex gap-2">
        {FILTERS.map((filter) => (
          <Link
            key={filter.value}
            href={`/admin/requests?status=${filter.value}`}
            className={`rounded-full px-3 py-1 text-sm ${
              statusFilter === filter.value
                ? "bg-brand text-brand-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </nav>

      <ul className="mt-6 divide-y divide-border rounded-md border border-border">
        {requests.length === 0 && (
          <li className="p-4 text-sm text-muted-foreground">No requests match this filter.</li>
        )}
        {requests.map((request) => (
          <li key={request.id}>
            <Link href={`/admin/requests/${request.id}`} className="flex items-center justify-between p-4 hover:bg-muted">
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">
                  {request.courses?.title ?? "Unknown course"}
                </p>
                <p className="truncate text-sm text-muted-foreground">
                  {request.customers?.email ?? "Unknown customer"} · {formatDate(request.created_at)}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {request.status}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
