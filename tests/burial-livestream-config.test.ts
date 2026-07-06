import test from "node:test";
import assert from "node:assert/strict";
import { getBurialLivestreamAction, resolveBurialLivestreamConfig } from "../lib/burial-livestream";

const databaseRecord = {
  id: "db-burial",
  slug: "burial-live",
  title: "Burial Service",
  status: "live" as const,
  startsAt: "2026-07-03T07:30:00+01:00",
  actualStartAt: null,
  endsAt: "2026-07-03T12:30:00+01:00",
  platform: "YouTube",
  watchUrl: "https://www.youtube.com/watch?v=database123",
  embedUrl: "https://www.youtube.com/embed/database123",
  backupUrl: "https://example.com/database-backup",
  recordingUrl: null,
  backupMessage: "Database backup is ready.",
  posterUrl: null,
};

const demoRecord = {
  ...databaseRecord,
  id: "demo-burial",
  slug: "burial-demo",
  status: "scheduled" as const,
  watchUrl: "https://www.youtube.com/watch?v=demo123",
  embedUrl: "https://www.youtube.com/embed/demo123",
  backupUrl: null,
};

test("environment URL overrides the published Supabase URL", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: true,
    environment: {
      watchUrl: "https://www.youtube.com/watch?v=env123",
      embedUrl: "",
      backupUrl: "https://example.com/env-backup",
    },
    databaseRecord,
    demoRecord,
  });

  assert.equal(config.source, "environment");
  assert.equal(config.watchUrl, "https://www.youtube.com/watch?v=env123");
  assert.equal(config.embedUrl, "https://www.youtube.com/embed/env123");
  assert.equal(config.backupUrl, "https://example.com/env-backup");
});

test("published Supabase URL is used when environment URL is absent", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: true,
    environment: {
      watchUrl: null,
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord,
    demoRecord,
  });

  assert.equal(config.source, "database");
  assert.equal(config.watchUrl, databaseRecord.watchUrl);
  assert.equal(config.embedUrl, databaseRecord.embedUrl);
});

test("demo URL is used only when demo mode is explicitly enabled", () => {
  const withoutDemo = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: null,
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord,
  });
  const withDemo = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: true,
    environment: {
      watchUrl: null,
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord,
  });

  assert.equal(withoutDemo.source, "unconfigured");
  assert.equal(withDemo.source, "demo");
  assert.equal(withDemo.watchUrl, demoRecord.watchUrl);
});

test("empty environment values are ignored", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: "   ",
      embedUrl: "\n",
      backupUrl: "\t",
    },
    databaseRecord,
    demoRecord: null,
  });

  assert.equal(config.source, "database");
  assert.equal(config.watchUrl, databaseRecord.watchUrl);
});

test("invalid URLs are rejected", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: "<iframe src='https://evil.example'></iframe>",
      embedUrl: "javascript:alert(1)",
      backupUrl: "not-a-url",
    },
    databaseRecord: null,
    demoRecord: null,
  });

  assert.equal(config.source, "unconfigured");
  assert.equal(config.watchUrl, null);
  assert.equal(config.embedUrl, null);
  assert.equal(config.backupUrl, null);
});

test("non-https URLs are rejected in production", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "production",
    allowDemoFallback: false,
    environment: {
      watchUrl: "http://example.com/stream",
      embedUrl: "http://example.com/embed",
      backupUrl: "http://example.com/backup",
    },
    databaseRecord: null,
    demoRecord: null,
  });

  assert.equal(config.source, "unconfigured");
  assert.equal(config.watchUrl, null);
});

test("YouTube watch URLs convert correctly to embed URLs", () => {
  const watchConfig = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: "https://www.youtube.com/watch?v=abc123",
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord: null,
  });
  const shortConfig = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: "https://youtu.be/xyz456",
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord: null,
  });
  const liveConfig = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: "https://www.youtube.com/live/live789",
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord: null,
  });

  assert.equal(watchConfig.embedUrl, "https://www.youtube.com/embed/abc123");
  assert.equal(shortConfig.embedUrl, "https://www.youtube.com/embed/xyz456");
  assert.equal(liveConfig.embedUrl, "https://www.youtube.com/embed/live789");
});

test("graceful unconfigured state appears when no livestream URL exists", () => {
  const config = resolveBurialLivestreamConfig({
    mode: "test",
    allowDemoFallback: false,
    environment: {
      watchUrl: null,
      embedUrl: null,
      backupUrl: null,
    },
    databaseRecord: null,
    demoRecord: null,
  });

  assert.equal(config.source, "unconfigured");
  assert.equal(getBurialLivestreamAction(config), null);
});
