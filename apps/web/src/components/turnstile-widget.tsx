"use client";

import Script from "next/script";
import { useEffect, useId, useRef, useState } from "react";

import { publicEnv } from "@/lib/env";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void },
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

/**
 * Cloudflare Turnstile widget. Calls `onToken` with the verification token once solved, and
 * with an empty string if the token expires. The server route is the real gate — this only
 * collects the token to send along with the form.
 */
export function TurnstileWidget({ onToken }: { onToken: (token: string) => void }) {
  const containerId = useId();
  const widgetIdRef = useRef<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    if (!scriptReady || !siteKey) return;
    const container = document.getElementById(containerId);
    if (!container || !window.turnstile) return;

    widgetIdRef.current = window.turnstile.render(container, {
      sitekey: siteKey,
      callback: (token) => onToken(token),
      "expired-callback": () => onToken(""),
    });
  }, [scriptReady, siteKey, containerId, onToken]);

  if (!siteKey) {
    return <p className="text-xs text-muted-foreground">Captcha is not configured.</p>;
  }

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js"
        async
        defer
        onReady={() => setScriptReady(true)}
      />
      <div id={containerId} />
    </>
  );
}
