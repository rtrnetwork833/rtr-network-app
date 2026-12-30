import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

function activeSessionToken(request: NextRequest) {
  const cookies = request.cookies.getAll("rtr_session");
  if (!cookies.length) return null;
  return cookies.length === 1 ? cookies[0].value : "";
}

export async function proxy(request: NextRequest) {
  const activeToken = activeSessionToken(request);
  if (activeToken !== null) {
    if (!activeToken) return NextResponse.redirect(new URL("/login", request.url));
    const verifier = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const { data: { user }, error } = await verifier.auth.getUser(activeToken);
    if (error || !user) return NextResponse.redirect(new URL("/login", request.url));
    return NextResponse.next({ request });
  }

  const response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  return response;
}

export const config = {
  matcher: ["/((?!login|api|_next/static|_next/image|favicon.ico|logo.png|manifest.json|sw.js).*)"],
};