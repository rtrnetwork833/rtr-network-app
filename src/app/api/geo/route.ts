import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const raw =
    request.headers.get("x-vercel-ip-country") ??
    request.headers.get("cf-ipcountry") ??
    request.headers.get("x-country-code");
  const country =
    raw && /^[A-Za-z]{2}$/.test(raw.trim()) ? raw.trim().toUpperCase() : null;
  return NextResponse.json(
    { country },
    { headers: { "Cache-Control": "no-store" } },
  );
}
