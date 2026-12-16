"use client";

import { useState } from "react";

import { cn } from "@/lib/cn";

type Status = "idle" | "pending" | "success" | "error";

export interface RefreshButtonProps {
  /** Limit the triggered sync to one source slug. Omit to sync every scheduled source. */
  source?: string;
  className?: string;
}

/**
 * Admin dashboard "Refresh now" button. Posts to `/api/admin/sync`, which dispatches the
 * `sync.yml` GitHub Actions workflow. The actual sync runs asynchronously in Actions; this
 * button only reports whether the dispatch request itself was accepted.
 */
export function RefreshButton({ source, className }: RefreshButtonProps) {
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);

  async function handleClick() {
    setStatus("pending");
    setMessage(null);
    try {
      const response = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: source ?? "" }),
      });

      if (response.status === 202) {
        setStatus("success");
        return;
      }

      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setStatus("error");
      setMessage(body?.error ?? "Could not start the sync.");
    } catch {
      setStatus("error");
      setMessage("Could not reach the server.");
    }
  }

  return (
    <div className={cn("inline-flex flex-col items-start gap-1", className)}>
      <button
        type="button"
        onClick={handleClick}
        disabled={status === "pending"}
        className={cn(
          "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
          "border-slate-300 bg-white text-slate-900 hover:bg-slate-50",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
      >
        {status === "pending" ? "Starting sync…" : "Refresh now"}
      </button>
      {status === "success" && (
        <p role="status" className="text-xs text-emerald-700">
          Sync started. It runs in GitHub Actions and may take a few minutes.
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="text-xs text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
