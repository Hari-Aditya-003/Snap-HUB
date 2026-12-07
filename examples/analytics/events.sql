SELECT a.id AS event_id, a.title, a.event_type, a.status, a.expected_guests,
       m.event_id IS NOT NULL AS has_metrics,
       COALESCE(m.gallery_views, 0) AS gallery_views,
       COALESCE(m.downloads, 0) AS download_requests,
       COALESCE(m.guest_uploads, 0) AS guest_uploads
FROM albums a
LEFT JOIN event_metrics m ON m.event_id = a.id
ORDER BY a.id;
