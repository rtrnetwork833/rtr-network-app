import { NextResponse } from "next/server";
import { hashPaymentPin } from "@/lib/auth/payment-pin";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: { pin?: unknown };
  try {
    body = await request.json() as { pin?: unknown };
  } catch {
    return NextResponse.json({ error: "Enter a valid 6-digit Payment PIN." }, { status: 400 });
  }
  if (typeof body.pin !== "string" || !/^\d{6}$/.test(body.pin)) {
    return NextResponse.json({ error: "Payment PIN must contain exactly 6 digits." }, { status: 400 });
  }

  return NextResponse.json({ paymentPinHash: hashPaymentPin(body.pin) });
}
