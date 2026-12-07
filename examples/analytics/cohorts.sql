WITH events AS (
  SELECT a.id, a.event_type,
         CASE WHEN a.expected_guests <= 0 THEN 'unknown or zero'
              WHEN a.expected_guests < 50 THEN '1–49'
              WHEN a.expected_guests < 100 THEN '50–99'
              ELSE '100+' END AS attendance_range,
         a.expected_guests, m.gallery_views, m.guest_uploads
  FROM albums a
  JOIN event_metrics m ON m.event_id = a.id
  WHERE a.status IN ('live', 'paused', 'completed')
),
ranked AS (
  SELECT *,
         ROW_NUMBER() OVER (PARTITION BY event_type, attendance_range ORDER BY gallery_views, id) AS position,
         COUNT(*) OVER (PARTITION BY event_type, attendance_range) AS cohort_size
  FROM events
)
SELECT event_type, attendance_range, COUNT(*) AS event_count,
       AVG(CASE WHEN position IN ((cohort_size + 1) / 2, (cohort_size + 2) / 2)
                THEN gallery_views END) AS median_views_per_event,
       ROUND(AVG(guest_uploads), 2) AS mean_guest_uploads_per_event,
       ROUND(1.0 * SUM(guest_uploads) / NULLIF(SUM(expected_guests), 0), 3) AS uploads_per_expected_guest,
       COUNT(*) < 5 AS small_sample
FROM ranked
GROUP BY event_type, attendance_range
ORDER BY event_type, attendance_range;
