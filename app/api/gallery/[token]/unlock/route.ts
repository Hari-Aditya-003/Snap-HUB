import { NextResponse } from "next/server";
import { createGallerySession, hashGuestPassword, secureEqual } from "@/lib/security";
import { getAlbumByToken } from "@/lib/data";
import { isRateLimited } from "@/lib/rate-limit";
import { galleryQuery } from "@/lib/gallery-links";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const { searchParams } = new URL(request.url);
  const destination = new URL(`/g/${encodeURIComponent(token)}${galleryQuery({
    upload: searchParams.get("upload"), collection: searchParams.get("collection"),
  })}`, request.url);
  function retry(error: string) {
    destination.searchParams.set("error", error);
    return NextResponse.redirect(destination, 303);
  }
  if (await isRateLimited(request, `gallery-unlock:${token}`, 15, 10 * 60 * 1000)) {
    return retry("rate-limited");
  }
  const album = await getAlbumByToken(token);
  if (!album) return NextResponse.redirect(new URL("/", request.url), 303);
  const form = await request.formData();
  const username = String(form.get("username") ?? "");
  const password = String(form.get("password") ?? "");
  const [validUsername, validPassword] = await Promise.all([
    secureEqual(username, album.guest_username),
    hashGuestPassword(album.id, password).then((hash) => secureEqual(hash, album.guest_password_hash)),
  ]);
  const valid = validUsername && validPassword;
  if (!valid) return retry("invalid");

  const response = NextResponse.redirect(destination, 303);
  response.cookies.set(`veyra_gallery_${album.id}`, await createGallerySession(album.id), {
    httpOnly: true, secure: new URL(request.url).protocol === "https:", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}
