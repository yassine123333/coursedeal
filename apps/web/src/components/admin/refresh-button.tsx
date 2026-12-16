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
          "rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors",
          "hover:bg-muted",
          "disabled:cursor-not-allowed disabled:opacity-60",
        )}
      >
        {status === "pending" ? "Starting sync…" : "Refresh now"}
      </button>
      {status === "success" && (
        <p role="status" className="text-xs text-success">
          Sync started. It runs in GitHub Actions and may take a few minutes.
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
