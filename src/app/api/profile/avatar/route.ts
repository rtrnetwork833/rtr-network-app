import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/auth/payment-pin";
import { getActiveSession, noStoreHeaders } from "@/lib/auth/active-session";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType !== "image/webp" && contentType !== "image/jpeg") {
    return NextResponse.json({ error: "Upload a WebP or JPEG profile image." }, { status: 415, headers: noStoreHeaders() });
  }

  const { user, status } = await getActiveSession(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status, headers: noStoreHeaders() });
  const serviceClient = createServiceRoleClient();
  if (!serviceClient) return NextResponse.json({ error: "Profile image upload is unavailable." }, { status: 503, headers: noStoreHeaders() });

  const file = await request.blob();
  if (!file.size || file.size > 2 * 1024 * 1024 || file.type !== contentType) {
    return NextResponse.json({ error: "Profile images must be WebP or JPEG and no larger than 2 MB." }, { status: 413, headers: noStoreHeaders() });
  }

  const extension = contentType === "image/webp" ? "webp" : "jpg";
  const path = `${user.id}/avatar.${extension}`;
  const { error: uploadError } = await serviceClient.storage.from("avatars").upload(path, file, {
    contentType,
    upsert: true,
  });
  if (uploadError) return NextResponse.json({ error: "Unable to save the profile picture." }, { status: 500, headers: noStoreHeaders() });

  const { data: publicUrl } = serviceClient.storage.from("avatars").getPublicUrl(path);
  const avatarUrl = `${publicUrl.publicUrl}?v=${Date.now()}`;
  const { error: profileError } = await serviceClient.from("profiles").update({ avatar_url: avatarUrl }).eq("id", user.id);
  if (profileError) return NextResponse.json({ error: "Avatar saved, but the profile could not be updated." }, { status: 500, headers: noStoreHeaders() });

  return NextResponse.json({ avatarUrl }, { headers: noStoreHeaders() });
}