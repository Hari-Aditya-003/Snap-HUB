-- Applied only when demonstrating the read-only quality report.
UPDATE event_metrics SET gallery_views = -1 WHERE event_id = 'wedding-a';
UPDATE event_metrics SET last_download_at = 0 WHERE event_id = 'birthday-a';
DELETE FROM event_metrics WHERE event_id = 'wedding-b';
