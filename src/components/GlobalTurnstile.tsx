"use client";

import { Turnstile } from "@marsidev/react-turnstile";
import {
  handleTurnstileError,
  handleTurnstileSuccess,
  retryTurnstile,
  turnstileBridge,
} from "@/lib/turnstile";

// Single invisible Turnstile widget mounted for the entire app session so the
// captcha token is available on every auth step (signup, verify, resend)
// without the widget ever unmounting between screens.
export default function GlobalTurnstile() {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  if (!siteKey) return null;
  return (
    <div
      style={{
        position: "fixed",
        left: "-9999px",
        top: "0",
        width: "1px",
        height: "1px",
        overflow: "hidden",
        opacity: 0,
        pointerEvents: "none",
      }}
      aria-hidden="true"
    >
      <Turnstile
        ref={(instance) => {
          turnstileBridge.widget = instance ?? null;
        }}
        siteKey={siteKey}
        options={{
          theme: "dark",
          size: "invisible",
          execution: "render",
          retry: "never",
          refreshExpired: "manual",
          refreshTimeout: "manual",
        }}
        scriptOptions={{
          onError: () => console.warn("[Turnstile] Script failed to load; continuing without captcha"),
        }}
        onSuccess={handleTurnstileSuccess}
        onExpire={retryTurnstile}
        onError={handleTurnstileError}
        onTimeout={retryTurnstile}
      />
    </div>
  );
}
