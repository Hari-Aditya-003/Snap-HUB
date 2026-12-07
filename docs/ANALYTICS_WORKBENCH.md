# Event analytics workbench

Run the examples with Node.js 22.13 or newer from the repository root. They apply the tracked D1 migrations to an in-memory SQLite database and load fictional rows. The report runner uses read-only queries, local files, and no Google or Cloudflare credentials.

```bash
node examples/analytics/report.mjs events
node examples/analytics/report.mjs storage
node examples/analytics/report.mjs moderation
node examples/analytics/report.mjs cohorts
node examples/analytics/report.mjs quality
node examples/analytics/report.mjs quality --anomalies
node examples/analytics/report.mjs daily
node examples/analytics/report.mjs dashboard > snap-hub-example-dashboard.html
```

Open the generated HTML file in a browser. Run the command again to refresh it. Look for four events, including a zero-activity reunion, and a pending queue on the Garden ceremony. Each chart value also appears in the event table.

## Data dictionary for the fixture

| Column | Meaning and unit |
| --- | --- |
| `event_id`, `title`, `event_type`, `status` | Fictional event identifier and descriptive fields |
| `expected_guests` | Host estimate in people. Zero represents unknown or unset attendance. |
| `has_metrics` | `1` for a stored metrics row and `0` for an absent row |
| `gallery_views`, `guest_uploads`, `download_requests` | Lifetime event counts. See the [metric glossary](ANALYTICS_METRICS.md) for triggers and limitations. |
| `media_type`, `source` | MIME-based media group and host or guest origin. Other or legacy values remain visible. |
| `files`, `bytes`, `unassigned_files` | Current media row count, stored file sizes in bytes, and files without an album assignment |
| `pending`, `approved`, `rejected` | Counts of current review states at the fixture snapshot |
| `utc_day` | Calendar day in UTC in the separate daily reporting prototype |

D1 stores activity timestamps in milliseconds since the Unix epoch. The fixture snapshot and moderation reference time are **2026-02-14 at 12:00 UTC**. Storage counts include all media rows, even those pending or rejected, because those rows can still refer to stored originals. The reports omit access links, names of uploaders, and media filenames.

## Export host activity

In the host dashboard, use **Event activity → Download all event activity (CSV)** to download lifetime totals across events. Each row includes the event identifier, title, type, status, date, expected attendance, and aggregate counters. Last-activity columns use UTC timestamps. Blank timestamps indicate that the corresponding activity has not been recorded.

## Check the output

- The four events total 118 gallery views, 12 guest uploads, and 29 download requests. The reunion has a stored row with zeroes.
- The storage report reconciles to eight media rows and 5,700,000 bytes. Garden ceremony has four files totaling 2,000,000 bytes and two files without an album assignment.
- Garden ceremony has one item pending under an hour and one pending at least 24 hours. The reunion has an empty queue. Moderation reports current states for files received by the reference time. The schema has no approval timestamp for calculating time-to-approval.
- The wedding cohort of two events has a median of 50 views and mean of five guest uploads per event. All sample cohorts are too small for strong conclusions. Repeat views, incomplete activity capture, and estimated attendance limit cross-event interpretation. The uploads-per-expected-guest ratio is a workload proxy, and zero denominators appear as null.
- The clean quality report is empty. The anomalies fixture produces one missing metric row, one negative count, and one inconsistent timestamp. Missing rows for live, paused, or completed events warrant review, especially for older data. A stored zero with timestamp zero is legitimate. Download requests can exceed views through repeated downloads or direct links.
- The daily prototype gives 40 views, seven uploads, and ten download requests over the observed days. The first day is outside the reporting window. See [measurement plans](ANALYTICS_MEASUREMENT.md) for the design and its assumptions.
