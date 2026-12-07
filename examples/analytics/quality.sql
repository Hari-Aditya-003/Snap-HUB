WITH counters AS (
  SELECT event_id, 'gallery_views' AS metric, gallery_views AS count, last_view_at AS recorded_at FROM event_metrics
  UNION ALL
  SELECT event_id, 'download_requests', downloads, last_download_at FROM event_metrics
  UNION ALL
  SELECT event_id, 'guest_uploads', guest_uploads, last_guest_upload_at FROM event_metrics
)
SELECT event_id, metric, 'negative_count' AS finding
FROM counters WHERE count < 0
UNION ALL
SELECT event_id, metric, 'inconsistent_timestamp'
FROM counters
WHERE recorded_at < 0 OR (count > 0 AND recorded_at = 0) OR (count = 0 AND recorded_at > 0)
UNION ALL
SELECT a.id, 'all', 'missing_metrics_row'
FROM albums a LEFT JOIN event_metrics m ON m.event_id = a.id
WHERE a.status IN ('live', 'paused', 'completed') AND m.event_id IS NULL
ORDER BY 1, 2, 3;
