export type ActivityExportRow = {
  event_id: string;
  event_title: string;
  event_type: string;
  event_status: string;
  event_date: string;
  expected_guests: number;
  gallery_views: number;
  guest_uploads: number;
  download_requests: number;
  last_view_at: number;
  last_guest_upload_at: number;
  last_download_at: number;
};

const headers = [
  "event_id", "event_title", "event_type", "event_status", "event_date", "expected_guests",
  "gallery_views", "guest_uploads", "download_requests",
  "last_gallery_view_utc", "last_guest_upload_utc", "last_download_request_utc",
];

function csvCell(value: string | number) {
  if (typeof value === "number") return String(value);
  const safe = /^[\t\r\n]|^\s*[=+\-@＝＋－＠]/u.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function utcTimestamp(value: number) {
  const time = new Date(value);
  return value > 0 && Number.isFinite(time.valueOf()) ? time.toISOString() : "";
}

export function formatActivityCsv(rows: ActivityExportRow[]) {
  const lines = rows.map((row) => [
    row.event_id, row.event_title, row.event_type, row.event_status, row.event_date,
    row.expected_guests, row.gallery_views, row.guest_uploads, row.download_requests,
    utcTimestamp(row.last_view_at), utcTimestamp(row.last_guest_upload_at), utcTimestamp(row.last_download_at),
  ].map(csvCell).join(","));
  return [headers.join(","), ...lines].join("\r\n") + "\r\n";
}
