"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { downloadQrSign } from "@/lib/qr-sign";
import { galleryQuery } from "@/lib/gallery-links";
import Link from "next/link";
import { UploadSummary, type UploadFeedback } from "./upload-summary";
import {
  BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, Copy, Download, ExternalLink, Eye, Film,
  FolderOpen, FolderPlus, HardDrive, ImagePlus, KeyRound, LogOut, Palette, Play, Plus, QrCode,
  Pause, Save, Settings2, Sparkles, Star, Trash2, TriangleAlert, Upload, Wallpaper, X,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  describeMediaBatch, describeNames, describeRejected, mediaBatchError, mediaBatchSize,
  prepareUploads, UPLOAD_TIMEOUT_MS, type UploadSelection,
} from "@/lib/uploads";

type Album = {
  id: string; title: string; event_type: string; event_date: string; description: string;
  tagline: string; location: string; theme: string; expected_guests: number;
  status: "draft" | "live" | "paused" | "completed"; access_mode: "password" | "link";
  allow_guest_uploads: number; moderation_mode: "manual" | "instant"; downloads_enabled: number;
  event_slug: string | null; cover_photo_id: string | null; access_token: string;
  slideshow_playing: number; slideshow_position: number; slideshow_updated_at: number;
  guest_username: string; guest_password?: string; created_at: number; media_count: number; storage_bytes: number;
  gallery_views: number; downloads: number; guest_uploads: number; last_view_at: number;
  drive_folder_id: string | null; drive_photos_folder_id: string | null;
  drive_videos_folder_id: string | null; drive_guest_uploads_folder_id: string | null;
};
type Media = {
  id: string; album_id: string; filename: string; content_type: string; caption: string;
  is_featured: number; collection_id: string | null; collection_name?: string | null;
  moderation_status: "pending" | "approved" | "rejected"; uploader_name: string; source: string;
  size: number; created_at: number;
};
type Collection = { id: string; album_id: string; name: string; description: string; created_at: number };
type QrMode = "gallery" | "upload" | "slideshow";
type DriveStatus = {
  configured: boolean; connected: boolean; email: string | null;
  rootFolderId: string | null; rootFolderUrl: string | null;
  // "expired": stored grant is revoked/expired/undecryptable and must be
  // reconnected. "misconfigured": Google rejected the Worker's OAuth client
  // credentials — the host must fix them, reconnecting alone will not help.
  // "unverified": the grant could not be checked right now.
  reason: "expired" | "unverified" | "misconfigured" | null;
};
type ApiResult<T> = T & { error?: string };
type AlbumsResponse = { albums: Album[]; photos: Media[]; collections: Collection[] };
type AlbumCreatedResponse = { album: Album; collection: Collection };
type CollectionCreatedResponse = { collection: Collection };
type MediaUpdateResponse = { caption: string; is_featured: number; moderation_status: Media["moderation_status"] };
type SlideshowResponse = { playing: boolean; position: number; updatedAt: number };
type GuestCredentialsResponse = { guestUsername: string; guestPassword: string };
type UploadResult = {
  photos?: Array<{ id: string; filename: string; size?: number; moderationStatus?: string; uploadKey?: string }>;
  rejected?: Array<{ filename: string; reason: string }>;
  error?: string;
};

const GOOGLE_DRIVE_SETUP_GUIDE = "https://github.com/Hari-Aditya-003/Snap-HUB/blob/main/docs/DEPLOYMENT.md#google-drive-setup";

const eventTypes = ["Wedding", "Engagement", "Haldi", "Mehendi", "Sangeet", "Reception", "Birthday", "Anniversary", "Festival", "Graduation", "College event", "Corporate", "Conference", "Concert", "Party", "Reunion", "Trip", "Family gathering", "Photography event", "Other"];
const themes = [
  { id: "rose", label: "Rose pop", color: "#ff4fa3" },
  { id: "sunset", label: "Sunset", color: "#ff7a45" },
  { id: "violet", label: "Violet", color: "#8b5cf6" },
  { id: "ocean", label: "Ocean", color: "#00a8cc" },
  { id: "marigold", label: "Marigold", color: "#f59e0b" },
];

function formatBytes(value: number) {
  if (value < 1024 * 1024) return `${Math.max(0, value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function AdminDashboard() {
  const [albums, setAlbums] = useState<Album[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [origin] = useState(() => typeof window === "undefined" ? "" : window.location.origin);
  const [qrImage, setQrImage] = useState<{ target: string; dataUrl: string }>();
  const [qrMode, setQrMode] = useState<QrMode>("gallery");
  const [qrAlbum, setQrAlbum] = useState<{ eventId: string; collectionId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const uploadSelection = useRef<UploadSelection | null>(null);
  const [uploadBatch, setUploadBatch] = useState<{ albumId: string; count: number; bytes: number } | null>(null);
  const [uploadFeedback, setUploadFeedback] = useState<(UploadFeedback & { albumId: string }) | null>(null);
  const [captionDrafts, setCaptionDrafts] = useState<Record<string, string>>({});
  const [driveStatus, setDriveStatus] = useState<DriveStatus>({ configured: false, connected: false, email: null, rootFolderId: null, rootFolderUrl: null, reason: null });
  const [driveProbe, setDriveProbe] = useState<"checking" | "failed" | "ready">("checking");
  const [driveAccountMismatch, setDriveAccountMismatch] = useState(false);
  const [copyFallback, setCopyFallback] = useState<{ label: string; value: string } | null>(null);

  const selected = albums.find((album) => album.id === selectedId) ?? albums[0];
  const batch = uploadBatch?.albumId === selected?.id ? uploadBatch : null;
  const batchError = batch ? mediaBatchError(batch.count, batch.bytes) : null;
  const selectedMedia = useMemo(() => media.filter((item) => item.album_id === selected?.id), [media, selected]);
  const selectedCollections = useMemo(() => collections.filter((item) => item.album_id === selected?.id), [collections, selected]);
  const pendingCount = selectedMedia.filter((item) => item.moderation_status === "pending").length;
  const driveNeedsReconnect = driveStatus.connected && driveStatus.reason === "expired";
  const driveMisconfigured = driveStatus.connected && driveStatus.reason === "misconfigured";
  // A blocked grant means Drive-backed actions (create event, upload) will
  // fail at the API anyway — keep them disabled until the problem is fixed.
  const driveBlocked = driveNeedsReconnect || driveMisconfigured;
  const driveUsable = driveProbe === "ready" && driveStatus.configured && driveStatus.connected && !driveBlocked;
  const driveActionHint = driveProbe === "checking" ? "Checking Google Drive…"
    : driveProbe === "failed" ? "Check Google Drive first"
    : driveNeedsReconnect ? "Reconnect Google Drive first"
    : driveMisconfigured ? "Fix the OAuth credentials first"
    : "Connect Google Drive first";
  const totals = useMemo(() => ({
    media: albums.reduce((sum, album) => sum + Number(album.media_count), 0),
    storage: albums.reduce((sum, album) => sum + Number(album.storage_bytes), 0),
    views: albums.reduce((sum, album) => sum + Number(album.gallery_views), 0),
  }), [albums]);

  const load = useCallback(async () => {
    const response = await fetch("/api/albums", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load events");
    const data = (await response.json()) as AlbumsResponse;
    setAlbums(data.albums); setMedia(data.photos); setCollections(data.collections);
    setCaptionDrafts(Object.fromEntries(data.photos.map((item: Media) => [item.id, item.caption ?? ""])));
    setSelectedId((current) => current ?? data.albums[0]?.id ?? null);
  }, []);
  const checkDrive = useCallback(async (signal?: AbortSignal) => {
    setDriveProbe("checking");
    try {
      const response = await fetch("/api/admin/google-drive/status", {
        cache: "no-store", signal,
      });
      if (!response.ok) throw new Error("Could not check Google Drive");
      setDriveStatus(await response.json() as DriveStatus);
      setDriveProbe("ready");
    } catch {
      if (!signal?.aborted) setDriveProbe("failed");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void checkDrive(controller.signal); });
    return () => controller.abort();
  }, [checkDrive]);

  useEffect(() => {
    void Promise.resolve().then(load).catch(() => toast.error("Could not load events. Reload to try again."));
  }, [load]);
  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("drive");
    if (!result) return;
    if (result === "connected") toast.success("Google Drive connected — event folders are ready");
    else if (result === "different-account") {
      queueMicrotask(() => setDriveAccountMismatch(true));
    }
    else if (result === "cancelled") toast.error("Google Drive connection was cancelled");
    else if (result === "not-configured") toast.error("Google OAuth credentials still need to be configured");
    else toast.error("Google Drive could not be connected. Please try again.");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);
  useEffect(() => {
    const context = document.modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = async () => {
      await context.registerTool({
        name: "list_snap_hub_events", title: "List Snap HUB events",
        description: "Read the host's Snap HUB events, publish status, and media counts.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, untrustedContentHint: false },
        async execute() {
          const response = await fetch("/api/albums", { cache: "no-store" });
          if (!response.ok) throw new Error("Could not load events");
          const data = (await response.json()) as AlbumsResponse;
          return { events: data.albums.map((album: Album) => ({ id: album.id, title: album.title, eventType: album.event_type, status: album.status, mediaCount: album.media_count })) };
        },
      }, { signal: lifecycle.signal });
      await context.registerTool({
        name: "create_snap_hub_event", title: "Create a Snap HUB event",
        description: "Create a draft event gallery with secure guest access and a share link.",
        inputSchema: {
          type: "object", properties: {
            title: { type: "string", minLength: 1 }, eventType: { type: "string" },
          }, required: ["title"], additionalProperties: false,
        }, annotations: { readOnlyHint: false, untrustedContentHint: false },
        async execute(input) {
          const value = input as { title?: string; eventType?: string };
          if (!value.title?.trim()) throw new Error("Event title is required");
          const response = await fetch("/api/albums", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
          const data = (await response.json()) as ApiResult<AlbumCreatedResponse>;
          if (!response.ok) throw new Error(data.error ?? "Could not create event");
          await load(); setSelectedId(data.album.id);
          return { id: data.album.id, title: data.album.title, status: data.album.status, guestId: data.album.guest_username, guestPassword: data.album.guest_password };
        },
      }, { signal: lifecycle.signal });
    };
    void register().catch(() => undefined);
    return () => lifecycle.abort();
  }, [load]);

  const shareUrl = selected && origin ? `${origin}${selected.event_slug ? `/e/${selected.event_slug}` : `/g/${selected.access_token}`}` : "";
  const uploadUrl = shareUrl ? shareUrl + galleryQuery({ upload: "1" }) : "";
  const slideshowUrl = selected && origin ? `${origin}/g/${selected.access_token}/slideshow` : "";
  const sharedCollection = qrMode === "gallery" && qrAlbum && qrAlbum.eventId === selected?.id
    ? selectedCollections.find(({ id }) => id === qrAlbum.collectionId)
    : undefined;
  const galleryUrl = shareUrl ? shareUrl + galleryQuery({ collection: sharedCollection?.id }) : "";
  const qrTarget = qrMode === "upload" ? uploadUrl : qrMode === "slideshow" ? slideshowUrl : galleryUrl;
  const qrTitle = sharedCollection ? `${sharedCollection.name} · ${selected?.title}` : selected?.title;
  const qrFilePrefix = sharedCollection
    ? `${selected?.event_slug ?? "snap-hub"}-${sharedCollection.id.slice(0, 8)}`
    : selected?.event_slug;
  const qrDataUrl = qrImage?.target === qrTarget ? qrImage.dataUrl : "";
  useEffect(() => {
    if (!qrTarget) return;
    let active = true;
    void QRCode.toDataURL(qrTarget, { width: 360, margin: 4, color: { dark: "#5a1749", light: "#fff8fc" } })
      .then((dataUrl) => { if (active) setQrImage({ target: qrTarget, dataUrl }); })
      .catch(() => { if (active) toast.error("Could not generate the QR code"); });
    return () => { active = false; };
  }, [qrTarget]);
  const copyVersionRef = useRef(0);
  useEffect(() => {
    copyVersionRef.current += 1;
    void Promise.resolve().then(() => setCopyFallback(null));
  }, [qrTarget, selected?.id, selected?.guest_username, selected?.guest_password]);

  async function createAlbum(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    try {
      const response = await fetch("/api/albums", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: fields.get("title"), eventType: fields.get("eventType"), tagline: fields.get("tagline") }),
      });
      const data = await response.json() as ApiResult<AlbumCreatedResponse>;
      if (!response.ok) {
        if (response.status >= 500) void checkDrive();
        toast.error(data.error ?? "Could not create the event");
        return;
      }
      setAlbums((current) => [data.album, ...current]);
      setCollections((current) => [...current, data.collection]);
      setSelectedId(data.album.id);
      form.reset();
      toast.success("Draft created. Save the guest password before publishing.");
    } catch {
      toast.error("Could not create the event. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function selectEvent(id: string) {
    if (id === selected?.id) return;
    setSelectedId(id);
    uploadSelection.current = null;
    setUploadBatch(null);
    setUploadFeedback(null);
  }

  async function upload(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return;
    const formElement = event.currentTarget;
    const body = new FormData(formElement);
    const picker = formElement.querySelector<HTMLInputElement>('input[name="photos"]');
    const chosen = picker?.files ? [...picker.files] : [];
    const { selection, count, bytes, alreadySaved } = prepareUploads(body, chosen, uploadSelection.current);
    uploadSelection.current = selection;
    if (mediaBatchError(count, bytes)) {
      setUploadBatch({ albumId: selected.id, count, bytes });
      return;
    }
    if (!count) {
      toast.info(alreadySaved ? "Those files are already uploaded — choose different files" : "Choose at least one photo or video");
      return;
    }

    if (alreadySaved) toast.info(`${alreadySaved} already uploaded. Sending the remaining ${count}.`);

    setBusy(true);
    let response: Response | null = null;
    let data: UploadResult | null = null;
    try {
      response = await fetch(`/api/albums/${selected.id}/photos`, { method: "POST", body, signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS) });
      data = await response.json().catch(() => null) as UploadResult | null;
    } catch (error) {
      toast.error(error instanceof Error && error.name === "TimeoutError"
        ? "The upload took too long — check your connection and try again. Your selections are kept."
        : "The upload did not reach the server — check your connection and try again. Your selections are kept.");
    } finally {
      setBusy(false);
    }
    if (!response) return;

    const rejected = Array.isArray(data?.rejected) ? data.rejected : [];
    const savedPhotos = Array.isArray(data?.photos) ? data.photos : [];
    for (const photo of savedPhotos) if (photo.uploadKey) selection.saved.add(photo.uploadKey);
    setUploadFeedback({ albumId: selected.id, saved: savedPhotos.map((photo) => photo.filename), rejected });

    if (!response.ok) {
      const detail = describeRejected(rejected);
      toast.error(`${data?.error ?? "Upload failed"}${detail ? ` — ${detail}` : ""}`);
      if (savedPhotos.length) {
        toast.info(`${describeNames(savedPhotos.map((photo) => photo.filename))} — saved before the error and will be skipped if you retry`);
        await load().catch(() => undefined);
      }
      return;
    }

    if (!data || !savedPhotos.length) {
      toast.error("The server sent an unexpected response — try again. Your selections are kept.");
      return;
    }

    const refreshed = await load().then(() => true).catch(() => false);
    if (rejected.length) {
      toast.warning(`${describeNames(savedPhotos.map((photo) => photo.filename))} added — ${describeRejected(rejected)}. Fix those files and upload again.`);
      if (!refreshed) toast.info("Uploaded — but the event library couldn't refresh. Reload the page to see the new items.");
      return;
    }

    formElement.reset();
    if (uploadSelection.current === selection) uploadSelection.current = null;
    setUploadBatch((current) => current?.albumId === selected.id ? null : current);
    setUploadFeedback((current) => current?.albumId === selected.id ? null : current);
    toast.success(`${savedPhotos.length} item${savedPhotos.length === 1 ? "" : "s"} added`);
    if (!refreshed) toast.info("Uploaded — but the event library couldn't refresh. Reload the page to see the new items.");
  }

  async function saveEvent(patch?: Partial<Album>) {
    if (!selected) return;
    const next = { ...selected, ...patch };
    const response = await fetch(`/api/albums/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      description: next.description, tagline: next.tagline, theme: next.theme,
      status: next.status, accessMode: next.access_mode,
      allowGuestUploads: Boolean(next.allow_guest_uploads), moderationMode: next.moderation_mode,
      downloadsEnabled: Boolean(next.downloads_enabled), coverPhotoId: next.cover_photo_id,
    }) });
    const data = (await response.json()) as ApiResult<Partial<Album>>;
    if (!response.ok) return toast.error(data.error ?? "Could not save event settings");
    updateSelected({ ...patch, ...data }); toast.success(next.status === "live" && selected.status !== "live" ? "Event published — the QR is live" : "Event settings saved");
  }

  async function createCollection(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selected) return; const form = event.currentTarget; const data = new FormData(form);
    const response = await fetch(`/api/albums/${selected.id}/collections`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: data.get("name") }) });
    const result = (await response.json()) as ApiResult<CollectionCreatedResponse>; if (!response.ok) return toast.error(result.error ?? "Could not create album");
    setCollections((current) => [...current, result.collection]); form.reset(); toast.success("Album added");
  }

  async function updateMedia(item: Media, patch: { caption?: string; isFeatured?: boolean; moderationStatus?: string }) {
    const response = await fetch(`/api/photos/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!response.ok) return toast.error("Could not update this memory");
    const data = (await response.json()) as MediaUpdateResponse;
    setMedia((current) => current.map((value) => value.id === item.id ? { ...value, caption: data.caption, is_featured: data.is_featured, moderation_status: data.moderation_status } : value));
    toast.success(patch.moderationStatus === "approved" ? "Memory approved" : patch.moderationStatus === "rejected" ? "Memory hidden" : patch.isFeatured !== undefined ? (patch.isFeatured ? "Added to highlights" : "Removed from highlights") : "Caption saved");
  }
  async function setCover(item: Media) { if (!selected) return; await saveEvent({ cover_photo_id: item.id }); }
  async function controlSlideshow(action: "play" | "pause" | "next" | "previous" | "restart") {
    if (!selected) return;
    const response = await fetch(`/api/albums/${selected.id}/slideshow`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
    });
    const data = (await response.json()) as ApiResult<SlideshowResponse>;
    if (!response.ok) return toast.error(data.error ?? "Could not update the live slideshow");
    updateSelected({
      slideshow_playing: Number(data.playing),
      slideshow_position: data.position,
      slideshow_updated_at: data.updatedAt,
    });
    toast.success(action === "pause" ? "Slideshow paused on every screen" : action === "play" ? "Slideshow resumed" : "Live screen updated");
  }
  async function rotateGuestCredentials() {
    if (!selected) return;
    setBusy(true);
    const response = await fetch(`/api/albums/${selected.id}/credentials`, { method: "POST" });
    const data = (await response.json()) as ApiResult<GuestCredentialsResponse>;
    setBusy(false);
    if (!response.ok) return toast.error(data.error ?? "Could not generate a new guest login");
    updateSelected({ guest_username: data.guestUsername, guest_password: data.guestPassword });
    toast.success("New guest ID and password generated — save them now");
  }
  async function removeMedia(id: string) {
    const response = await fetch(`/api/photos/${id}`, { method: "DELETE" });
    if (!response.ok) return toast.error("Could not delete this memory");
    setMedia((current) => current.filter((item) => item.id !== id)); toast.success("Memory deleted");
  }
  async function removeEvent() {
    if (!selected) return;
    setBusy(true);
    const response = await fetch(`/api/albums/${selected.id}`, { method: "DELETE" });
    const data = (await response.json()) as ApiResult<{ deletedMedia: number }>;
    setBusy(false);
    if (!response.ok) return toast.error(data.error ?? "Could not delete this event");
    setAlbums((current) => current.filter((album) => album.id !== selected.id));
    setMedia((current) => current.filter((item) => item.album_id !== selected.id));
    setCollections((current) => current.filter((item) => item.album_id !== selected.id));
    setSelectedId(null);
    toast.success(`Event deleted with ${data.deletedMedia} stored ${data.deletedMedia === 1 ? "memory" : "memories"}`);
  }
  function updateSelected(patch: Partial<Album>) {
    if (!selected) return;
    setAlbums((current) => current.map((album) => album.id === selected.id ? { ...album, ...patch } : album));
  }
  function saveQrSign() {
    if (!selected || !qrTarget) return;
    try {
      downloadQrSign({ title: qrTitle ?? selected.title, target: qrTarget, mode: qrMode, slug: qrFilePrefix ?? null });
    } catch {
      toast.error("Could not download the QR sign");
    }
  }
  const copyAttemptRef = useRef(0);
  async function copy(value: string, label: string) {
    const attempt = ++copyAttemptRef.current;
    const version = copyVersionRef.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(value);
      if (attempt !== copyAttemptRef.current || version !== copyVersionRef.current) return;
      setCopyFallback(null);
      toast.success(`${label} copied`);
    } catch {
      if (attempt !== copyAttemptRef.current || version !== copyVersionRef.current) return;
      setCopyFallback({ label, value });
      toast.error(`Couldn’t copy the ${label.toLowerCase()} — select and copy it manually below.`);
    }
  }

  return (
    <>
      <Toaster richColors position="top-right" />
      <main className="hub-shell">
      <aside className="hub-sidebar">
        <Link className="hub-logo" href="/" aria-label="Snap HUB home"><img src="/snap-hub-logo.png" alt="Snap HUB" /></Link>
        <div className="side-label">Your events <span>{albums.length}</span></div>
        <nav className="event-nav">{albums.map((album) => <button key={album.id} className={selected?.id === album.id ? "active" : ""} onClick={() => selectEvent(album.id)}><span className="event-emoji">{album.event_type === "Wedding" ? "💍" : album.event_type === "Birthday" ? "🎂" : album.event_type === "Corporate" ? "🏢" : "🎉"}</span><span><strong>{album.title}</strong><small>{album.status} · {album.media_count} memories</small></span></button>)}{!albums.length && <p className="side-empty">Your first event will appear here.</p>}</nav>
        <form action="/api/admin/logout" method="post"><button className="hub-logout"><LogOut size={17} /> Sign out</button></form>
      </aside>

      <section className="hub-main">
        <header className="hub-topbar"><div><p className="pink-eyebrow">Host control centre</p><h1>{selected?.title ?? "Let’s make an event hub"}</h1></div><div className="topbar-status"><span className={`status-pill ${selected?.status ?? "draft"}`}>{selected?.status ?? "Testing"}</span><span className="beta-pill"><Sparkles size={14} /> Testing stage</span></div></header>

        <section className="hub-stats" aria-label="Snap HUB summary">
          <div><span className="stat-icon pink"><CalendarDays /></span><p>Events</p><strong>{albums.length}</strong></div>
          <div><span className="stat-icon violet"><ImagePlus /></span><p>Memories</p><strong>{totals.media}</strong></div>
          <div><span className="stat-icon blue"><Eye /></span><p>Gallery views</p><strong>{totals.views.toLocaleString()}</strong></div>
          <div><span className="stat-icon orange"><HardDrive /></span><p>Google Drive media</p><strong>{formatBytes(totals.storage)}</strong></div>
        </section>

        <div className="hub-content-grid">
          <section className={`hub-card drive-connection-card ${driveBlocked ? "attention" : driveStatus.connected && driveStatus.configured ? "connected" : "needs-connection"}`}>
            <div className="hub-card-title"><span><HardDrive /></span><div><h2>Google Drive</h2><p>All original photos and videos are stored only in your Drive.</p></div></div>
            {driveAccountMismatch && <div className="draft-warning"><TriangleAlert /> Reconnect with the original Google account{driveStatus.email ? ` (${driveStatus.email})` : ""} to keep existing event media accessible.</div>}
            {driveProbe === "checking" ? <p className="drive-connection-copy" role="status">Checking Google Drive…</p>
            : driveProbe === "failed" ? <>
              <p className="drive-connection-copy" role="status">Could not check Google Drive. You can still manage your events.</p>
              <div className="card-actions"><button type="button" onClick={() => void checkDrive()}><HardDrive /> Check connection</button></div>
            </> : !driveStatus.configured ? <>
              <p className="drive-connection-copy">Snap HUB stores every original photo and video in the host&apos;s Google Drive, so the Google OAuth client must be configured on the Worker before anything can connect.</p>
              <div className="draft-warning"><Clock3 /> Google OAuth setup is required before Drive can be connected — add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the Worker, then return here.{driveStatus.connected ? " The saved connection works again once setup is done." : ""}</div>
              <div className="card-actions"><a href={GOOGLE_DRIVE_SETUP_GUIDE} target="_blank" rel="noreferrer"><ExternalLink /> Google OAuth setup guide</a></div>
            </> : driveNeedsReconnect ? <>
              <div className="drive-connection-state expired"><span><TriangleAlert /> Reconnect needed</span><strong>{driveStatus.email}</strong></div>
              <p className="drive-connection-copy">Google Drive access for this account has expired or been revoked. Uploads, media playback, and new event folders will fail until Drive is connected again — reconnecting keeps every event, memory, and Drive folder exactly as it is.</p>
              <div className="card-actions"><a className="drive-connect-button" href="/api/admin/google-drive/connect"><HardDrive /> Reconnect Drive</a>{driveStatus.rootFolderUrl && <a href={driveStatus.rootFolderUrl} target="_blank" rel="noreferrer"><FolderOpen /> Open Snap HUB folder</a>}<a href={GOOGLE_DRIVE_SETUP_GUIDE} target="_blank" rel="noreferrer"><ExternalLink /> Setup guide</a></div>
            </> : driveMisconfigured ? <>
              <div className="drive-connection-state expired"><span><TriangleAlert /> OAuth credentials problem</span><strong>{driveStatus.email}</strong></div>
              <p className="drive-connection-copy">Google rejects the Worker&apos;s OAuth client settings, so Drive requests keep failing. Correct GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the Worker configuration — reconnecting only helps after the credentials are fixed.</p>
              <div className="card-actions"><a className="drive-connect-button" href={GOOGLE_DRIVE_SETUP_GUIDE} target="_blank" rel="noreferrer"><ExternalLink /> OAuth setup guide</a><a href="/api/admin/google-drive/connect"><HardDrive /> Reconnect Drive</a></div>
            </> : driveStatus.connected ? <>
              <div className="drive-connection-state"><span><Check /> Connected</span><strong>{driveStatus.email}</strong></div>
              <div className="drive-folder-map"><span>Snap HUB</span><i>›</i><span>Event name</span><i>›</i><span>Photos · Videos · Guest Uploads · Highlights</span></div>
              {driveStatus.reason === "unverified" && <p className="drive-connection-note">Snap HUB could not confirm the connection just now — reconnect only if uploads start failing.</p>}
              <div className="card-actions">{driveStatus.rootFolderUrl && <a href={driveStatus.rootFolderUrl} target="_blank" rel="noreferrer"><FolderOpen /> Open Snap HUB folder</a>}<a href="/api/admin/google-drive/connect"><HardDrive /> Reconnect Drive</a></div>
            </> : <>
              <p className="drive-connection-copy">Connect the host Google account before creating an event. Connecting opens Google&apos;s consent screen for the host account — Snap HUB then creates one folder per event and sorts every upload automatically.</p>
              <div className="card-actions"><a className="drive-connect-button" href="/api/admin/google-drive/connect"><HardDrive /> Connect Google Drive</a><a href={GOOGLE_DRIVE_SETUP_GUIDE} target="_blank" rel="noreferrer"><ExternalLink /> Setup guide</a></div>
            </>}
          </section>

          <section className="hub-card new-event-card" id="events">
            <div className="hub-card-title"><span><Plus /></span><div><h2>Create an event</h2><p>Creates the event and its classified Google Drive folders together.</p></div></div>
            <form className="event-create-form" onSubmit={createAlbum}>
              <label>Event name<input name="title" required placeholder="e.g. Aditya’s 30th Birthday" /></label>
              <label>Type<select name="eventType">{eventTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label>Short tagline<input name="tagline" placeholder="The beginning of forever" /></label>
              <button disabled={busy || !driveUsable}>{driveUsable ? "Create draft event" : driveActionHint}</button>
            </form>
          </section>

          {selected && <section className="hub-card qr-card">
            <div className="hub-card-title"><span><QrCode /></span><div><h2>Share &amp; QR centre</h2><p>Make a QR for the gallery, guest uploads, or the live screen.</p></div></div>
            <div className="qr-tabs"><button className={qrMode === "gallery" ? "active" : ""} onClick={() => setQrMode("gallery")}>Gallery</button><button className={qrMode === "upload" ? "active" : ""} onClick={() => setQrMode("upload")}>Upload</button><button className={qrMode === "slideshow" ? "active" : ""} onClick={() => setQrMode("slideshow")}>Slideshow</button></div>
            {qrMode === "gallery" && selectedCollections.length > 0 &&
              <label className="wide-label">Gallery album
                <select value={sharedCollection?.id ?? ""} onChange={(event) => setQrAlbum({
                  eventId: selected.id, collectionId: event.target.value,
                })}>
                  <option value="">All albums</option>
                  {selectedCollections.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>}
            <div className="qr-share-layout">{qrDataUrl && <div className="qr-box"><img src={qrDataUrl} alt={`QR code for ${qrTitle ?? selected.title}`} /></div>}<div className="share-details"><button onClick={() => void copy(qrTarget, "Share link")}><small>{qrMode} link</small><strong>{qrTarget}</strong><Copy /></button>{selected.access_mode === "password" && <button onClick={() => void copy(selected.guest_username, "Guest ID")}><small>Guest ID</small><strong>{selected.guest_username}</strong><Copy /></button>}{selected.guest_password && <button className="password-row" onClick={() => void copy(selected.guest_password!, "Password")}><small>New password · save now</small><strong>{selected.guest_password}</strong><Copy /></button>}</div></div>
            {copyFallback && <div className="copy-fallback"><small>Clipboard blocked — select and copy the {copyFallback.label.toLowerCase()} manually</small><input readOnly value={copyFallback.value} onFocus={(event) => event.currentTarget.select()} onClick={(event) => event.currentTarget.select()} aria-label={`${copyFallback.label} — select and copy manually`} /></div>}
            <div className="card-actions"><a href={qrTarget} target="_blank" rel="noreferrer"><ExternalLink /> Open {qrMode}</a>{qrDataUrl && <a href={qrDataUrl} download={`${qrFilePrefix ?? "snap-hub"}-${qrMode}-qr.png`}><Download /> Download QR</a>}{qrTarget && <button type="button" onClick={saveQrSign}><Download /> Download print sign</button>}{selected.access_mode === "password" && <button onClick={() => void rotateGuestCredentials()} disabled={busy}><KeyRound /> New guest login</button>}</div>
            {selected.status !== "live" && <div className="draft-warning"><Clock3 /> Guests see a waiting screen until this event is published.</div>}
          </section>}

          {selected && <section className="hub-card customize-card">
            <div className="hub-card-title"><span><Palette /></span><div><h2>Event look &amp; story</h2><p>Personalize the page guests see after scanning.</p></div></div>
            <label className="wide-label">Tagline<input value={selected.tagline} onChange={(event) => updateSelected({ tagline: event.target.value })} placeholder="A short event line" /></label>
            <label className="wide-label">Welcome caption<textarea value={selected.description} onChange={(event) => updateSelected({ description: event.target.value })} placeholder="Write a warm note for everyone opening this gallery…" rows={3} /></label>
            <div className="theme-row">{themes.map((theme) => <button key={theme.id} className={selected.theme === theme.id ? "selected" : ""} onClick={() => updateSelected({ theme: theme.id })}><i style={{ background: theme.color }} />{theme.label}</button>)}</div>
            <button className="save-button" onClick={() => void saveEvent()}><Save /> Save design</button>
          </section>}

          {selected && <section className="hub-card live-control-card" id="live-controls">
            <div className="hub-card-title"><span><Play /></span><div><h2>Live slideshow control</h2><p>Control every open event screen from the web dashboard or iOS app.</p></div></div>
            <div className={`live-control-state ${selected.slideshow_playing ? "playing" : "paused"}`}>
              <span>{selected.slideshow_playing ? <Play /> : <Pause />}</span>
              <div><strong>{selected.slideshow_playing ? "Playing live" : "Paused"}</strong><small>Slide {selected.slideshow_position + 1} · updates in seconds</small></div>
            </div>
            <div className="live-control-actions">
              <button onClick={() => void controlSlideshow("previous")} aria-label="Previous slide"><ChevronLeft /> Previous</button>
              <button className="primary-live-control" onClick={() => void controlSlideshow(selected.slideshow_playing ? "pause" : "play")}>{selected.slideshow_playing ? <><Pause /> Pause</> : <><Play /> Resume</>}</button>
              <button onClick={() => void controlSlideshow("next")} aria-label="Next slide">Next <ChevronRight /></button>
            </div>
            <div className="card-actions"><a href={slideshowUrl} target="_blank" rel="noreferrer"><ExternalLink /> Open live screen</a><button onClick={() => void controlSlideshow("restart")}><Play /> Restart show</button></div>
          </section>}

          {selected && <section className="hub-card settings-card" id="settings">
            <div className="hub-card-title"><span><Settings2 /></span><div><h2>Access &amp; permissions</h2><p>Control when guests enter and what they can do.</p></div></div>
            <div className="settings-grid">
              <label>Event status<select value={selected.status} onChange={(event) => updateSelected({ status: event.target.value as Album["status"] })}><option value="draft">Draft</option><option value="live">Live</option><option value="paused">Paused</option><option value="completed">Completed</option></select></label>
              <label>Guest access<select value={selected.access_mode} onChange={(event) => updateSelected({ access_mode: event.target.value as Album["access_mode"] })}><option value="password">QR + password</option><option value="link">QR or private link</option></select></label>
              <label>Guest moderation<select value={selected.moderation_mode} onChange={(event) => updateSelected({ moderation_mode: event.target.value as Album["moderation_mode"] })}><option value="manual">Host approves first</option><option value="instant">Publish instantly</option></select></label>
            </div>
            <div className="permission-list"><label><input type="checkbox" checked={Boolean(selected.allow_guest_uploads)} onChange={(event) => updateSelected({ allow_guest_uploads: Number(event.target.checked) })} /><span><strong>Allow guest uploads</strong><small>Guests can add photos and videos from their browser.</small></span></label><label><input type="checkbox" checked={Boolean(selected.downloads_enabled)} onChange={(event) => updateSelected({ downloads_enabled: Number(event.target.checked) })} /><span><strong>Allow downloads</strong><small>Guests can save original event media.</small></span></label></div>
            <button className="save-button publish-button" onClick={() => void saveEvent()}>{selected.status === "live" ? <><CircleCheck /> Save live event</> : <><Save /> Save permissions</>}</button>
            <div className="event-danger-zone"><div><strong>Delete event</strong><small>Remove this event, its guest links, and its complete Google Drive folder.</small></div><AlertDialog><AlertDialogTrigger asChild><button disabled={busy}><Trash2 /> Delete event</button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {selected.title}?</AlertDialogTitle><AlertDialogDescription>This permanently removes the event folder, photos, and videos from Google Drive. Shared QR codes and guest links will stop working.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep event</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => void removeEvent()}>Delete event permanently</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
          </section>}

          {selected && <section className="hub-card upload-card-new" id="uploads">
            <div className="hub-card-title"><span><Upload /></span><div><h2>Add memories</h2><p>Upload photos and videos into a named album.</p></div></div>
            <form key={selected.id} onSubmit={upload} className="media-upload-form expanded-upload">
              <div className="upload-meta"><select name="collectionId">{selectedCollections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select><input name="caption" placeholder="Optional caption for this upload" /></div>
              <label>
                <ImagePlus />
                <span><strong>Choose photos &amp; videos</strong><small>75 MB per file</small></span>
                <input type="file" name="photos" accept="image/*,video/*" multiple required disabled={busy}
                  aria-describedby="host-upload-limits host-upload-batch" aria-invalid={Boolean(batchError)}
                  onChange={(event) => {
                    const files = event.currentTarget.files;
                    setUploadBatch(files?.length ? { albumId: selected.id, count: files.length, bytes: mediaBatchSize(files) } : null);
                    setUploadFeedback(null);
                  }} />
              </label>
              <p id="host-upload-limits" className="upload-batch-hint">Up to 20 files and 100 MB per batch.</p>
              <p id="host-upload-batch" role="status" className={batchError ? "upload-batch-hint upload-batch-error" : "upload-batch-hint"}>
                {batch && describeMediaBatch(batch.count, batch.bytes)}
                {batchError && <strong>{batchError}</strong>}
              </p>
              <button disabled={busy || !driveUsable || Boolean(batchError)}>{busy ? "Uploading…" : driveUsable ? "Upload to Google Drive" : driveActionHint}</button>
            </form>
            <UploadSummary key={selected.id} feedback={uploadFeedback?.albumId === selected.id ? uploadFeedback : null} />
            <form className="collection-form" onSubmit={createCollection}><input name="name" placeholder="New album name — e.g. Reception" required /><button><FolderPlus /> Add album</button></form>
            <div className="collection-chips">{selectedCollections.map((collection) => <span key={collection.id}>{collection.name}</span>)}</div>
          </section>}

          {selected && <section className="hub-card storage-card"><div className="hub-card-title"><span><HardDrive /></span><div><h2>Event folder in Google Drive</h2><p>No photo or video bytes are stored by Snap HUB.</p></div></div><div className="storage-health"><span><Check /> Drive only</span><strong>{formatBytes(selected.storage_bytes)} · {selected.media_count} files</strong></div>{selected.drive_folder_id && <div className="card-actions"><a href={`https://drive.google.com/drive/folders/${encodeURIComponent(selected.drive_folder_id)}`} target="_blank" rel="noreferrer"><FolderOpen /> Open {selected.title}</a></div>}</section>}

          {selected && <section className="hub-card activity-card">
            <div className="hub-card-title"><span><BarChart3 /></span><div><h2>Event activity</h2><p>Lifetime guest activity for this event.</p></div></div>
            <div className="activity-grid">
              <div><Eye /><span><strong>{Number(selected.gallery_views).toLocaleString()}</strong><small>Gallery views</small></span></div>
              <div><Download /><span><strong>{Number(selected.downloads).toLocaleString()}</strong><small>Download requests</small></span></div>
              <div><Upload /><span><strong>{Number(selected.guest_uploads).toLocaleString()}</strong><small>Guest uploads</small></span></div>
            </div>
            <small className="activity-note">{Number(selected.last_view_at) > 0 ? `Last guest view ${new Date(Number(selected.last_view_at)).toLocaleString()}` : "Share the gallery QR to begin tracking guest activity."}</small>
            <div className="card-actions"><a href="/api/admin/activity/export" download><Download /> Download all event activity (CSV)</a></div>
          </section>}
        </div>

        {selected && <section className="memories-section">
          <div className="memories-heading"><div><p className="pink-eyebrow">Event library</p><h2>{selectedMedia.length} memories</h2></div><div className="moderation-summary">{pendingCount > 0 ? <span><Clock3 /> {pendingCount} awaiting approval</span> : <span className="all-approved"><Check /> Moderation clear</span>}</div></div>
          <div className="host-media-grid">
            {selectedMedia.map((item) => { const isVideo = item.content_type.startsWith("video/"); return <article key={item.id} className={`host-media-card status-${item.moderation_status}`}>
              <div className="media-preview">{isVideo ? <video src={`/api/photos/${item.id}`} controls preload="metadata" /> : <img src={`/api/photos/${item.id}`} alt={item.caption || item.filename} loading="lazy" decoding="async" />}<span className="media-kind">{isVideo ? <><Film /> Video</> : <><ImagePlus /> Photo</>} · {item.collection_name ?? "Main gallery"}</span><span className={`moderation-badge ${item.moderation_status}`}>{item.moderation_status}</span><button className={item.is_featured ? "feature-button active" : "feature-button"} onClick={() => updateMedia(item, { isFeatured: !item.is_featured })} aria-label="Toggle highlight"><Star /></button></div>
              <div className="uploader-line">{item.source === "guest" ? `From ${item.uploader_name}` : "Host upload"}{selected.cover_photo_id === item.id && <span><Wallpaper /> Event cover</span>}</div>
              {item.moderation_status === "pending" && <div className="moderation-actions"><button onClick={() => updateMedia(item, { moderationStatus: "approved" })}><Check /> Approve</button><button onClick={() => updateMedia(item, { moderationStatus: "rejected" })}><X /> Hide</button></div>}
              <div className="media-editor"><input value={captionDrafts[item.id] ?? ""} onChange={(event) => setCaptionDrafts((current) => ({ ...current, [item.id]: event.target.value }))} placeholder="Add a caption…" /><button onClick={() => updateMedia(item, { caption: captionDrafts[item.id] ?? "" })} aria-label="Save caption"><Save /></button>{!isVideo && <button onClick={() => void setCover(item)} aria-label="Use as event cover"><Wallpaper /></button>}<AlertDialog><AlertDialogTrigger asChild><button className="delete-media" aria-label={`Delete ${item.filename}`}><Trash2 /></button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this memory?</AlertDialogTitle><AlertDialogDescription>This permanently removes {item.filename} from the event gallery.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep it</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={() => removeMedia(item.id)}>Delete memory</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog></div>
            </article>; })}
            {!selectedMedia.length && <div className="library-empty"><div>📸</div><h3>Fill this event with memories</h3><p>Upload the first photos or videos using the card above.</p></div>}
          </div>
        </section>}
      </section>
      </main>
    </>
  );
}
