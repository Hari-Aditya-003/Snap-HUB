import assert from "node:assert/strict";
import { test } from "node:test";
import { openSample, readReport, SAMPLE_AS_OF } from "../examples/analytics/report.mjs";
import { renderDashboard } from "../examples/analytics/dashboard.mjs";

test("fixture totals reconcile to the D1 schema without returning private columns", (t) => {
  const db = openSample();
  t.after(() => db.close());
  const events = readReport(db, "events");
  const rows = readReport(db, "storage");
  const totals = db.prepare("SELECT COUNT(*) AS files, SUM(size) AS bytes FROM photos").get();
  assert.equal(events.length, 4);
  assert.equal(events.reduce((sum, event) => sum + event.gallery_views, 0), 118);
  assert.equal(rows.reduce((sum, row) => sum + row.files, 0), totals.files);
  assert.equal(rows.reduce((sum, row) => sum + row.bytes, 0), totals.bytes);
  assert.equal(totals.files, 8);
  assert.equal(totals.bytes, 5_700_000);
  assert.equal(rows.find(({ event_id }) => event_id === "reunion-a")?.files, 0);
  assert.equal(rows.find(({ media_type }) => media_type === "other")?.unassigned_files, 1);
  assert.equal("access_token" in events[0], false);
  assert.throws(() => db.exec("DELETE FROM albums"), /readonly/i);
});

test("reports pending age bands and separates unknown attendance", (t) => {
  const db = openSample();
  t.after(() => db.close());
  const queue = readReport(db, "moderation").find(({ event_id }) => event_id === "wedding-a");
  assert.equal(queue.pending, 2);
  assert.equal(queue.pending_under_one_hour, 1);
  assert.equal(queue.pending_over_24_hours, 1);
  const cohorts = readReport(db, "cohorts");
  const wedding = cohorts.find(({ event_type }) => event_type === "Wedding");
  const reunion = cohorts.find(({ event_type }) => event_type === "Reunion");
  assert.equal(wedding.median_views_per_event, 50);
  assert.equal(wedding.mean_guest_uploads_per_event, 5);
  assert.equal(wedding.small_sample, 1);
  assert.equal(reunion.attendance_range, "unknown or zero");
  assert.equal(reunion.uploads_per_expected_guest, null);
});

test("quality report separates known anomaly cases from zero activity", (t) => {
  const clean = openSample();
  const anomalous = openSample({ anomalies: true });
  t.after(() => { clean.close(); anomalous.close(); });
  assert.deepEqual(readReport(clean, "quality"), []);
  assert.deepEqual(readReport(anomalous, "quality").map(({ finding }) => finding), [
    "inconsistent_timestamp", "negative_count", "missing_metrics_row",
  ]);
});

test("daily example distinguishes unknown and zero days and reconciles observed counts", (t) => {
  const db = openSample();
  t.after(() => db.close());
  const daily = readReport(db, "daily");
  assert.equal(daily.length, 7);
  assert.equal(daily[0].gallery_views, null);
  assert.equal(daily[1].gallery_views, 0);
  for (const [column, total] of Object.entries({ gallery_views: 40, guest_uploads: 7, download_requests: 10 })) {
    assert.equal(daily.reduce((sum, row) => sum + (row[column] ?? 0), 0), total);
  }
});

test("dashboard contains tabular alternatives and blank states", (t) => {
  const db = openSample();
  t.after(() => db.close());
  const populated = renderDashboard({
    events: readReport(db, "events"),
    storage: readReport(db, "storage"),
    moderation: readReport(db, "moderation"),
    asOf: SAMPLE_AS_OF,
  });
  assert.match(populated, /<caption>Lifetime activity and current moderation by event<\/caption>/);
  assert.match(populated, /Garden ceremony/);
  const empty = renderDashboard({ events: [], storage: [], moderation: [], asOf: SAMPLE_AS_OF });
  assert.match(empty, /No events to report/);
  assert.match(empty, /No media to report/);
});
