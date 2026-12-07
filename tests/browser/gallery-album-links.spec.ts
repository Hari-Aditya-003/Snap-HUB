import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import QRCode from "qrcode";
import { type LocalWorker, startLocalWorker } from "./local-worker";

const eventId = "album-link-event";
const token = "album-link-token";
const guestId = "album-link-guest";
const guestPassword = "album-link-test-password";
const ceremony = "collection-ceremony";
const reception = "collection-reception";
const otherEvent = "other-event";
const otherAlbum = "other-collection";
const passwordHash = createHash("sha256").update(`${eventId}:${guestPassword}`).digest("hex");
const fixtures = `
INSERT INTO albums (id, title, event_slug, status, access_mode, allow_guest_uploads,
  moderation_mode, access_token, guest_username, guest_password_hash, created_at)
VALUES ('${eventId}', 'Album link event', '${eventId}', 'live', 'password', 1,
  'manual', '${token}', '${guestId}', '${passwordHash}', 1700000000000),
       ('${otherEvent}', '=Other, "quoted" event', '${otherEvent}', 'live', 'password', 0,
        'manual', 'other-private-token', 'other-guest', 'other-hash', 1690000000000);
INSERT INTO event_metrics (event_id, gallery_views, guest_uploads, downloads, last_view_at)
VALUES ('${otherEvent}', 12, 3, 4, 1700000000000);
INSERT INTO event_collections (id, album_id, name, created_at) VALUES
  ('${ceremony}', '${eventId}', 'Ceremony', 1700000000000),
  ('${reception}', '${eventId}', 'Reception', 1700000001000),
  ('${otherAlbum}', '${otherEvent}', 'Other reception', 1690000001000);
INSERT INTO photos (id, album_id, object_key, filename, content_type, caption,
  collection_id, moderation_status, uploader_name, source, size, created_at) VALUES
  ('album-link-photo-1', '${eventId}', 'fake-drive-photo-1', 'vows.png', 'image/png',
   'Wedding vows', '${ceremony}', 'approved', 'Host', 'host', 70, 1700000002000),
  ('album-link-photo-2', '${eventId}', 'fake-drive-photo-2', 'toast.png', 'image/png',
   'Reception toast', '${reception}', 'approved', 'Host', 'host', 70, 1700000001000),
  ('other-private-photo', '${otherEvent}', 'fake-drive-private', 'other-private.png', 'image/png',
   'Other event media', '${otherAlbum}', 'approved', 'Other uploader', 'host', 70, 1690000002000);
`;

let worker: LocalWorker;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  worker = await startLocalWorker({ seedSql: fixtures });
});
test.afterAll(async () => { await worker?.stop(); });

test("album and upload destinations survive failed and successful guest sign-in", async ({ page }) => {
  await page.goto(`${worker.origin}/e/${eventId}?collection=${reception}&upload=1`);
  await expect(page.getByRole("heading", { name: "Album link event" })).toBeVisible();
  await expect(page.locator(".memory-card")).toHaveCount(0);
  await page.getByLabel("Guest ID").fill(guestId);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Open the memories" }).click();
  await expect(page.getByText("Those guest details do not match this event.")).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/g/${token}\\?collection=${reception}&upload=1&error=invalid$`));

  await page.getByLabel("Guest ID").fill(guestId);
  await page.getByLabel("Password", { exact: true }).fill(guestPassword);
  await page.getByRole("button", { name: "Open the memories" }).click();
  await expect(page).toHaveURL(new RegExp(`/g/${token}\\?collection=${reception}&upload=1$`));
  const filter = page.getByRole("combobox", { name: "Filter by album" });
  await expect(filter).toHaveValue(reception);
  await expect(page.locator(".memory-card")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Open toast.png" })).toBeVisible();
  await expect(page.locator(".guest-upload-panel").getByRole("combobox", { name: "Album" })).toHaveValue(reception);
  await filter.selectOption("all");
  await expect(page.locator(".memory-card")).toHaveCount(2);

  await page.goto(`${worker.origin}/g/${token}?collection=unknown-album`);
  await expect(filter).toHaveValue("all");
  await expect(page.locator(".memory-card")).toHaveCount(2);
});

test("the host can share a QR for an album and return to the full gallery", async ({ page }) => {
  const login = await page.request.post(`${worker.origin}/api/admin/login`, {
    form: { username: worker.adminUsername, password: worker.adminPassword },
    maxRedirects: 0,
  });
  expect(login.status()).toBe(303);
  await page.goto(`${worker.origin}/admin`);
  const share = page.locator(".qr-card");
  const selectAlbum = share.getByRole("combobox", { name: "Gallery album" });
  const openGallery = share.getByRole("link", { name: "Open gallery" });
  await selectAlbum.selectOption(ceremony);
  const albumLink = `${worker.origin}/e/${eventId}?collection=${ceremony}`;
  await expect(openGallery).toHaveAttribute("href", albumLink);
  const code = share.getByRole("img", { name: "QR code for Ceremony · Album link event" });
  const expected = QRCode.create(albumLink).modules;
  const modules = await code.evaluate(async (image: HTMLImageElement, size) => {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot inspect the QR image");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / (size + 8); // Four quiet-zone modules on each side.
    return Array.from({ length: size * size }, (_, index) => {
      const x = Math.floor((index % size + 4.5) * scale);
      const y = Math.floor((Math.floor(index / size) + 4.5) * scale);
      return Number(data[(y * canvas.width + x) * 4] < 128);
    });
  }, expected.size);
  expect(modules).toEqual(Array.from(expected.data));
  await expect(share.getByRole("link", { name: "Download QR" })).toHaveAttribute("download", `${eventId}-${ceremony.slice(0, 8)}-gallery-qr.png`);
  await share.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(share.getByRole("link", { name: "Open upload" })).toHaveAttribute("href", `${worker.origin}/e/${eventId}?upload=1`);
  await share.getByRole("button", { name: "Gallery", exact: true }).click();
  await selectAlbum.selectOption("");
  await expect(openGallery).toHaveAttribute("href", `${worker.origin}/e/${eventId}`);
});

test("a foreign album ID keeps guest access and filters within the current event", async ({ page }) => {
  const url = `${worker.origin}/e/${eventId}?collection=${otherAlbum}`;
  await page.goto(url);
  await expect(page.getByLabel("Guest ID")).toBeVisible();
  await expect(page.locator(".memory-card")).toHaveCount(0);

  await page.getByLabel("Guest ID").fill(guestId);
  await page.getByLabel("Password", { exact: true }).fill(guestPassword);
  await page.getByRole("button", { name: "Open the memories" }).click();
  await expect(page.getByRole("combobox", { name: "Filter by album" })).toHaveValue("all");
  await expect(page.locator(".memory-card")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Open other-private.png" })).toHaveCount(0);

  const exportResponse = await page.request.get(`${worker.origin}/api/admin/activity/export`);
  expect(exportResponse.status()).toBe(401);
});

test("hosts can preview batch limits and a new event clears the selection", async ({ page }) => {
  const login = await page.request.post(`${worker.origin}/api/admin/login`, {
    form: { username: worker.adminUsername, password: worker.adminPassword },
    maxRedirects: 0,
  });
  expect(login.status()).toBe(303);
  await page.route("**/api/admin/google-drive/status", (route) => route.fulfill({
    json: { configured: true, connected: true, reason: null, email: "host@example.invalid" },
  }));
  await page.goto(`${worker.origin}/admin`);
  const upload = page.locator("#uploads");
  const picker = upload.locator('input[name="photos"]');
  const send = upload.getByRole("button", { name: "Upload to Google Drive" });
  const items = Array.from({ length: 21 }, (_, index) => ({
    name: `fixture-${index}.png`, mimeType: "image/png", buffer: Buffer.from("fixture"),
  }));
  await picker.setInputFiles(items);
  await expect(upload.getByRole("status")).toContainText("21 files selected");
  await expect(send).toBeDisabled();
  await picker.setInputFiles(items.slice(0, 2));
  await expect(upload.getByRole("status")).toContainText("2 files selected");
  await expect(send).toBeEnabled();
  await picker.setInputFiles([]);
  await expect(upload.getByRole("status")).toBeEmpty();
  await picker.setInputFiles(items);
  await page.locator(".event-nav").getByRole("button", { name: /Other, "quoted" event/ }).click();
  await expect(page.locator(".hub-topbar h1")).toHaveText('=Other, "quoted" event');
  await expect(upload.getByRole("status")).toBeEmpty();
  await expect(picker).toHaveCount(1);
  await expect.poll(() => picker.evaluate((element: HTMLInputElement) => element.files?.length)).toBe(0);
});

test("the host CSV export includes aggregate fields only", async ({ page }) => {
  const url = `${worker.origin}/api/admin/activity/export`;
  expect((await page.request.get(url)).status()).toBe(401);
  const login = await page.request.post(`${worker.origin}/api/admin/login`, {
    form: { username: worker.adminUsername, password: worker.adminPassword },
    maxRedirects: 0,
  });
  expect(login.status()).toBe(303);
  await page.goto(`${worker.origin}/admin`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download all event activity (CSV)" }).click();
  expect((await download).suggestedFilename()).toBe("snap-hub-event-activity.csv");
  const response = await page.request.get(url);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("text/csv");
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  const csv = await response.text();
  expect(csv).toContain("gallery_views,guest_uploads,download_requests,last_gallery_view_utc");
  expect(csv).toContain(',"live","",0,12,3,4,"2023-11-14T22:13:20.000Z"');
  expect(csv).toContain(`'=Other, ""quoted"" event`);
  for (const secret of [token, "other-private-token", guestId, "other-private.png", "Other uploader"]) {
    expect(csv).not.toContain(secret);
  }
});

test("a new host receives a header-only CSV", async ({ request }) => {
  const empty = await startLocalWorker();
  try {
    const login = await request.post(`${empty.origin}/api/admin/login`, {
      form: { username: empty.adminUsername, password: empty.adminPassword }, maxRedirects: 0,
    });
    expect(login.status()).toBe(303);
    const response = await request.get(`${empty.origin}/api/admin/activity/export`);
    expect(response.ok()).toBe(true);
    expect((await response.text()).trimEnd().split("\r\n")).toHaveLength(1);
  } finally {
    await empty.stop();
  }
});
