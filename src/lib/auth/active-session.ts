import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type ActiveSessionResult = {
  user: User | null;
  supabase: Awaited<ReturnType<typeof createClient>>;
  sessionMatches: boolean;
  error: unknown;
  status: number;
};

export function getCookieValue(request: Request, name: string) {
  const values = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item.startsWith(`${name}=`))
    .map((item) => {
      try {
        return decodeURIComponent(item.slice(name.length + 1));
      } catch {
        return "";
      }
    });
  return values.length === 1 ? values[0] : values.length > 1 ? "" : null;
}

function getBearerToken(request: Request) {
  return request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
}

export async function getActiveSession(request: Request): Promise<ActiveSessionResult> {
  const supabase = await createClient();
  const activeCookieToken = getCookieValue(request, "rtr_session");
  const bearerToken = getBearerToken(request);

  if (activeCookieToken === "") {
    return { user: null, supabase, sessionMatches: false, error: new Error("Ambiguous active session cookie."), status: 401 };
  }

  const activeToken = activeCookieToken ?? bearerToken;
  const { data: { user }, error } = activeToken
    ? await supabase.auth.getUser(activeToken)
    : await supabase.auth.getUser();

  if (error || !user) {
    return { user: null, supabase, sessionMatches: false, error, status: 401 };
  }

  if (activeCookieToken && bearerToken) {
    const { data: { user: bearerUser }, error: bearerError } = await supabase.auth.getUser(bearerToken);
    if (bearerError || !bearerUser || bearerUser.id !== user.id) {
      return {
        user: null,
        supabase,
        sessionMatches: false,
        error: bearerError ?? new Error("Bearer identity does not match the active session."),
        status: 409,
      };
    }
  }

  const { data: { user: cookieUser } } = await supabase.auth.getUser();
  return {
    user,
    supabase,
    sessionMatches: cookieUser?.id === user.id,
    error: null,
    status: 200,
  };
}

export function noStoreHeaders() {
  return {
    "Cache-Control": "private, no-store, no-cache, max-age=0, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };
}
