import { notFound, redirect } from "next/navigation";
import { getAlbumBySlug } from "@/lib/data";
import { galleryQuery } from "@/lib/gallery-links";

export const dynamic = "force-dynamic";

export default async function FriendlyEventPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ upload?: string; collection?: string }> }) {
  const { slug } = await params;
  const query = await searchParams;
  const album = await getAlbumBySlug(slug);
  if (!album) notFound();
  redirect(`/g/${encodeURIComponent(album.access_token)}${galleryQuery(query)}`);
}
