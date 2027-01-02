"use client";

import type { TurnstileInstance } from "@marsidev/react-turnstile";

type CaptchaToken = { value: string; createdAt: number };

// Module-level bridge so a single always-mounted Turnstile widget (rendered
// by providers.tsx) can serve every auth screen — signup, verify, resend —
// without unmounting between steps.
export const turnstileBridge = {
  widget: null as TurnstileInstance | null,
  token: null as CaptchaToken | null,
  errorCount: 0,
  retryFrame: null as number | null,
};

export function resetTurnstile() {
  turnstileBridge.token = null;
  turnstileBridge.errorCount = 0;
  turnstileBridge.widget?.reset();
}

export function retryTurnstile() {
  turnstileBridge.token = null;
  turnstileBridge.widget?.reset();
  if (turnstileBridge.retryFrame !== null) {
    window.cancelAnimationFrame(turnstileBridge.retryFrame);
  }
  turnstileBridge.retryFrame = window.requestAnimationFrame(() => {
    turnstileBridge.retryFrame = null;
    turnstileBridge.widget?.execute();
  });
}

export function handleTurnstileSuccess(token: string) {
  turnstileBridge.token = { value: token, createdAt: Date.now() };
  turnstileBridge.errorCount = 0;
}

export function handleTurnstileError() {
  turnstileBridge.token = null;
  if (turnstileBridge.errorCount >= 1) return;
  turnstileBridge.errorCount += 1;
  retryTurnstile();
}
