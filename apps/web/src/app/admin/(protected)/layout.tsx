import { redirect } from "next/navigation";

import { AdminNav } from "@/components/admin/admin-nav";
import { Container } from "@/components/ui/container";
import { createClient } from "@/lib/supabase/server";

// Every admin page reads the session (cookies) and queries the database — there's nothing to
// prerender here, so render this whole subtree as a normal blocking (dynamic) route rather than
// fighting Cache Components' static/Suspense model for an authenticated-only dashboard.
export const instant = false;

/**
 * Gates everything under /admin (except /admin/login, which lives outside this route group)
 * on an authenticated Supabase Auth session that is also listed in `admin_users`. The
 * `admin_users_self_read` RLS policy lets a signed-in user read their own row, so this query
 * works with the user's own anon-key session — no service role needed here.
 */
export default async function AdminProtectedLayout({ children }: LayoutProps<"/admin">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const { data: adminRow } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!adminRow) {
    redirect("/admin/login");
  }

  return (
    <Container className="flex gap-8 py-10">
      <AdminNav />
      <div className="min-w-0 flex-1">{children}</div>
    </Container>
  );
}
