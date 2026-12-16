"use client";

import { useState } from "react";

import { TurnstileWidget } from "@/components/turnstile-widget";

type Status = "idle" | "submitting" | "success" | "error";

export function InstructorSubmissionForm() {
  const [instructorEmail, setInstructorEmail] = useState("");
  const [courseUrl, setCourseUrl] = useState("");
  const [title, setTitle] = useState("");
  const [listPrice, setListPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [advertisedPrice, setAdvertisedPrice] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponExpiresAt, setCouponExpiresAt] = useState("");
  const [attestsOwnership, setAttestsOwnership] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStatus("submitting");
    setError(null);

    try {
      const res = await fetch("/api/instructor-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instructorEmail,
          courseUrl,
          title,
          listPrice: listPrice || undefined,
          currency: currency || undefined,
          advertisedPrice: advertisedPrice || undefined,
          couponCode,
          couponExpiresAt: couponExpiresAt ? new Date(couponExpiresAt).toISOString() : "",
          attestsOwnership,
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
        Thanks — your course has been submitted for review. We&apos;ll email you once it&apos;s approved.
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
      <div>
        <label htmlFor="sub-email" className="mb-1 block text-sm font-medium text-foreground">
          Your email
        </label>
        <input
          id="sub-email"
          type="email"
          required
          value={instructorEmail}
          onChange={(event) => setInstructorEmail(event.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label htmlFor="sub-url" className="mb-1 block text-sm font-medium text-foreground">
          Course URL
        </label>
        <input
          id="sub-url"
          type="url"
          required
          value={courseUrl}
          onChange={(event) => setCourseUrl(event.target.value)}
          placeholder="https://"
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label htmlFor="sub-title" className="mb-1 block text-sm font-medium text-foreground">
          Course title
        </label>
        <input
          id="sub-title"
          required
          maxLength={300}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="sub-list-price" className="mb-1 block text-sm font-medium text-foreground">
            List price <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <input
            id="sub-list-price"
            type="number"
            min="0"
            step="0.01"
            value={listPrice}
            onChange={(event) => setListPrice(event.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="sub-currency" className="mb-1 block text-sm font-medium text-foreground">
            Currency
          </label>
          <input
            id="sub-currency"
            maxLength={3}
            value={currency}
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div>
        <label htmlFor="sub-advertised-price" className="mb-1 block text-sm font-medium text-foreground">
          Advertised (discounted) price <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="sub-advertised-price"
          type="number"
          min="0"
          step="0.01"
          value={advertisedPrice}
          onChange={(event) => setAdvertisedPrice(event.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="sub-coupon-code" className="mb-1 block text-sm font-medium text-foreground">
            Coupon code <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <input
            id="sub-coupon-code"
            maxLength={64}
            value={couponCode}
            onChange={(event) => setCouponCode(event.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="sub-coupon-expires" className="mb-1 block text-sm font-medium text-foreground">
            Coupon expires {couponCode ? "" : "(optional)"}
          </label>
          <input
            id="sub-coupon-expires"
            type="date"
            required={!!couponCode}
            value={couponExpiresAt}
            onChange={(event) => setCouponExpiresAt(event.target.value)}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          />
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Prices you report here are labelled &quot;advertised by the instructor, not verified&quot; until
        confirmed through an authorized feed.
      </p>

      <label className="flex items-start gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          required
          checked={attestsOwnership}
          onChange={(event) => setAttestsOwnership(event.target.checked)}
          className="mt-1"
        />
        I confirm I own or represent this course and may share this information about it.
      </label>

      <TurnstileWidget onToken={setTurnstileToken} />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "submitting" || !attestsOwnership || !turnstileToken}
        className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground disabled:opacity-50"
      >
        {status === "submitting" ? "Submitting…" : "Submit course"}
      </button>
    </form>
  );
}
