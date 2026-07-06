import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveBurialLivestreamConfig } from "../lib/burial-livestream";
import { demoProgrammeEvents } from "../lib/demo-content";
import { getPublishedLivestreamsUncached, mapPublishedLivestreamRows } from "../lib/content";

const homePageSource = readFileSync(resolve("app/page.tsx"), "utf8");
const livestreamPageSource = readFileSync(resolve("app/livestreams/page.tsx"), "utf8");
const programmePageSource = readFileSync(resolve("app/programme/page.tsx"), "utf8");

test("wake programme remains public while livestream fallbacks only keep the burial stream", async () => {
  assert.equal(demoProgrammeEvents.some((event) => event.slug === "wake-service-camp-fire"), true);

  const livestreams = await getPublishedLivestreamsUncached();

  assert.equal(livestreams.some((stream) => stream.eventSlug === "wake-service-camp-fire" || stream.slug.includes("wake")), false);
  assert.equal(livestreams.some((stream) => stream.eventSlug === "burial-service" || stream.slug.includes("burial")), true);
  assert.equal(homePageSource.includes("Watch the Burial Service Live"), true);
  assert.equal(livestreamPageSource.includes("wake-service-camp-fire"), false);
  assert.equal(programmePageSource.includes("Wake service stream updates will continue to appear"), false);
});

test("Burial livestream remains visible while Wake Keep livestream remains absent in the shared resolver", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: true,
    environment: {
      watchUrl: null,
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord: {
      id: "demo-burial",
      slug: "burial-live",
      title: "Burial Service",
      status: "scheduled",
      startsAt: "2026-07-03T07:30:00+01:00",
      actualStartAt: null,
      endsAt: null,
      platform: "Facebook",
      watchUrl: "https://facebook.com/burial",
      embedUrl: "https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Ffacebook.com%2Fburial",
      backupUrl: null,
      recordingUrl: null,
      backupMessage: null,
      posterUrl: null,
    },
  });

  assert.equal(config.watchUrl, "https://facebook.com/burial");
  assert.equal(config.source, "demo");
  assert.equal(homePageSource.includes("Watch the Burial Service Live"), true);
  assert.equal(livestreamPageSource.includes("Watch the Burial Service Live"), true);
});

test("public livestream mapping excludes draft and archived records", () => {
  const livestreams = mapPublishedLivestreamRows([
    {
      id: "burial-published",
      slug: "burial-live",
      title: "Burial Service",
      event_slug: "burial-service",
      status: "scheduled",
      platform: "YouTube",
      external_url: "https://example.com/burial",
      scheduled_start: "2026-07-03T07:30:00+01:00",
      publication_state: "published",
    },
    {
      id: "wake-draft",
      slug: "wake-live",
      title: "Wake Service / Camp Fire",
      event_slug: "wake-service-camp-fire",
      status: "scheduled",
      platform: "YouTube",
      external_url: "https://example.com/wake",
      scheduled_start: "2026-07-02T15:00:00+01:00",
      publication_state: "draft",
    },
    {
      id: "wake-archived",
      slug: "wake-archive",
      title: "Wake Service / Camp Fire",
      event_slug: "wake-service-camp-fire",
      status: "ended",
      platform: "YouTube",
      external_url: "https://example.com/wake-archive",
      scheduled_start: "2026-07-02T15:00:00+01:00",
      publication_state: "archived",
    },
  ]);

  assert.deepEqual(
    livestreams.map((stream) => stream.id),
    ["burial-published"],
  );
});
