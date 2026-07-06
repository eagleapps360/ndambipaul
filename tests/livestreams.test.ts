import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { demoProgrammeEvents } from "../lib/demo-content";
import { getPublishedLivestreamsUncached, mapPublishedLivestreamRows } from "../lib/content";

const homePageSource = readFileSync(resolve("app/page.tsx"), "utf8");
const livestreamPageSource = readFileSync(resolve("app/livestreams/page.tsx"), "utf8");
const programmePageSource = readFileSync(resolve("app/programme/page.tsx"), "utf8");
const watchPageSource = readFileSync(resolve("app/watch/page.tsx"), "utf8");

test("wake programme remains public while livestream records still exclude wake streams", async () => {
  assert.equal(demoProgrammeEvents.some((event) => event.slug === "wake-service-camp-fire"), true);

  const livestreams = await getPublishedLivestreamsUncached();

  assert.equal(livestreams.some((stream) => stream.eventSlug === "wake-service-camp-fire" || stream.slug.includes("wake")), false);
  assert.equal(livestreams.some((stream) => stream.eventSlug === "burial-service" || stream.slug.includes("burial")), true);
  assert.equal(homePageSource.includes("Watch the Burial Service Live"), false);
  assert.equal(livestreamPageSource.includes("wake-service-camp-fire"), false);
  assert.equal(programmePageSource.includes("Burial Service Livestream"), false);
});

test("retired public livestream routes now redirect visitors to the programme page", () => {
  assert.equal(livestreamPageSource.includes('permanentRedirect("/programme")'), true);
  assert.equal(watchPageSource.includes('permanentRedirect("/programme")'), true);
  assert.equal(livestreamPageSource.includes("Watch the Burial Service Live"), false);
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
