import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { demoNavigation } from "../lib/demo-content";
import { BURIAL_LIVESTREAM_START, getLivestreamNoticeState, LIVESTREAM_NOTICE_ACTIVE_END, LIVESTREAM_NOTICE_ACTIVE_START, LIVESTREAM_NOTICE_DISMISS_KEY } from "../lib/livestream-notice";

const burialConfig = {
  id: "burial-demo",
  slug: "burial-service-live",
  title: "Burial Service Livestream",
  source: "demo" as const,
  status: "scheduled" as const,
  startsAt: "2026-07-03T07:30:00+01:00",
  actualStartAt: null,
  endsAt: "2026-07-03T12:30:00+01:00",
  platform: "YouTube",
  watchUrl: "https://example.com/live",
  embedUrl: null,
  backupUrl: "https://example.com/backup",
  recordingUrl: "https://example.com/replay",
  backupMessage: null,
  posterUrl: null,
  environmentOverrideActive: false,
};

const livestreamNoticeSource = readFileSync(resolve("components/LivestreamNotice.tsx"), "utf8");
const livestreamRouteSource = readFileSync(resolve("app/livestreams/page.tsx"), "utf8");

test("public navigation no longer exposes a livestream menu item", () => {
  assert.equal(demoNavigation.some((item) => item.href === "/livestreams" || item.label.toLowerCase().includes("live")), false);
});

test("livestream notice only appears on 3 July 2026 in Cameroon time", () => {
  const beforeDay = getLivestreamNoticeState(burialConfig, new Date("2026-07-02T23:30:00+01:00").getTime());
  const activeMorning = getLivestreamNoticeState(burialConfig, new Date("2026-07-03T06:45:00+01:00").getTime());
  const liveWindow = getLivestreamNoticeState({ ...burialConfig, status: "live" }, new Date("2026-07-03T08:15:00+01:00").getTime());
  const afterDay = getLivestreamNoticeState({ ...burialConfig, status: "ended" }, new Date("2026-07-04T00:00:00+01:00").getTime());

  assert.equal(beforeDay, null);
  assert.equal(activeMorning?.state, "scheduled");
  assert.equal(liveWindow?.state, "live");
  assert.equal(afterDay, null);
  assert.equal(activeMorning?.dismissKey, LIVESTREAM_NOTICE_DISMISS_KEY);
});

test("livestream notice uses the fixed 3 July window and new dismissal key", () => {
  assert.equal(LIVESTREAM_NOTICE_ACTIVE_START, "2026-07-03T00:00:00+01:00");
  assert.equal(LIVESTREAM_NOTICE_ACTIVE_END, "2026-07-04T00:00:00+01:00");
  assert.equal(BURIAL_LIVESTREAM_START, "2026-07-03T07:30:00+01:00");
  assert.equal(LIVESTREAM_NOTICE_DISMISS_KEY, "ndambi-burial-livestream-dismissed-2026-07-03");
});

test("livestream notice close behavior stays accessible and route-guarded", () => {
  assert.equal(livestreamNoticeSource.includes('aria-label="Close livestream notice"'), true);
  assert.equal(livestreamNoticeSource.includes('window.localStorage.setItem(LIVESTREAM_NOTICE_DISMISS_KEY, "true")'), true);
  assert.equal(livestreamNoticeSource.includes('pathname.startsWith("/admin")'), true);
  assert.equal(livestreamNoticeSource.includes('pathname.startsWith("/tributes/manage")'), true);
  assert.equal(livestreamNoticeSource.includes('pathname.startsWith("/tributes/edit/")'), true);
  assert.equal(livestreamNoticeSource.includes('if (event.key === "Escape")'), true);
});

test("/livestreams route remains accessible", () => {
  assert.equal(livestreamRouteSource.includes("export default async function LivestreamsPage()"), true);
});
