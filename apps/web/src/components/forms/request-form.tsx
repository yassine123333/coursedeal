"use client";

import Link from "next/link";
import { useState } from "react";

import { CoursePicker, type CourseOption } from "@/components/forms/course-picker";
import { TurnstileWidget } from "@/components/turnstile-widget";
import { PRIVACY_NOTICE_VERSION } from "@/lib/validation";

type Status = "idle" | "submitting" | "success" | "error";

export function RequestForm() {
  const [email, setEmail] = useState("");
  const [course, setCourse] = useState<CourseOption | null>(null);
  const [facebookProfileUrl, setFacebookProfileUrl] = useState("");
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!course) {
      setError("Please choose a course");
      return;
    }
    setStatus("submitting");
    setError(null);

    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          courseId: course.id,
          facebookProfileUrl,
          message,
          consent,
          turnstileToken,
        }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStatus("error");
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      setStatus("success");
    } catch {
      setStatus("error");
      setError("Something went wrong. Please try again.");
    }
  }

  if (status === "success") {
    return (
      <div role="status" className="rounded-md border border-success/30 bg-success/10 p-4 text-sm text-success">
        Thanks — we&apos;ve received your request and will be in touch by email.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <div>
        <label htmlFor="request-email" className="mb-1 block text-sm font-medium text-foreground">
          Email
        </label>
        <input
          id="request-email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div>
        <span className="mb-1 block text-sm font-medium text-foreground">Course</span>
        <CoursePicker selected={course} onSelect={setCourse} />
      </div>

      <div>
        <label htmlFor="request-facebook" className="mb-1 block text-sm font-medium text-foreground">
          Facebook profile URL <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="request-facebook"
          type="url"
          value={facebookProfileUrl}
          onChange={(event) => setFacebookProfileUrl(event.target.value)}
          placeholder="https://www.facebook.com/your-profile"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label htmlFor="request-message" className="mb-1 block text-sm font-medium text-foreground">
          Message <span className="font-normal text-muted-foreground">(optional, up to 2000 characters)</span>
        </label>
        <textarea
          id="request-message"
          maxLength={2000}
          rows={4}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="rounded-md border border-border bg-muted p-3 text-xs text-muted-foreground">
        We use your email and (if provided) Facebook profile only to follow up on this request.
        See our <Link href="/privacy" className="text-brand hover:underline">privacy notice</Link>{" "}
        (version {PRIVACY_NOTICE_VERSION}) for details and how to ask us to delete your data.
      </div>

      <label className="flex items-start gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(event) => setConsent(event.target.checked)}
          className="mt-1"
        />
        I have read and accept the privacy notice.
      </label>

      <TurnstileWidget onToken={setTurnstileToken} />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "submitting" || !consent || !turnstileToken}
        className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground disabled:opacity-50"
      >
        {status === "submitting" ? "Submitting…" : "Submit request"}
      </button>
    </form>
  );
}
