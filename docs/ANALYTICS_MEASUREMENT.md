# Measurement plans

Each plan uses fictional events or a disposable local database. The observable behavior today comes from the [event metric glossary](ANALYTICS_METRICS.md). These are designs for future measurement, with synthetic acceptance examples.

## Daily event activity

Propose one row per event and UTC day with `event_id`, `utc_day`, `gallery_views`, `guest_uploads`, and `download_requests`. Start tracking at a recorded UTC boundary for each event. Use that boundary to mark earlier days unavailable. Generate zero rows at read time for covered days without activity only when ingestion is healthy. Flag incomplete windows if metric writes fail or if coverage is uncertain.

Use calendar days in UTC for aggregation and display the time zone next to the chart. A host-local view would need a separately defined aggregation with the host’s IANA time zone and a daylight-saving policy. A UTC aggregate can cross two local days. Retain 90 days of daily rows as an initial proposal and keep lifetime totals separate on expiration. Delete aggregate rows with their event. Current lifetime totals and last-seen timestamps are insufficient for a historical backfill.

Run `node examples/analytics/report.mjs daily` for a seven-day synthetic example. The first day is unavailable, the second is a measured zero, and the observed days sum to **40 views, seven uploads, and ten download requests**.

## Guest upload reliability

Use a file selection submitted by the guest as the unit for a logical batch. Count valid network requests for the same selection as attempts. Compute each measure over one event window and group end states once per batch.

| Measure | Numerator and denominator |
| --- | --- |
| First-attempt success | Batches that visibly confirm every selected file on attempt one divided by started batches |
| Partial outcome | Batches that visibly confirm some files and report any remainder on their first acknowledged attempt divided by started batches |
| Retry rate | Batches with a second attempt divided by started batches |
| Recovery rate | Retried batches that visibly confirm every eligible file divided by retried batches with an unconfirmed file after the first attempt |

A lost response is an unacknowledged attempt from the guest’s perspective. A retry can confirm a file already saved by the Worker. The count of acknowledged files may rise while the count of newly committed files remains zero. Unconfirmed outcomes should be reported separately after a short observation window.

| Synthetic scenario | Expected outcome |
| --- | --- |
| Two files save and the first response arrives | One started batch, one successful first attempt, two committed files |
| One file saves and one invalid file is rejected | One partial outcome and one committed file |
| A saved file’s first response is lost and the retry finds the existing file | Two attempts, one recovered batch, and one committed file across both attempts |
| A request fails and the guest leaves | One started batch with an unknown or failed outcome, zero confirmed files |

Proposed aggregate fields include attempts, eligible file count, acknowledgements, newly committed items, elapsed-time bands, and outcome category. Derive batch grouping within the client or within a short-lived local aggregation window. Persist only event-level aggregates. Omit captions, filenames, guest names, upload keys, and device identifiers. The current `guest_uploads` counter supports committed file counts. The remaining indicators need new instrumentation.

## Album-targeted links

Compare successful gallery entries with a validated album filter against successful entries opened to the full gallery. Count after the same access check and reclassify an invalid or foreign album ID as a full-gallery fallback. Optionally aggregate a media-view action within the initially selected album as a second event. Use an event/day/entry-type aggregate with counts for admitted gallery entries, album fallbacks, and in-album media views. Any ratio should describe aggregate actions per entry. Unique guests and individual funnels would require a separate privacy decision.

| Synthetic session | Expected result |
| --- | --- |
| Signed-in guest opens a valid album-targeted URL and views a memory | One album entry and one in-album media view |
| Guest opens the unfiltered QR link | One full-gallery entry |
| Guest fails sign-in and later succeeds on an album link | One admitted album entry after sign-in |
| Guest uses an album ID from a different event | One fallback entry and zero in-album media views |

An album URL may arrive through a camera scan, copy-and-paste, forwarding, a bookmark, or a reload. Repeated opens can increase counts, and the URL alone cannot establish a physical QR scan. Use existing view counters as a baseline for successful views on eligible galleries. Entry-type and media-view measures are future instrumentation. Store only aggregate counts and omit access tokens, guest credentials, raw URLs, and third-party tracking identifiers.
