SELECT a.id AS event_id,
       CASE WHEN p.id IS NULL THEN 'none'
            WHEN p.content_type LIKE 'image/%' THEN 'photo'
            WHEN p.content_type LIKE 'video/%' THEN 'video'
            ELSE 'other' END AS media_type,
       CASE WHEN p.id IS NULL THEN 'none'
            WHEN p.source IN ('host', 'guest') THEN p.source ELSE 'other' END AS source,
       COUNT(p.id) AS files, COALESCE(SUM(p.size), 0) AS bytes,
       COUNT(CASE WHEN p.id IS NOT NULL AND p.collection_id IS NULL THEN 1 END) AS unassigned_files
FROM albums a
LEFT JOIN photos p ON p.album_id = a.id
GROUP BY a.id, media_type, source
ORDER BY a.id, media_type, source;
