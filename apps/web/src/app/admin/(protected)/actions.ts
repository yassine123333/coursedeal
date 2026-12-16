"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import type { InstructorSubmissionStatus, RequestStatus } from "@/lib/supabase/types";

/**
 * Admin writes. These all use the admin's own authenticated client (anon key, bound to their
 * session) — never the service-role client — so RLS's `private.is_admin()` policies are the
 * thing actually gating the write, not application code alone.
 */

export async function updateRequestStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as RequestStatus;
  const adminNotes = String(formData.get("adminNotes") ?? "");
  if (!id) return;

  const supabase = await createClient();
  await supabase
    .from("course_requests")
    .update({
      status,
      admin_notes: adminNotes || null,
      completed_at: status === "completed" ? new Date().toISOString() : null,
      contacted_at: status === "contacted" ? new Date().toISOString() : undefined,
    })
    .eq("id", id);

  revalidatePath("/admin/requests");
  revalidatePath(`/admin/requests/${id}`);
}

export async function reviewInstructorSubmission(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "") as InstructorSubmissionStatus;
  const adminNotes = String(formData.get("adminNotes") ?? "");
  if (!id || (decision !== "approved" && decision !== "rejected")) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  await supabase
    .from("instructor_submissions")
    .update({
      status: decision,
      admin_notes: adminNotes || null,
      reviewed_by: user?.id ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id);

  revalidatePath("/admin/instructor-submissions");
}

export async function markContactMessageRead(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();
  await supabase.from("contact_messages").update({ read_at: new Date().toISOString() }).eq("id", id);

  revalidatePath("/admin/contact-messages");
}
