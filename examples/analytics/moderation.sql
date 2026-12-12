SELECT a.id AS event_id,
       COUNT(CASE WHEN p.moderation_status = 'pending' THEN 1 END) AS pending,
       COUNT(CASE WHEN p.moderation_status = 'approved' THEN 1 END) AS approved,
       COUNT(CASE WHEN p.moderation_status = 'rejected' THEN 1 END) AS rejected,
       COUNT(CASE WHEN p.moderation_status = 'pending'
                       AND :as_of - p.created_at < 3600000 THEN 1 END) AS pending_under_one_hour,
       COUNT(CASE WHEN p.moderation_status = 'pending'
                       AND :as_of - p.created_at >= 3600000
                       AND :as_of - p.created_at < 86400000 THEN 1 END) AS pending_one_to_24_hours,
       COUNT(CASE WHEN p.moderation_status = 'pending'
                       AND :as_of - p.created_at >= 86400000 THEN 1 END) AS pending_over_24_hours
FROM albums a
LEFT JOIN photos p ON p.album_id = a.id AND p.created_at <= :as_of
GROUP BY a.id
ORDER BY a.id;
