-- Proposed UTC bucket output. These rows are synthetic, separate from lifetime totals.
WITH sample (utc_day, gallery_views, guest_uploads, download_requests) AS (
  VALUES ('2026-02-08', NULL, NULL, NULL),
         ('2026-02-09', 0, 0, 0),
         ('2026-02-10', 4, 0, 1),
         ('2026-02-11', 6, 1, 2),
         ('2026-02-12', 3, 1, 0),
         ('2026-02-13', 10, 2, 4),
         ('2026-02-14', 17, 3, 3)
)
SELECT * FROM sample ORDER BY utc_day;
