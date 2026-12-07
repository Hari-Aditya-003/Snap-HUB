type GalleryQuery = { collection?: unknown; upload?: unknown };

export function galleryQuery({ collection, upload }: GalleryQuery) {
  const query = new URLSearchParams();
  if (typeof collection === "string" && collection.length > 0 && collection.length <= 128) {
    query.set("collection", collection);
  }
  if (upload === "1") query.set("upload", "1");
  const search = query.toString();
  return search ? `?${search}` : "";
}
