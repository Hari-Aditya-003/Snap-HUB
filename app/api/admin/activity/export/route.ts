import { env } from "cloudflare:workers";
import { formatActivityCsv, type ActivityExportRow } from "@/lib/activity-csv";
import { isAdmin } from "@/lib/security";

export async function GET() {
  if (!(await isAdmin())) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  const { results } = await env.DB.prepare(`
    SELECT a.id AS event_id, a.title AS event_title, a.event_type, a.status AS event_status,
           a.event_date, a.expected_guests,
           COALESCE(m.gallery_views, 0) AS gallery_views,
           COALESCE(m.guest_uploads, 0) AS guest_uploads,
           COALESCE(m.downloads, 0) AS download_requests,
           COALESCE(m.last_view_at, 0) AS last_view_at,
           COALESCE(m.last_guest_upload_at, 0) AS last_guest_upload_at,
           COALESCE(m.last_download_at, 0) AS last_download_at
    FROM albums a
    LEFT JOIN event_metrics m ON m.event_id = a.id
    ORDER BY a.created_at DESC, a.id
  `).all<ActivityExportRow>();

  return new Response(formatActivityCsv(results), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="snap-hub-event-activity.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
