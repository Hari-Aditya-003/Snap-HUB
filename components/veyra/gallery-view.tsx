"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft, ChevronRight, Download, Film, Heart, Image as ImageIcon,
  ImageUp, Maximize2, Play, Search, Sparkles, Star, Upload, X,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import Link from "next/link";
import { UploadSummary, type UploadFeedback } from "./upload-summary";
import {
  describeMediaBatch, describeNames, describeRejected, mediaBatchError, mediaBatchSize,
  prepareUploads, UPLOAD_TIMEOUT_MS, type UploadSelection,
} from "@/lib/uploads";

type GalleryMedia = {
  id: string; filename: string; contentType: string; caption: string; isFeatured: boolean;
  collectionId: string | null; collectionName?: string | null;
};
type GalleryViewProps = {
  album: {
    title: string; eventType: string; description: string; tagline: string;
    theme: string; coverPhotoId: string | null; allowGuestUploads: boolean;
    downloadsEnabled: boolean; moderationMode: string;
  };
  token: string;
  initialCollectionId?: string;
  media: GalleryMedia[];
  collections: Array<{ id: string; name: string }>;
};

type Filter = "all" | "photos" | "videos" | "highlights" | "favorites";

type UploadPhotoResult = { id: string; filename: string; size?: number; moderationStatus?: string; uploadKey?: string };
type UploadResult = {
  photos?: UploadPhotoResult[];
  rejected?: Array<{ filename: string; reason: string }>;
  moderationStatus?: string;
  error?: string;
};

function filenamesOf(photos: UploadPhotoResult[]) {
  return describeNames(photos.map((photo) => photo.filename));
}

export function GalleryView({ album, token, initialCollectionId, media: initialMedia, collections }: GalleryViewProps) {
  const [media, setMedia] = useState(initialMedia);
  const [filter, setFilter] = useState<Filter>("all");
  const [collectionId, setCollectionId] = useState(initialCollectionId ?? "all");
  const [query, setQuery] = useState("");
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const uploadSelection = useRef<UploadSelection | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<UploadFeedback | null>(null);
  const [batch, setBatch] = useState<{ count: number; bytes: number } | null>(null);
  const batchError = batch ? mediaBatchError(batch.count, batch.bytes) : null;

  useEffect(() => {
    const stored = window.localStorage.getItem(`snap-hub-favorites:${token}`);
    if (stored) {
      try { queueMicrotask(() => setFavorites(new Set(JSON.parse(stored) as string[]))); } catch { window.localStorage.removeItem(`snap-hub-favorites:${token}`); }
    }
    if (new URLSearchParams(window.location.search).get("upload") === "1") queueMicrotask(() => setUploadOpen(true));
  }, [token]);

  const filtered = useMemo(() => media.filter((item) => {
    const kindMatch = filter === "all" || (filter === "photos" && item.contentType.startsWith("image/")) ||
      (filter === "videos" && item.contentType.startsWith("video/")) ||
      (filter === "highlights" && item.isFeatured) || (filter === "favorites" && favorites.has(item.id));
    const collectionMatch = collectionId === "all" || item.collectionId === collectionId;
    const text = `${item.filename} ${item.caption} ${item.collectionName ?? ""}`.toLowerCase();
    return kindMatch && collectionMatch && text.includes(query.toLowerCase().trim());
  }), [collectionId, favorites, filter, media, query]);
  const filteredRef = useRef(filtered);
  const viewerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const viewerOpen = viewerIndex !== null && filtered[viewerIndex] !== undefined;

  useEffect(() => { filteredRef.current = filtered; }, [filtered]);

  useEffect(() => {
    if (!viewerOpen) return;
    const dialog = viewerRef.current;
    dialog?.querySelector<HTMLElement>(".close-show")?.focus({ preventScroll: true });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setViewerIndex(null);
        return;
      }
      if (event.key === "Tab") {
        const focusables = dialog ? Array.from(dialog.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], video[controls], [tabindex]:not([tabindex=\"-1\"])",
        )) : [];
        if (!focusables.length || !dialog) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (document.activeElement === dialog) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (!dialog.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest("video, input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        const direction = event.key === "ArrowLeft" ? -1 : 1;
        setViewerIndex((value) => value === null ? 0 : (value + direction + filteredRef.current.length) % filteredRef.current.length);
      }
      if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        setViewerIndex(event.key === "Home" ? 0 : filteredRef.current.length - 1);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (openerRef.current?.isConnected) openerRef.current.focus();
      else document.querySelector<HTMLElement>(".memory-open, .filter-tabs button")?.focus();
      openerRef.current = null;
    };
  }, [viewerOpen]);

  function move(direction: number) {
    setViewerIndex((value) => value === null ? 0 : (value + direction + filtered.length) % filtered.length);
  }
  function toggleFavorite(id: string) {
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      window.localStorage.setItem(`snap-hub-favorites:${token}`, JSON.stringify([...next]));
      return next;
    });
  }
  async function refreshMedia() {
    try {
      const response = await fetch(`/api/gallery/${token}/media`, { cache: "no-store" });
      if (!response.ok) return false;
      const data = await response.json() as { media: GalleryMedia[] };
      setMedia(data.media);
      return true;
    } catch {
      return false;
    }
  }
  function closeUploadPanel() {
    setUploadOpen(false);
    uploadSelection.current = null;
    setUploadFeedback(null);
    setBatch(null);
  }
  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    const picker = form.querySelector<HTMLInputElement>('input[name="photos"]');
    const selected = picker?.files ? [...picker.files] : [];
    const { selection, count, bytes, alreadySaved } = prepareUploads(body, selected, uploadSelection.current);
    uploadSelection.current = selection;
    const error = mediaBatchError(count, bytes);
    if (error) {
      setBatch({ count, bytes });
      return;
    }
    if (!count) {
      toast.info(alreadySaved
        ? "Those memories are already saved — choose different files or close this panel"
        : "Choose at least one photo or video");
      return;
    }
    if (alreadySaved) {
      toast.info(`${alreadySaved} already saved — sending only the remaining ${count}`);
    }

    setUploading(true);
    let response: Response | null = null;
    let data: UploadResult | null = null;
    try {
      response = await fetch(`/api/gallery/${token}/upload`, { method: "POST", body, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
      data = await response.json().catch(() => null) as UploadResult | null;
    } catch (error) {
      toast.error(error instanceof Error && error.name === "TimeoutError"
        ? "The upload took too long — check your connection and try again. Your selections are kept."
        : "The upload did not reach the server — check your connection and try again. Your selections are kept.");
    } finally {
      setUploading(false);
    }
    if (!response) return;

    const rejected = Array.isArray(data?.rejected) ? data.rejected : [];
    const savedPhotos = Array.isArray(data?.photos) ? data.photos : [];
    for (const photo of savedPhotos) if (photo.uploadKey) selection.saved.add(photo.uploadKey);
    setUploadFeedback({ saved: savedPhotos.map((photo) => photo.filename), rejected });

    if (!response.ok) {
      const detail = describeRejected(rejected);
      toast.error(`${data?.error ?? "Upload failed — please try again"}${detail ? ` — ${detail}` : ""}`);
      if (savedPhotos.length) {
        toast.info(`${filenamesOf(savedPhotos)} — saved before the error and will be skipped if you send again`);
        if (savedPhotos.some((photo) => photo.moderationStatus === "approved") && !(await refreshMedia())) {
          toast.info("The new memories are saved — reload the page to see them");
        }
      }
      return;
    }

    if (!data || !savedPhotos.length) {
      toast.error("The server sent an unexpected response — try again. Your selections are kept.");
      return;
    }

    let refreshFailed = false;
    if (data.moderationStatus === "approved") refreshFailed = !(await refreshMedia());

    if (rejected.length) {
      toast.warning(`${filenamesOf(savedPhotos)} saved — ${describeRejected(rejected)}. Fix those files and send again.`);
      if (refreshFailed) toast.info("Saved — but the gallery couldn't refresh. Reload the page to see your new memories.");
      return;
    }

    form.reset();
    setBatch(null);
    uploadSelection.current = null;
    setUploadFeedback(null);
    toast.success(data.moderationStatus === "approved" ? "Your memories are now in the gallery" : "Uploaded — the host will approve these memories");
    if (refreshFailed) toast.info("Saved — but the gallery couldn't refresh. Reload the page to see your new memories.");
    setUploadOpen(false);
  }

  const active = viewerIndex === null ? null : filtered[viewerIndex];
  const src = (item: GalleryMedia) => `/api/gallery/${token}/photos/${item.id}`;

  useEffect(() => {
    if (viewerIndex !== null && !active) queueMicrotask(() => setViewerIndex(null));
  }, [active, viewerIndex]);

  return (
    <main className={`memory-gallery theme-${album.theme}`}>
      <Toaster richColors position="top-center" />
      <div className="emoji-sky gallery-emojis" aria-hidden="true"><span>✨</span><span>🎉</span><span>🌸</span><span>📸</span><span>🪩</span><span>💛</span></div>
      <header className="memory-header">
        <Link href="/" aria-label="Snap HUB home"><img src="/snap-hub-logo.png" alt="Snap HUB" /></Link>
        <div><span>{media.length} memories</span>{album.allowGuestUploads && <button className="soft-action" onClick={() => setUploadOpen(true)}><Upload /> Add memories</button>}<a className="show-link" href={`/g/${token}/slideshow`}><Play /> Live slideshow</a></div>
      </header>

      <section className={`memory-intro${album.coverPhotoId ? " has-cover" : ""}`}>
        {album.coverPhotoId && <img className="event-cover" src={`/api/gallery/${token}/photos/${album.coverPhotoId}`} alt="" decoding="async" fetchPriority="high" />}
        <div className="memory-intro-copy">
          <p className="gallery-kicker">{album.eventType} · Private gallery</p>
          <h1>{album.title}</h1>
          {album.tagline && <strong className="event-tagline">{album.tagline}</strong>}
          {album.description && <p>{album.description}</p>}
        </div>
      </section>

      {uploadOpen && album.allowGuestUploads && <section className="guest-upload-panel">
        <div className="panel-heading"><div><span><ImageUp /></span><div><h2>Share your memories</h2><p>Photos and videos can be reviewed by the host before everyone sees them.</p></div></div><button onClick={closeUploadPanel} disabled={uploading} aria-label="Close upload"><X /></button></div>
        <form onSubmit={upload} aria-describedby="guest-upload-limits guest-upload-batch"
          onChange={(event) => {
            const input = event.target;
            if (!(input instanceof HTMLInputElement) || input.name !== "photos") return;
            const files = input.files;
            setBatch(files?.length ? { count: files.length, bytes: mediaBatchSize(files) } : null);
          }}>
          <label>Your name<input name="uploaderName" maxLength={80} placeholder="How should the host know you?" /></label>
          <label>Caption<input name="caption" maxLength={240} placeholder="A short memory or message" /></label>
          {collections.length > 0 && <label>Album<select name="collectionId" defaultValue={collectionId === "all" ? undefined : collectionId}>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select></label>}
          <label className="guest-file-picker"><ImageUp /><span><strong>Choose photos or videos</strong><small>Up to 75 MB each</small></span><input type="file" name="photos" accept="image/*,video/*" multiple required disabled={uploading} onChange={() => setUploadFeedback(null)} /></label>
          <button disabled={uploading || Boolean(batchError)}>{uploading ? "Uploading…" : album.moderationMode === "manual" ? "Send for approval" : "Add to gallery"}</button>
          <p id="guest-upload-limits" className="upload-batch-hint">Up to 20 files and 100 MB per batch.</p>
          <p id="guest-upload-batch" role="status" className={batchError ? "upload-batch-hint upload-batch-error" : "upload-batch-hint"}>
            {batch && describeMediaBatch(batch.count, batch.bytes)}
            {batchError && <strong>{batchError}</strong>}
          </p>
        </form>
        <UploadSummary feedback={uploadFeedback} />
      </section>}

      <section className="gallery-toolbar">
        <div className="magic-search"><Sparkles /><label><span>Magic Find <small>beta</small></span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search captions, filenames or albums…" /></label><Search /></div>
        {collections.length > 0 && <select className="collection-filter" aria-label="Filter by album" value={collectionId} onChange={(event) => setCollectionId(event.target.value)}><option value="all">All albums</option>{collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}
        <div className="filter-tabs">
          <button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>All</button>
          <button className={filter === "photos" ? "active" : ""} onClick={() => setFilter("photos")}><ImageIcon /> Photos</button>
          <button className={filter === "videos" ? "active" : ""} onClick={() => setFilter("videos")}><Film /> Videos</button>
          <button className={filter === "highlights" ? "active" : ""} onClick={() => setFilter("highlights")}><Star /> Highlights</button>
          <button className={filter === "favorites" ? "active" : ""} onClick={() => setFilter("favorites")}><Heart /> Saved</button>
        </div>
      </section>

      <section className="memory-grid">
        {filtered.map((item, index) => {
          const isVideo = item.contentType.startsWith("video/");
          return <article key={item.id} className="memory-card">
            <button className="memory-open" onClick={(event) => { openerRef.current = event.currentTarget; setViewerIndex(index); }} aria-label={`Open ${item.filename}`}>
              {isVideo ? <video src={src(item)} preload="metadata" muted playsInline /> : <img src={src(item)} alt={item.caption || item.filename} loading="lazy" decoding="async" />}
              <span className="expand-chip"><Maximize2 /> View</span>
              {isVideo && <span className="video-chip"><Play /> Video</span>}
              {item.isFeatured && <span className="highlight-chip"><Star /> Highlight</span>}
            </button>
            <div className="memory-caption"><span>{item.caption || item.filename}</span><div><button className={favorites.has(item.id) ? "favorite active" : "favorite"} onClick={() => toggleFavorite(item.id)} aria-label="Save favorite"><Heart /></button>{album.downloadsEnabled && <a href={`${src(item)}?download=1`} aria-label={`Download ${item.filename}`}><Download /></a>}</div></div>
          </article>;
        })}
        {!filtered.length && <div className="guest-empty"><div>{media.length ? "✨" : "📸"}</div><h2>{media.length ? "No matching memories" : "The memories are on their way"}</h2><p>{media.length ? "Try another search, album or filter." : "Your host has not added photos or videos yet. Come back soon."}</p></div>}
      </section>

      <footer className="memory-footer"><strong>Snap HUB</strong><span>One QR · Every memory · No app needed</span></footer>

      {active && <div className="slideshow" role="dialog" aria-modal="true" aria-label="Memory viewer" ref={viewerRef} tabIndex={-1}>
        <p className="sr-only" role="status">{`Memory ${(viewerIndex ?? 0) + 1} of ${filtered.length}: ${active.caption || active.filename}`}</p>
        <button className="close-show" onClick={() => setViewerIndex(null)} aria-label="Close viewer"><X /></button>
        <button className="slide-nav prev" disabled={filtered.length < 2} onClick={() => move(-1)} aria-label="Previous memory"><ChevronLeft /></button>
        <div className="slide-stage">
          {active.contentType.startsWith("video/") ? <video key={active.id} src={src(active)} controls autoPlay playsInline /> : <img key={active.id} src={src(active)} alt={active.caption || active.filename} decoding="async" />}
          <div className="slide-info"><div><strong>{active.caption || active.filename}</strong><span>{(viewerIndex ?? 0) + 1} of {filtered.length}</span></div><button onClick={() => toggleFavorite(active.id)}><Heart /> {favorites.has(active.id) ? "Saved" : "Save"}</button>{album.downloadsEnabled && <a href={`${src(active)}?download=1`}><Download /> Download</a>}</div>
        </div>
        <button className="slide-nav next" disabled={filtered.length < 2} onClick={() => move(1)} aria-label="Next memory"><ChevronRight /></button>
      </div>}
    </main>
  );
}
