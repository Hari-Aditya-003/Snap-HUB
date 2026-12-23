# Snap HUB Activity Metrics Data Dictionary

This document defines the event activity counters and timestamps stored in D1 (`event_metrics` in `db/schema.ts`), where they are written, and how to interpret them.

## Schema & Storage (`db/schema.ts`, `lib/analytics.ts`)

All activity metrics live in the `event_metrics` table, keyed by `event_id` (referencing `albums.id` with `ON DELETE CASCADE`):

| Column | Type | Default | Unit | Writer |
| :--- | :--- | :--- | :--- | :--- |
| `event_id` | `text` (PK) | — | Event UUID | `POST /api/albums`, `recordEventMetric` |
| `gallery_views` | `integer` | `0` | Unlocked gallery page renders | `recordEventMetric(album.id, "gallery_views")` |
| `downloads` | `integer` | `0` | Authorized `?download=1` requests | `recordEventMetric(album.id, "downloads")` |
| `guest_uploads` | `integer` | `0` | Newly inserted guest photo/video rows | `recordEventMetric(album.id, "guest_uploads", outcome.inserted)` |
| `last_view_at` | `integer` | `0` | Unix epoch milliseconds (`Date.now()`) | Updated on `gallery_views` write |
| `last_download_at` | `integer` | `0` | Unix epoch milliseconds (`Date.now()`) | Updated on `downloads` write |
| `last_guest_upload_at` | `integer` | `0` | Unix epoch milliseconds (`Date.now()`) | Updated on `guest_uploads` write |

### How `recordEventMetric` Works (`lib/analytics.ts`)

- Clamps `amount` with `Math.max(1, Math.min(100, Math.floor(amount)))`.
- Executes an `INSERT INTO event_metrics ... ON CONFLICT(event_id) DO UPDATE SET <metric> = <metric> + excluded.<metric>, <timestamp> = excluded.<timestamp>`.
- Runs inside a `try/catch`; failures log `event_metric_write_failed` via `console.warn` without failing the user request. Because write errors are swallowed, a counter or timestamp can remain unchanged (including staying at `0`) even when the underlying activity succeeded.

---

## Metric Definitions & Triggers

### 1. `gallery_views` & `last_view_at`
- **Write call:** `app/g/[token]/page.tsx` (`if (!adminPreview) await recordEventMetric(album.id, "gallery_views");`).
- **Trigger:** Server render of `/g/[token]` after `canViewGallery(album)` succeeds and `adminPreview` (`await isAdmin()`) is false.
- **Unit:** 1 per authorized non-admin gallery-render attempt (recorded before fetching photos and collections).
- **Known gaps:**
  - **Not deduplicated:** Every page refresh or repeat visit by the same guest increments `gallery_views` and overwrites `last_view_at`.
  - **Gate views excluded:** Visitors who hit the password/access gate before unlocking do not trigger a write.
  - **Authenticated admins excluded:** `adminPreview` is set from `await isAdmin()` regardless of any query parameter, so requests from authenticated admins are skipped; `?preview=admin` alone does not exclude non-admins.
  - **Recorded before gallery queries complete:** `recordEventMetric` runs before the `photos` and `event_collections` queries in `app/g/[token]/page.tsx`, so a subsequent query or rendering failure still increments `gallery_views`.

### 2. `downloads` & `last_download_at`
- **Write call:** `app/api/gallery/[token]/photos/[photoId]/route.ts` (`if (download) await recordEventMetric(album.id, "downloads");`).
- **Trigger:** `GET /api/gallery/[token]/photos/[photoId]?download=1` after `canViewGallery(album)` passes, the photo is `approved` in that album, and `album.downloads_enabled` is true.
- **Unit:** 1 per authorized download request.
- **Known gaps:**
  - **Recorded before Drive serves the response:** `recordEventMetric` is awaited *before* `driveMediaResponse(...)` fetches and streams the file from Google Drive. If Drive fails (`502` / `GoogleDriveError`) or the client cancels the transfer mid-stream, `downloads` and `last_download_at` are still incremented.
  - **Inline views excluded:** Requests without `?download=1` (e.g. gallery thumbnails/lightbox) do not increment `downloads`.

### 3. `guest_uploads` & `last_guest_upload_at`
- **Write call:** `app/api/gallery/[token]/upload/route.ts` (`if (outcome.inserted) await recordEventMetric(album.id, "guest_uploads", outcome.inserted);` on both partial-failure `catch` and success paths).
- **Trigger:** `POST /api/gallery/[token]/upload` when `outcome.inserted > 0` new rows are committed to `photos` with `source = 'guest'`.
- **Unit:** Count of newly inserted guest media items (regardless of `moderation_status`: `"approved"` or `"pending"`).
- **Known gaps:**
  - **Retry deduplication (does not repair missed writes):** `saveMediaFiles` (`lib/uploads.ts`) derives a deterministic photo ID from `(albumId, source, uploadKey)` when `uploadKeys` are provided. Retrying an already-saved item returns the existing photo without incrementing `outcome.inserted`, so retries do not double-count `guest_uploads`. However, if `recordEventMetric` fails after photo rows have already committed, a retry sees `outcome.inserted = 0` for those items and will **not** repair the missed `guest_uploads` increment.
  - **Host uploads excluded:** Admin/host uploads do not increment `guest_uploads`.
  - **Deletions do not decrement:** Deleting a guest photo later removes the `photos` row, but `guest_uploads` remains a cumulative historical counter.
  - **Per-call cap:** `recordEventMetric` clamps `amount` to `100` (the upload route currently caps requests at 20 files).

---

## Reading Metrics (`app/api/albums/route.ts`)

`GET /api/albums` joins `albums` with `event_metrics` using `LEFT JOIN event_metrics m ON m.event_id = a.id` and returns:
- `COALESCE(MAX(m.gallery_views), 0) AS gallery_views`
- `COALESCE(MAX(m.downloads), 0) AS downloads`
- `COALESCE(MAX(m.guest_uploads), 0) AS guest_uploads`
- `COALESCE(MAX(m.last_view_at), 0) AS last_view_at`

Note: `last_download_at` and `last_guest_upload_at` are persisted in `event_metrics`, but `GET /api/albums` currently selects only `last_view_at`.

---

## Synthetic Example: Interpreting Edge Cases

Suppose an event `evt-1` is created via `POST /api/albums` (which initializes an `event_metrics` row with all zeros), and `evt-2` is a seeded/migrated event with **no** `event_metrics` row yet:

1. **Zero counters & missing metric rows:**
   - Before any activity, both `evt-1` (row exists with `0`s) and `evt-2` (missing row, `LEFT JOIN` + `COALESCE(..., 0)`) report `gallery_views = 0`, `downloads = 0`, `guest_uploads = 0`, `last_view_at = 0`. A `0` counter or timestamp means no **successful metric write** has been recorded yet (not Unix epoch 1970); because `recordEventMetric` swallows DB write errors, activity may still have occurred.
   - Once any metric is recorded for `evt-2`, `recordEventMetric`'s `ON CONFLICT` upsert creates the `event_metrics` row with `0` defaults for the other columns.
2. **Repeat gallery loads:**
   - One guest unlocks `/g/<token>` and refreshes the page twice: `gallery_views` becomes `3` (3 server renders, not 1 unique visitor), and `last_view_at` reflects the third render.
3. **Retried uploads & failed metric writes:**
   - A guest uploads 3 photos with `uploadKeys` `[k1, k2, k3]`. Photos `k1` and `k2` commit (`outcome.inserted = 2`), then `k3` fails on Google Drive. The `catch` block records `guest_uploads += 2`.
   - The client retries all 3 keys; `saveMediaFiles` skips `k1` and `k2` as already saved and inserts only `k3` (`outcome.inserted = 1`). `guest_uploads` becomes `2 + 1 = 3` (no double-counting).
   - If the `recordEventMetric` call after `k1` and `k2` committed had failed silently, retrying all 3 keys still produces `outcome.inserted = 1` (only `k3` is newly inserted), so `guest_uploads` ends at `1` instead of `3`.
4. **Download attempt before Drive failure:**
   - A guest clicks Download (`?download=1`), passes auth, and `recordEventMetric(album.id, "downloads")` increments `downloads` from `0` to `1`. Even if `driveMediaResponse` then throws `502`, `downloads` remains `1`.
