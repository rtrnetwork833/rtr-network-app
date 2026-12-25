"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Fingerprint,
  Globe2,
  KeyRound,
  Languages,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  Mail,
  MessageCircle,
  Route,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import PaymentPinModal, { type PaymentPinMode } from "@/components/PaymentPinModal";
import {
  getNativeLanguageName,
  LANGUAGE_OPTIONS,
  type PreferredLanguage,
} from "@/lib/languages";
import { useTranslation } from "@/context/LanguageContext";

const supabase = createClient();
const SUPPORT_EMAIL = "support@rtrnetwork.com";
const COMMUNITY_LINKS = [
  { label: "X", href: "https://x.com/RTR_Network" },
  { label: "Telegram", href: "https://t.me/RTR_Network_Official" },
];

function totpQrImageSource(qrCode: string) {
  const dataUrl = /^data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)$/i.exec(qrCode);
  if (dataUrl) {
    const metadata = dataUrl[1];
    if (/;base64/i.test(metadata)) return qrCode;
    const payload = dataUrl[2].replace(/%(?![0-9a-f]{2})/gi, "%25");
    const svg = decodeURIComponent(payload);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  if (/^\s*<svg[\s>]/i.test(qrCode)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrCode.trim())}`;
  }
  return qrCode;
}

function normalizeLanguageSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

type SettingsProfile = {
  full_name: string | null;
  email: string | null;
  rtr_account_number: string | null;
  avatar_url: string | null;
  preferred_language: string;
  hasPaymentPin: boolean;
  hasWebAuthnCredential: boolean;
  webauthn_credential_id: string | null;
};
type SettingsAction =
  | "two_factor"
  | "biometric"
  | "password"
  | "payment_pin"
  | "language"
  | "whitepaper"
  | "roadmap"
  | "privacy"
  | "about"
  | "contact";
type MfaFactor = { id: string; factor_type: string; status: string; friendly_name?: string };

type AccountSettingsProps = {
  userId: string;
  email: string | null;
  profileName: string | null;
  avatar: string | null;
  onBack: () => void;
  onSignOut: () => void;
  onAvatarChanged: (url: string) => void;
};

async function readResponseError(response: Response, fallback: string) {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
    return body.error;
  }
  return fallback;
}

function imageBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Unable to process this image."));
    }, type, quality);
  });
}

export default function AccountSettings({
  userId,
  email,
  profileName,
  avatar,
  onBack,
  onSignOut,
  onAvatarChanged,
}: AccountSettingsProps) {
  const { language, setLanguage: updatePreferredLanguage, t } = useTranslation();
  const [profile, setProfile] = useState<SettingsProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<SettingsAction | null>(null);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [cameraUploadBusy, setCameraUploadBusy] = useState(false);
  const [languageQuery, setLanguageQuery] = useState("");
  const [copiedTotpSecret, setCopiedTotpSecret] = useState(false);
  const [totpFactors, setTotpFactors] = useState<MfaFactor[]>([]);
  const [passkeyIds, setPasskeyIds] = useState<string[]>([]);
  const [mfaLoading, setMfaLoading] = useState(false);
  const [totpFactorId, setTotpFactorId] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpQrCode, setTotpQrCode] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");
  const [paymentPinMode, setPaymentPinMode] = useState<PaymentPinMode>("setup");
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const credentialStorageKey = `rtr-webauthn-credential:${userId}`;

  useEffect(() => {
    let active = true;
    void fetch("/api/profile/settings", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(await readResponseError(response, "Unable to load account settings."));
        const body = await response.json() as { profile?: SettingsProfile | null };
        if (!body.profile) throw new Error("Your profile settings are unavailable.");
        if (!active) return;
        setProfile(body.profile);
      })
      .catch((error: unknown) => {
        if (active) setProfileError(error instanceof Error ? error.message : "Unable to load account settings.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (selectedAction !== "two_factor" && selectedAction !== "biometric") return;
    let active = true;
    setMfaLoading(true);
    const loadFactors = selectedAction === "two_factor"
      ? supabase.auth.mfa.listFactors().then(({ data, error }) => {
          if (error) throw error;
          if (active) {
            const factors = (data?.all ?? []) as MfaFactor[];
            setTotpFactors(factors.filter((factor) => factor.factor_type === "totp"));
          }
        })
      : supabase.auth.passkey.list().then(({ data, error }) => {
          if (error) throw error;
          if (active) setPasskeyIds((data ?? []).map((passkey) => passkey.id));
        });
    void loadFactors
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load security factors.");
      })
      .finally(() => {
        if (active) setMfaLoading(false);
      });
    return () => { active = false; };
  }, [selectedAction]);

  const activeTotpFactor = totpFactors.find((factor) => factor.status === "verified");
  const biometricEnabled = Boolean(
    profile?.hasWebAuthnCredential &&
    profile.webauthn_credential_id &&
    passkeyIds.includes(profile.webauthn_credential_id),
  );
  const accountNumber = profile?.rtr_account_number?.trim() || null;
  const displayName = profile?.full_name?.trim() || profileName || "RTR Network member";
  const displayEmail = profile?.email || email || "Email unavailable";
  const displayAvatar = profile?.avatar_url || avatar;

  function openAction(action: SettingsAction) {
    setSelectedAction(action);
    if (action === "language") setLanguageQuery("");
    if (action === "payment_pin") {
      setPaymentPinMode(profile?.hasPaymentPin ? "change" : "setup");
    }
    setMessage(null);
    setBusy(false);
  }

  async function copyAccountNumber() {
    if (!accountNumber) return;
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 1400);
    } catch (error) {
      console.error("Unable to copy RTR account number:", error);
      setMessage("Unable to copy the account number. Check clipboard permissions.");
    }
  }

  async function copyTotpSecret() {
    if (!totpSecret) return;
    try {
      await navigator.clipboard.writeText(totpSecret);
      setCopiedTotpSecret(true);
      window.setTimeout(() => setCopiedTotpSecret(false), 1400);
    } catch (error) {
      console.error("Unable to copy authenticator setup key:", error);
      setMessage("Unable to copy the setup key. Check clipboard permissions.");
    }
  }

  async function uploadAvatar(file: File | undefined) {
    setPhotoSheetOpen(false);
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 15 * 1024 * 1024) {
      setProfileError("Choose an image no larger than 15 MB.");
      return;
    }

    setCameraUploadBusy(true);
    setProfileError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 400 / bitmap.width, 400 / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser cannot process profile images.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();

      let compressed = await imageBlob(canvas, "image/webp", 0.84);
      if (compressed.type !== "image/webp") {
        compressed = await imageBlob(canvas, "image/jpeg", 0.84);
      }
      if (compressed.size > 2 * 1024 * 1024) {
        compressed = await imageBlob(canvas, compressed.type, 0.68);
      }
      if (compressed.size > 2 * 1024 * 1024) {
        throw new Error("This image could not be compressed below 2 MB.");
      }

      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { "Content-Type": compressed.type },
        body: compressed,
      });
      if (!response.ok) throw new Error(await readResponseError(response, "Unable to save your profile picture."));
      const body = await response.json() as { avatarUrl?: string };
      const avatarUrl = body.avatarUrl;
      if (!avatarUrl) throw new Error("The avatar upload response was invalid.");
      setProfile((current) => current ? { ...current, avatar_url: avatarUrl } : current);
      onAvatarChanged(avatarUrl);
    } catch (uploadError) {
      setProfileError(uploadError instanceof Error ? uploadError.message : "Unable to save your profile picture.");
    } finally {
      setCameraUploadBusy(false);
    }
  }

  async function refreshMfaFactors() {
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    const factors = (data?.all ?? []) as MfaFactor[];
    setTotpFactors(factors.filter((factor) => factor.factor_type === "totp"));
  }

  async function refreshPasskeys() {
    const { data, error } = await supabase.auth.passkey.list();
    if (error) throw error;
    setPasskeyIds((data ?? []).map((passkey) => passkey.id));
  }

  async function enrollTotp() {
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "RTR Network Authenticator",
        issuer: "RTR Network",
      });
      if (error) throw error;
      setTotpFactorId(data.id);
      setTotpSecret(data.totp.secret);
      setTotpQrCode(data.totp.qr_code);
    } catch (mfaError) {
      setMessage(mfaError instanceof Error ? mfaError.message : "Unable to start authenticator setup.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyTotp() {
    if (!totpFactorId || !/^\d{6}$/.test(totpCode)) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: totpFactorId,
        code: totpCode,
      });
      if (error) throw error;
      setTotpFactorId(null);
      setTotpSecret(null);
      setTotpQrCode(null);
      setTotpCode("");
      await refreshMfaFactors();
      setMessage("Authenticator app 2FA is enabled.");
    } catch (mfaError) {
      setMessage(mfaError instanceof Error ? mfaError.message : "Unable to verify the authenticator code.");
    } finally {
      setBusy(false);
    }
  }

  async function disableTotp() {
    if (!activeTotpFactor) return;
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId: activeTotpFactor.id });
      if (error) throw error;
      await refreshMfaFactors();
      setMessage("Authenticator app 2FA has been disabled.");
    } catch (mfaError) {
      setMessage(mfaError instanceof Error ? mfaError.message : "Unable to disable authenticator app 2FA.");
    } finally {
      setBusy(false);
    }
  }

  async function registerBiometric() {
    if (typeof PublicKeyCredential === "undefined" || !navigator.credentials) {
      setMessage("This browser does not support device biometrics.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { data: options, error: optionsError } = await supabase.auth.passkey.startRegistration();
      if (optionsError) throw optionsError;
      if (!options) throw new Error("The passkey service returned no registration options.");
      const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON({
        rp: options.options.rp,
        user: options.options.user,
        challenge: options.options.challenge,
        pubKeyCredParams: options.options.pubKeyCredParams,
        timeout: options.options.timeout,
        excludeCredentials: options.options.excludeCredentials,
        authenticatorSelection: options.options.authenticatorSelection,
        attestation: options.options.attestation,
      });
      publicKey.authenticatorSelection = {
        ...publicKey.authenticatorSelection,
        authenticatorAttachment: "platform",
        userVerification: "required",
      };
      const credential = await navigator.credentials.create({ publicKey });
      if (!(credential instanceof PublicKeyCredential)) {
        throw new Error("Device biometric registration was cancelled.");
      }
      const serialized = credential.toJSON();
      const { data: registered, error: verifyError } = await supabase.auth.passkey.verifyRegistration({
        challengeId: options.challenge_id,
        credential: serialized,
      });
      if (verifyError) throw verifyError;
      if (!registered?.id) throw new Error("The passkey service returned an invalid credential.");

      const saveResponse = await fetch("/api/profile/webauthn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentialId: registered.id }),
      });
      if (!saveResponse.ok) {
        throw new Error(await readResponseError(saveResponse, "Unable to save the biometric credential."));
      }
      window.localStorage.setItem(credentialStorageKey, registered.id);
      setProfile((current) => current
        ? { ...current, hasWebAuthnCredential: true, webauthn_credential_id: registered.id }
        : current);
      await refreshPasskeys();
      setMessage("Device biometrics are registered for in-session confirmation.");
    } catch (biometricError) {
      setMessage(biometricError instanceof Error ? biometricError.message : "Unable to register device biometrics.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyBiometric() {
    if (typeof PublicKeyCredential === "undefined" || !navigator.credentials) {
      setMessage("This browser does not support device biometrics.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { data: options, error: optionsError } = await supabase.auth.passkey.startAuthentication();
      if (optionsError) throw optionsError;
      if (!options) throw new Error("The passkey service returned no authentication options.");
      const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON({
        challenge: options.options.challenge,
        timeout: options.options.timeout,
        rpId: options.options.rpId,
        allowCredentials: options.options.allowCredentials,
        userVerification: options.options.userVerification,
      });
      publicKey.userVerification = "required";
      const credential = await navigator.credentials.get({ publicKey });
      if (!(credential instanceof PublicKeyCredential)) {
        throw new Error("Device biometric verification was cancelled.");
      }
      const { error: verifyError } = await supabase.auth.passkey.verifyAuthentication({
        challengeId: options.challenge_id,
        credential: credential.toJSON(),
      });
      if (verifyError) throw verifyError;
      setMessage("Device biometric verification succeeded.");
    } catch (biometricError) {
      setMessage(biometricError instanceof Error ? biometricError.message : "Unable to verify device biometrics.");
    } finally {
      setBusy(false);
    }
  }

  async function removeBiometric() {
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.auth.passkey.list();
      if (error) throw error;
      const credentialId = profile?.webauthn_credential_id;
      const passkey = (data ?? []).find((item) => item.id === credentialId);
      if (!passkey) throw new Error("The saved passkey could not be found. Sign in again before removing it.");
      const { error: deleteError } = await supabase.auth.passkey.delete({ passkeyId: passkey.id });
      if (deleteError) throw deleteError;
      const removeResponse = await fetch("/api/profile/webauthn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credentialId: null }),
      });
      if (!removeResponse.ok) {
        throw new Error(await readResponseError(removeResponse, "Unable to clear the saved authenticator."));
      }
      window.localStorage.removeItem(credentialStorageKey);
      setProfile((current) => current
        ? { ...current, hasWebAuthnCredential: false, webauthn_credential_id: null }
        : current);
      await refreshMfaFactors();
      setMessage("Device biometric registration was removed.");
    } catch (biometricError) {
      setMessage(biometricError instanceof Error ? biometricError.message : "Unable to remove device biometrics.");
    } finally {
      setBusy(false);
    }
  }

  async function changeSignInPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (
      !/^\d{6}$/.test(currentPassword) ||
      !/^\d{6}$/.test(newPassword) ||
      newPassword !== confirmPassword
    ) {
      setMessage("Enter your current 6-digit PIN and confirm the same new 6-digit sign-in PIN.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/change-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPin: currentPassword, newPin: newPassword }),
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(await readResponseError(response, "Unable to update your sign-in PIN."));
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Your sign-in PIN has been updated.");
    } catch (passwordError) {
      setMessage(passwordError instanceof Error ? passwordError.message : "Unable to update your sign-in PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function savePaymentPin(pin: string, confirmation: string, currentPin: string) {
    setBusy(true);
    setMessage(null);
    try {
      const hasPin = profile?.hasPaymentPin === true;
      const response = await fetch("/api/auth/verify-payment-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: hasPin ? "change" : "setup",
          pin,
          confirmation,
          ...(hasPin ? { currentPin } : {}),
        }),
        cache: "no-store",
      });
      if (!response.ok) throw new Error(await readResponseError(response, "Unable to save your Payment PIN."));
      setProfile((current) => current ? { ...current, hasPaymentPin: true } : current);
      setSelectedAction(null);
      setMessage(null);
    } catch (pinError) {
      setMessage(pinError instanceof Error ? pinError.message : "Unable to save your Payment PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLanguage(nextLanguage: PreferredLanguage) {
    setBusy(true);
    setMessage(null);
    try {
      await updatePreferredLanguage(nextLanguage);
      setProfile((current) => current ? { ...current, preferred_language: nextLanguage } : current);
      setSelectedAction(null);
    } catch (languageError) {
      setMessage(languageError instanceof Error ? languageError.message : "Unable to save your language.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSupportTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: ticketSubject, message: ticketMessage }),
      });
      if (!response.ok) throw new Error(await readResponseError(response, "Unable to submit your support request."));
      setTicketSubject("");
      setTicketMessage("");
      setMessage("Your support request was submitted and added to the support queue.");
    } catch (ticketError) {
      setMessage(ticketError instanceof Error ? ticketError.message : "Unable to submit your support request.");
    } finally {
      setBusy(false);
    }
  }

  const settingsRows: Array<[SettingsAction | "sign_out", string, typeof ShieldCheck]> = [
    ["two_factor", "Two-Factor Authentication (2FA)", ShieldCheck],
    ["biometric", "Enable Fingerprint / Face ID", Fingerprint],
    ["password", "Change Your Password", KeyRound],
    ["payment_pin", "Add / Change Your Payment PIN", LockKeyhole],
    ["language", "Change Your Language", Languages],
    ["whitepaper", "Read Whitepaper", BookOpen],
    ["roadmap", "Read Roadmap", Route],
    ["privacy", "Privacy Policy", ShieldCheck],
    ["about", "About Us", Globe2],
    ["contact", "Contact Us", MessageCircle],
    ["sign_out", "Sign out", LogOut],
  ];

  const actionTitles: Record<SettingsAction, string> = {
    two_factor: "Two-Factor Authentication",
    biometric: "Fingerprint / Face ID",
    password: "Change Your Password",
    payment_pin: "Add / Change Your Payment PIN",
    language: "Change Your Language",
    whitepaper: "RTR Network Whitepaper",
    roadmap: "RTR Network Roadmap",
    privacy: "Privacy Policy",
    about: "About RTR Network",
    contact: "Support & Contact",
  };

  const filteredLanguages = [...LANGUAGE_OPTIONS]
    .sort((left, right) => left.englishName.localeCompare(right.englishName))
    .filter((item) => {
    const nativeName = getNativeLanguageName(item);
    const query = normalizeLanguageSearch(languageQuery.trim());
    return !query ||
      normalizeLanguageSearch(nativeName).includes(query) ||
      normalizeLanguageSearch(item.englishName).includes(query);
  });

  function renderDetail() {
    switch (selectedAction) {
      case "two_factor":
        return (
          <div className="settings-detail-content">
            <div className="settings-security-status">
              <ShieldCheck size={20} />
              <div>
                <strong>{t("Authenticator app (TOTP)")}</strong>
                <span>{activeTotpFactor ? t("Enabled") : t("Not enabled")}</span>
              </div>
            </div>
            {mfaLoading ? <p className="settings-muted">{t("Checking your 2FA status...")}</p> : null}
            {!activeTotpFactor && !totpFactorId && (
              <button className="settings-primary-button" type="button" disabled={busy || mfaLoading} onClick={() => void enrollTotp()}>
                {t("Set up authenticator app")}
              </button>
            )}
            {totpFactorId && totpQrCode && (
              <div className="settings-factor-setup">
                <p>Scan this QR code with an authenticator app, then enter the 6-digit code it generates.</p>
                <img
                  className="settings-totp-qr"
                  src={totpQrImageSource(totpQrCode)}
                  alt="Authenticator setup QR code"
                />
                {totpSecret && (
                  <div className="settings-totp-secret-row">
                    <code className="settings-totp-secret">{totpSecret}</code>
                    <button
                      className="settings-totp-copy"
                      type="button"
                      onClick={() => void copyTotpSecret()}
                    >
                      <Copy size={15} />
                      {copiedTotpSecret ? t("Copied") : t("Copy")}
                    </button>
                  </div>
                )}
                <form onSubmit={(event) => { event.preventDefault(); void verifyTotp(); }}>
                  <label>
                    {t("6-digit verification code")}
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={totpCode}
                      onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, ""))}
                    />
                  </label>
                  <button className="settings-primary-button" type="submit" disabled={busy || totpCode.length !== 6}>
                    {busy ? t("Verifying...") : t("Verify & Enable 2FA")}
                  </button>
                </form>
              </div>
            )}
            {activeTotpFactor && (
              <button className="settings-danger-button" type="button" disabled={busy} onClick={() => void disableTotp()}>
                {t("Disable authenticator app 2FA")}
              </button>
            )}
            <p className="settings-muted">Authenticator codes are verified by Supabase Auth. Keep your authenticator available when signing in from a new session.</p>
          </div>
        );
      case "biometric":
        return (
          <div className="settings-detail-content">
            <div className="settings-security-status">
              <Fingerprint size={20} />
              <div>
                <strong>{t("Device biometrics")}</strong>
                <span>{biometricEnabled ? t("Enabled") : t("Not enabled")}</span>
              </div>
            </div>
            {mfaLoading ? <p className="settings-muted">{t("Checking your device security status...")}</p> : null}
            {biometricEnabled ? (
              <>
                <button className="settings-primary-button" type="button" disabled={busy} onClick={() => void verifyBiometric()}>
                  {busy ? t("Waiting for device...") : t("Verify with Fingerprint / Face ID")}
                </button>
                <button className="settings-danger-button" type="button" disabled={busy} onClick={() => void removeBiometric()}>
                  {t("Remove this device")}
                </button>
              </>
            ) : (
              <button className="settings-primary-button" type="button" disabled={busy || mfaLoading} onClick={() => void registerBiometric()}>
                {busy ? t("Waiting for device...") : t("Register Fingerprint / Face ID")}
              </button>
            )}
            <p className="settings-muted">Biometrics confirm your identity on this device while you remain signed in. They do not replace your Supabase sign-in credentials.</p>
          </div>
        );
      case "password":
        return (
          <div className="settings-detail-content">
            <p className="settings-muted">Verify your current credential, then set a new 6-digit sign-in PIN. This is separate from your Payment PIN.</p>
            <form className="settings-form" onSubmit={(event) => void changeSignInPassword(event)}>
              <label>{t("Current 6-digit sign-in PIN")}
                <input type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
              </label>
              <label>{t("New 6-digit sign-in PIN")}
                <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
              </label>
              <label>{t("Confirm new sign-in PIN")}
                <input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value.replace(/\D/g, "").slice(0, 6))} required />
              </label>
              <button className="settings-primary-button" type="submit" disabled={busy}>{busy ? t("Updating...") : t("Update sign-in PIN")}</button>
            </form>
          </div>
        );
      case "language":
        return (
          <div className="settings-detail-content">
            <p className="settings-muted">{t("Choose a preferred language for your account.")}</p>
            <input
              className="settings-language-search"
              type="search"
              value={languageQuery}
              onChange={(event) => setLanguageQuery(event.target.value)}
              placeholder={t("Search languages")}
              aria-label={t("Search languages")}
            />
            <div className="settings-language-options">
              {filteredLanguages.length ? filteredLanguages.map((item) => (
                <button className={language === item.value ? "selected" : ""} type="button" key={item.value} disabled={busy} onClick={() => void saveLanguage(item.value)}>
                  <span><strong>{getNativeLanguageName(item)}</strong><small>{item.englishName}</small></span>
                  {language === item.value && <Check size={16} />}
                </button>
              )) : <p className="settings-muted">{t("No matching languages.")}</p>}
            </div>
          </div>
        );
      case "whitepaper":
        return (
          <article className="settings-reader">
            <span className="eyebrow">RTR NETWORK · OVERVIEW</span>
            <h2>Account and Ecosystem Overview</h2>
            <p>RTR Network brings account access, node-plan activation, RTR balance tracking, account-to-account transfers, and wallet tools together in one interface.</p>
            <h3>Utility nodes</h3>
            <p>The app presents node booster tiers with configured rates and time windows. Activations and the displayed balance are managed through the application’s Supabase-backed account records.</p>
            <h3>RTR transfers</h3>
            <p>Eligible accounts can send RTR to another registered account or submit a wallet withdrawal request. Account transfers are confirmed by the platform and shown in the transaction history.</p>
            <h3>Wallet tools</h3>
            <p>The portfolio includes non-custodial wallet connectivity, asset discovery, swap routing, and transaction history. On-chain actions require confirmation in the connected wallet.</p>
            <p className="settings-draft-note">This reader summarizes current app features and is not an audited technical specification or investment document.</p>
          </article>
        );
      case "roadmap":
        return (
          <div className="settings-detail-content">
            <p className="settings-muted">Milestone themes; no delivery dates or guarantees are stated.</p>
            <ol className="settings-roadmap">
              <li><strong>Phase 1 · Account foundation</strong><span>Authentication, profiles, node-plan activation, and balance visibility.</span></li>
              <li><strong>Phase 2 · Secure RTR utility</strong><span>Payment PIN security, account transfers, withdrawal requests, and activity receipts.</span></li>
              <li><strong>Phase 3 · Wallet and portfolio</strong><span>Wallet connectivity, asset views, swap routing, and transaction history.</span></li>
              <li><strong>Phase 4 · Ecosystem expansion</strong><span>Continue improving account security and expand utility experiences as the product evolves.</span></li>
            </ol>
          </div>
        );
      case "privacy":
        return (
          <div className="settings-detail-content settings-privacy-notice">
            <ShieldCheck size={24} />
            <h3>Privacy Policy not published</h3>
            <p>An approved Privacy Policy has not been supplied for this app. We have not invented legal terms. Contact support for assistance.</p>
            <a href={`mailto:${SUPPORT_EMAIL}`}><Mail size={16} />{SUPPORT_EMAIL}</a>
          </div>
        );
      case "about":
        return (
          <article className="settings-reader">
            <span className="eyebrow">ABOUT</span>
            <h2>RTR Network</h2>
            <p>RTR Network is a digital account and utility platform centered on RTR balances, node-plan controls, peer transfers, and wallet-based ecosystem tools.</p>
            <h3>Mission</h3>
            <p>Make the account’s RTR activity and available utility tools easy to access, understand, and manage from one mobile-first experience.</p>
            <h3>Utility nodes</h3>
            <p>Node plans are represented in the app as time-bounded activations with the rates shown in the Upgrades area. Account activity is displayed in the dashboard.</p>
            <h3>Ecosystem vision</h3>
            <p>Continue building a connected experience across account security, RTR transfers, wallet tools, and community tasks.</p>
          </article>
        );
      case "contact":
        return (
          <div className="settings-detail-content">
            <a className="settings-contact-link" href={`mailto:${SUPPORT_EMAIL}`}><Mail size={17} />{SUPPORT_EMAIL}</a>
            <div className="settings-community-links">
              {COMMUNITY_LINKS.map((link) => (
                <a href={link.href} target="_blank" rel="noreferrer" key={link.href}>
                  <ArrowUpRight size={15} />{link.label}
                </a>
              ))}
            </div>
            <form className="settings-form" onSubmit={(event) => void submitSupportTicket(event)}>
              <label>{t("Subject")}
                <input maxLength={120} value={ticketSubject} onChange={(event) => setTicketSubject(event.target.value)} required />
              </label>
              <label>{t("Message")}
                <textarea maxLength={4000} rows={5} value={ticketMessage} onChange={(event) => setTicketMessage(event.target.value)} required />
              </label>
              <button className="settings-primary-button" type="submit" disabled={busy}>{busy ? t("Submitting...") : t("Submit support request")}</button>
            </form>
            <p className="settings-muted">Requests are stored as open support tickets for follow-up.</p>
          </div>
        );
      default:
        return null;
    }
  }

  return (
    <main className="app-shell settings-shell">
      {selectedAction !== "payment_pin" && (
        <header className="topbar">
          <button
            className="settings-back"
            type="button"
            onClick={() => {
              if (selectedAction) {
                setSelectedAction(null);
                setMessage(null);
              } else {
                onBack();
              }
            }}
            aria-label={selectedAction ? "Back to account settings" : "Back to dashboard"}
          >
            <ArrowLeft size={20} />
          </button>
          <strong className="settings-top-title">
            {t(selectedAction ? actionTitles[selectedAction] : "Account Settings")}
          </strong>
          <div className="avatar-button" aria-hidden="true">
            {displayAvatar ? <img src={displayAvatar} alt="" /> : <UserRound size={20} />}
          </div>
        </header>
      )}

      <section className="settings-content">
        <div className="settings-identity">
          <button
            type="button"
            className="settings-avatar settings-avatar-button"
            onClick={() => setPhotoSheetOpen(true)}
            aria-label="Change profile picture"
            disabled={cameraUploadBusy}
          >
            <span className="settings-avatar-image">
              {displayAvatar ? <img src={displayAvatar} alt="Profile" /> : <UserRound size={30} />}
            </span>
            <span className="settings-camera-badge">
              {cameraUploadBusy ? <LoaderCircle className="animate-spin" size={15} /> : <Camera size={15} />}
            </span>
          </button>
          <span className="eyebrow">{t("ACCOUNT SECURITY")}</span>
          <h1 data-no-translate>{displayName}</h1>
          <p data-no-translate>{displayEmail}</p>
          {accountNumber && (
            <button className="settings-account-number" type="button" onClick={() => void copyAccountNumber()}>
              <span>{t("RTR Account Number")} · {accountNumber}</span>
              {copiedAccount ? <Check size={15} /> : <Copy size={15} />}
            </button>
          )}
        </div>

        {profileError && <div className="settings-feedback error" role="alert">{profileError}</div>}
        {selectedAction ? (
          <section className="settings-sheet" aria-label={t(actionTitles[selectedAction])}>
            {message && <div className="settings-feedback" role="status">{message}</div>}
            {renderDetail()}
          </section>
        ) : (
          <div className="settings-list">
            {settingsRows.map(([action, label, Icon]) => (
              <button
                className={`settings-row${action === "sign_out" ? " settings-signout" : ""}`}
                type="button"
                key={action}
                disabled={action === "payment_pin" && !profile}
                onClick={() => action === "sign_out"
                  ? onSignOut()
                  : openAction(action)}
              >
                <span><Icon size={18} />{t(label)}</span>
                <span className="settings-row-trailing">
                  {action === "payment_pin" && profile && (
                    <small className={`settings-row-status${profile.hasPaymentPin ? " active" : ""}`}>
                      {profile.hasPaymentPin ? t("Active") : t("Not Set")}
                    </small>
                  )}
                  <ChevronRight size={16} />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      <input
        ref={cameraInput}
        className="settings-hidden-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => void uploadAvatar(event.target.files?.[0])}
      />
      <input
        ref={galleryInput}
        className="settings-hidden-input"
        type="file"
        accept="image/*"
        onChange={(event) => void uploadAvatar(event.target.files?.[0])}
      />

      {photoSheetOpen && (
        <div className="settings-photo-backdrop" role="presentation">
          <section className="settings-photo-sheet" role="dialog" aria-modal="true" aria-labelledby="photo-sheet-title">
            <div className="settings-photo-sheet-head">
              <h2 id="photo-sheet-title">{t("Profile picture")}</h2>
              <button type="button" onClick={() => setPhotoSheetOpen(false)} aria-label={t("Close photo options")}><X size={18} /></button>
            </div>
            <button type="button" onClick={() => cameraInput.current?.click()}><Camera size={18} />{t("Take Photo")}</button>
            <button type="button" onClick={() => galleryInput.current?.click()}><UserRound size={18} />{t("Choose from Gallery")}</button>
          </section>
        </div>
      )}

      {selectedAction === "payment_pin" && (
        <PaymentPinModal
          mode={paymentPinMode}
          busy={busy}
          error={message}
          onClose={() => { setSelectedAction(null); setMessage(null); }}
          onSubmit={(pin, confirmation, currentPin) => void savePaymentPin(pin, confirmation, currentPin)}
        />
      )}
    </main>
  );
}
