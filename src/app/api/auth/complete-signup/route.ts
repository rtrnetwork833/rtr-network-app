import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient, hashPaymentPin } from "@/lib/auth/payment-pin";

type CompleteSignupBody = {
  userId?: unknown;
  email?: unknown;
  fullName?: unknown;
  dateOfBirth?: unknown;
  phoneE164?: unknown;
  rtrAccountNumber?: unknown;
  paymentPin?: unknown;
  preferredLanguage?: unknown;
  referralCode?: unknown;
  signupCompletionToken?: unknown;
  captchaToken?: unknown;
};

const DUPLICATE_PHONE_MESSAGE = "This phone number is already registered to another account.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function newReferralCode() {
  return `RTR-${randomBytes(5).toString("hex").toUpperCase()}`;
}

async function deleteNewAuthUser(
  supabaseAdmin: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  userId: string,
) {
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("Unable to roll back new auth user after signup profile failure:", error);
    return false;
  }
  return true;
}

function errorText(error: { message: string; details: string; hint: string }) {
  return `${error.message} ${error.details} ${error.hint}`.toLowerCase();
}

// These Cloudflare error codes indicate a server/config-side problem rather
// than a bad token, so they are inconclusive — everything else that returns
// success:false (invalid/expired/duplicate token, hostname mismatch, etc.)
// is treated as a rejected verification.
const TURNSTILE_INCONCLUSIVE_CODES = new Set([
  "invalid-input-secret",
  "internal-error",
]);

async function verifyTurnstileToken(
  secret: string,
  token: string,
): Promise<"verified" | "rejected" | "unknown"> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token }),
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return "unknown";
    const result = await response.json() as { success?: unknown; "error-codes"?: unknown };
    if (result.success === true) return "verified";
    if (result.success === false) {
      const codes = Array.isArray(result["error-codes"]) ? result["error-codes"] : [];
      const inconclusive = codes.length > 0 && codes.every(
        (code) => typeof code === "string" && TURNSTILE_INCONCLUSIVE_CODES.has(code),
      );
      return inconclusive ? "unknown" : "rejected";
    }
    return "unknown";
  } catch (error) {
    console.error("Cloudflare Turnstile server verification request failed:", error);
    return "unknown";
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: CompleteSignupBody;
  try {
    body = await request.json() as CompleteSignupBody;
  } catch {
    return NextResponse.json({ error: "Invalid account details." }, { status: 400 });
  }

  const {
    userId,
    email,
    fullName,
    dateOfBirth,
    phoneE164,
    rtrAccountNumber,
    paymentPin,
    preferredLanguage,
    referralCode,
    signupCompletionToken,
    captchaToken,
  } = body;

  if (
    typeof userId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId) ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof fullName !== "string" ||
    !fullName.trim() ||
    fullName.length > 120 ||
    typeof dateOfBirth !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ||
    typeof phoneE164 !== "string" ||
    !/^\+[1-9]\d{6,14}$/.test(phoneE164) ||
    typeof rtrAccountNumber !== "string" ||
    !/^\d{7,15}$/.test(rtrAccountNumber) ||
    typeof paymentPin !== "string" ||
    !/^\d{6}$/.test(paymentPin) ||
    typeof preferredLanguage !== "string" ||
    !preferredLanguage.trim() ||
    (referralCode !== undefined && referralCode !== null && typeof referralCode !== "string") ||
    (typeof referralCode === "string" && referralCode.length > 64) ||
    typeof signupCompletionToken !== "string" ||
    !/^[a-f\d]{64}$/i.test(signupCompletionToken)
  ) {
    return NextResponse.json({ error: "Enter valid account details and 6-digit PINs." }, { status: 400 });
  }

  const supabaseAdmin = createServiceRoleClient();
  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Account setup is temporarily unavailable." }, { status: 503 });
  }

  const { data: userResult, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (userError) {
    console.error("New signup user verification failed:", userError);
    return NextResponse.json({ error: "Unable to verify the new account. Please try again." }, { status: 502 });
  }
  if (!userResult.user) {
    return NextResponse.json({ error: "The new account could not be verified." }, { status: 401 });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = userResult.user;
  const userMetadata = isRecord(user.user_metadata) ? user.user_metadata : {};
  const metadataMatchesSignup =
    userMetadata.signup_completion_token === signupCompletionToken &&
    userMetadata.display_name === fullName.trim() &&
    userMetadata.date_of_birth === dateOfBirth &&
    userMetadata.phone_e164 === phoneE164 &&
    userMetadata.rtr_account_number === rtrAccountNumber &&
    userMetadata.preferred_language === preferredLanguage;
  if (user.email?.trim().toLowerCase() !== normalizedEmail || !metadataMatchesSignup) {
    return NextResponse.json({ error: "The new account could not be verified." }, { status: 403 });
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  if (turnstileSecret) {
    const submittedCaptchaToken = typeof captchaToken === "string" && captchaToken.length > 0 && captchaToken.length <= 2048
      ? captchaToken
      : null;
    // Bot protection is mandatory once TURNSTILE_SECRET_KEY is configured:
    // a missing token or an explicit Cloudflare rejection rolls back the
    // just-created auth user instead of letting the signup through.
    const rejectSignup = async (error: string) => {
      const orphanedUserDeleted = await deleteNewAuthUser(supabaseAdmin, userId);
      return NextResponse.json({ error, orphanedUserDeleted }, { status: 403 });
    };
    if (!submittedCaptchaToken) {
      console.warn("Cloudflare Turnstile token missing; rejecting signup for user:", userId);
      return rejectSignup("Security verification failed. Please refresh the page and try again.");
    }
    const verification = await verifyTurnstileToken(turnstileSecret, submittedCaptchaToken);
    if (verification === "rejected") {
      console.warn("Cloudflare Turnstile rejected signup token for user:", userId);
      return rejectSignup("Cloudflare security verification failed. Please try again.");
    }
    if (verification === "unknown") {
      console.warn("Cloudflare Turnstile verification inconclusive (timeout/unreachable); continuing signup for user:", userId);
    }
  }

  let referredBy: string | null = null;
  const normalizedReferralCode = typeof referralCode === "string" ? referralCode.trim().toUpperCase() : "";
  if (normalizedReferralCode) {
    const { data: inviter, error: referralError } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("referral_code", normalizedReferralCode)
      .maybeSingle();
    if (referralError) {
      console.error("Signup referral code lookup failed:", referralError);
      const orphanedUserDeleted = await deleteNewAuthUser(supabaseAdmin, userId);
      return NextResponse.json(
        {
          error: "Unable to complete account setup. Please try again.",
          orphanedUserDeleted,
        },
        { status: 500 },
      );
    }
    if (inviter?.id !== userId) referredBy = inviter?.id ?? null;
  }

  let profileSaved = false;
  let profileSaveError: { code: string; message: string; details: string; hint: string } | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await supabaseAdmin
      .from("profiles")
      .upsert({
        id: userId,
        email: normalizedEmail,
        full_name: fullName.trim(),
        date_of_birth: dateOfBirth,
        phone_e164: phoneE164,
        rtr_account_number: rtrAccountNumber,
        payment_pin_hash: hashPaymentPin(paymentPin),
        preferred_language: preferredLanguage,
        referral_code: newReferralCode(),
        referred_by: referredBy,
      }, { onConflict: "id" });

    if (!error) {
      profileSaved = true;
      break;
    }
    profileSaveError = error;
    const details = errorText(error);
    const phoneUniqueConflict = error.code === "23505" &&
      (details.includes("phone_e164") || details.includes("rtr_account_number"));
    if (phoneUniqueConflict) {
      const orphanedUserDeleted = await deleteNewAuthUser(supabaseAdmin, userId);
      return NextResponse.json(
        {
          error: orphanedUserDeleted
            ? DUPLICATE_PHONE_MESSAGE
            : `${DUPLICATE_PHONE_MESSAGE} Signup cleanup could not be completed; please contact support.`,
          orphanedUserDeleted,
        },
        { status: 409 },
      );
    }
    if (!(error.code === "23505" && details.includes("referral_code"))) break;
  }

  if (!profileSaved) {
    console.error("Unable to save new signup profile:", profileSaveError);
    const orphanedUserDeleted = await deleteNewAuthUser(supabaseAdmin, userId);
    return NextResponse.json(
      {
        error: orphanedUserDeleted
          ? "Your profile could not be saved. Please try again."
          : "Your profile could not be saved, and account cleanup could not be completed. Please contact support.",
        orphanedUserDeleted,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ profileSaved: true });
}
