const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));

export function renderDashboard({ events, storage, moderation, asOf }) {
  const maxViews = Math.max(1, ...events.map(({ gallery_views }) => gallery_views));
  const eventRows = events.map((event) => {
    const media = storage.filter((row) => row.event_id === event.event_id);
    const queue = moderation.find((row) => row.event_id === event.event_id);
    const files = media.reduce((total, row) => total + row.files, 0);
    const bytes = media.reduce((total, row) => total + row.bytes, 0);
    return `<tr><th scope="row">${escape(event.title)}</th>
      <td>${event.has_metrics ? event.gallery_views : "Unavailable"}</td>
      <td>${event.has_metrics ? event.guest_uploads : "Unavailable"}</td>
      <td>${event.has_metrics ? event.download_requests : "Unavailable"}</td>
      <td>${files}</td><td>${bytes.toLocaleString("en-US")}</td><td>${queue?.pending ?? 0}</td></tr>`;
  }).join("");
  const mediaRows = storage.map((row) => `<tr>
    <th scope="row">${escape(row.event_id)}</th><td>${escape(row.media_type)}</td><td>${escape(row.source)}</td>
    <td>${row.files}</td><td>${row.bytes.toLocaleString("en-US")}</td></tr>`).join("");
  const bars = events.filter(({ has_metrics }) => has_metrics).map((event) =>
    `<li><span>${escape(event.title)}</span><span class="track"><span style="width:${event.gallery_views / maxViews * 100}%"></span></span><strong>${event.gallery_views}</strong></li>`).join("");

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Snap HUB event activity example</title>
<style>
body{margin:0;background:#faf7fb;color:#261827;font:1rem/1.5 system-ui,sans-serif}
main{max-width:72rem;margin:auto;padding:2rem 1rem 3rem}h1,h2{line-height:1.15}
section{padding:1.25rem;border:1px solid #e9d8e7;background:white;border-radius:.8rem;margin:1.2rem 0}
p{color:#524357}.table{overflow:auto}table{border-collapse:collapse;width:100%;text-align:left}
th,td{padding:.6rem .75rem;border-bottom:1px solid #efe5ef;white-space:nowrap}
thead{background:#f6edf7}caption{text-align:left;margin-bottom:.65rem;color:#524357}
ul{padding:0;list-style:none}li{display:grid;grid-template-columns:minmax(7rem,12rem) 1fr 2rem;gap:.7rem;align-items:center;margin:.45rem 0}
.track{background:#f0e2f2;height:.7rem;border-radius:.4rem}.track span{display:block;background:#762967;height:100%;border-radius:.4rem}
</style>
<main>
  <h1>Event activity</h1>
  <p>Synthetic Snap HUB fixture. Report timestamp <time>${new Date(asOf).toISOString()}</time>.</p>
  ${bars ? `<section aria-hidden="true"><h2>Gallery views</h2><ul>${bars}</ul></section>` : ""}
  <section><h2>Event summary</h2><div class="table">
    <table><caption>Lifetime activity and current moderation by event</caption>
      <thead><tr><th scope="col">Event</th><th scope="col">Gallery views</th><th scope="col">Guest uploads</th><th scope="col">Download requests</th><th scope="col">Files</th><th scope="col">Bytes</th><th scope="col">Pending review</th></tr></thead>
      <tbody>${eventRows || '<tr><td colspan="7">No events to report.</td></tr>'}</tbody>
    </table>
  </div></section>
  <section><h2>Storage breakdown</h2><div class="table">
    <table><caption>Current media metadata grouped by type and source</caption>
      <thead><tr><th scope="col">Event ID</th><th scope="col">Type</th><th scope="col">Source</th><th scope="col">Files</th><th scope="col">Bytes</th></tr></thead>
      <tbody>${mediaRows || '<tr><td colspan="5">No media to report.</td></tr>'}</tbody>
    </table>
  </div></section>
</main>
</html>`;
}
