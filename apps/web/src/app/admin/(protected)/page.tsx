import { StatCard } from "@/components/admin/stat-card";
import { OPEN_REQUEST_STATUSES } from "@/lib/admin-requests";
import { createClient } from "@/lib/supabase/server";

export default async function AdminDashboardPage() {
  const supabase = await createClient();

  const [openRequests, completedRequests, pendingSubmissions, unreadMessages] = await Promise.all([
    supabase.from("course_requests").select("id", { count: "exact", head: true }).in("status", OPEN_REQUEST_STATUSES),
    supabase.from("course_requests").select("id", { count: "exact", head: true }).eq("status", "completed"),
    supabase.from("instructor_submissions").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("contact_messages").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-foreground">Dashboard</h1>
        {/* RefreshButton slot — the manual sync trigger gets dropped in here by another slice. */}
        <div id="refresh-button-slot" />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Open requests" value={openRequests.count ?? 0} href="/admin/requests?status=open" />
        <StatCard
          label="Completed requests"
          value={completedRequests.count ?? 0}
          href="/admin/requests?status=completed"
        />
        <StatCard
          label="Pending submissions"
          value={pendingSubmissions.count ?? 0}
          href="/admin/instructor-submissions"
        />
        <StatCard label="Unread messages" value={unreadMessages.count ?? 0} href="/admin/contact-messages" />
      </div>
    </div>
  );
}
