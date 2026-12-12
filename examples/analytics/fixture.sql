-- Fictional aggregates for the local analytics examples.
INSERT INTO albums (id, title, event_type, expected_guests, status, access_token, guest_username, guest_password_hash, created_at)
VALUES ('wedding-a', 'Garden ceremony', 'Wedding', 120, 'live', 'unused-a', '', '', unixepoch('2026-02-13') * 1000),
       ('wedding-b', 'Winter wedding', 'Wedding', 130, 'completed', 'unused-b', '', '', unixepoch('2026-02-01') * 1000),
       ('birthday-a', 'Birthday picnic', 'Birthday', 25, 'live', 'unused-c', '', '', unixepoch('2026-02-10') * 1000),
       ('reunion-a', 'Class reunion', 'Reunion', 0, 'live', 'unused-d', '', '', unixepoch('2026-02-12') * 1000);

INSERT INTO event_metrics (event_id, gallery_views, downloads, guest_uploads, last_view_at, last_download_at, last_guest_upload_at)
VALUES ('wedding-a', 40, 10, 4, unixepoch('2026-02-14 11:55:00') * 1000, unixepoch('2026-02-14 11:50:00') * 1000, unixepoch('2026-02-14 11:30:00') * 1000),
       ('wedding-b', 60, 15, 6, unixepoch('2026-02-06') * 1000, unixepoch('2026-02-06') * 1000, unixepoch('2026-02-06') * 1000),
       ('birthday-a', 18, 4, 2, unixepoch('2026-02-14 09:00:00') * 1000, unixepoch('2026-02-14 09:00:00') * 1000, unixepoch('2026-02-14 09:00:00') * 1000),
       ('reunion-a', 0, 0, 0, 0, 0, 0);

INSERT INTO event_collections (id, album_id, name, created_at)
VALUES ('ceremony', 'wedding-a', 'Ceremony', unixepoch('2026-02-13') * 1000);

INSERT INTO photos (id, album_id, object_key, filename, content_type, size, collection_id, moderation_status, uploader_name, source, created_at)
VALUES ('media-1', 'wedding-a', 'fixture-object-1', '', 'image/jpeg', 400000, 'ceremony', 'approved', '', 'host', unixepoch('2026-02-14 10:00:00') * 1000),
       ('media-2', 'wedding-a', 'fixture-object-2', '', 'video/mp4', 1200000, NULL, 'pending', '', 'guest', unixepoch('2026-02-13 10:00:00') * 1000),
       ('media-3', 'wedding-a', 'fixture-object-3', '', 'image/png', 300000, 'ceremony', 'pending', '', 'guest', unixepoch('2026-02-14 11:30:00') * 1000),
       ('media-4', 'wedding-a', 'fixture-object-4', '', 'application/octet-stream', 100000, NULL, 'rejected', '', 'guest', unixepoch('2026-02-13 11:00:00') * 1000),
       ('media-5', 'wedding-b', 'fixture-object-5', '', 'image/jpeg', 500000, NULL, 'approved', '', 'host', unixepoch('2026-02-05') * 1000),
       ('media-6', 'wedding-b', 'fixture-object-6', '', 'video/mp4', 2000000, NULL, 'approved', '', 'guest', unixepoch('2026-02-06') * 1000),
       ('media-7', 'birthday-a', 'fixture-object-7', '', 'image/jpeg', 350000, NULL, 'approved', '', 'guest', unixepoch('2026-02-14 09:00:00') * 1000),
       ('media-8', 'birthday-a', 'fixture-object-8', '', 'video/webm', 850000, NULL, 'rejected', '', 'host', unixepoch('2026-02-12') * 1000);
