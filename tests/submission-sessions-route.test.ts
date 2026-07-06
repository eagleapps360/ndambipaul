import test from "node:test";
import assert from "node:assert/strict";
import { handleSubmissionSessionPost } from "../app/api/submission-sessions/route";

test("successful submission session creation returns structured JSON", async () => {
  const response = await handleSubmissionSessionPost(new Request("http://localhost/api/submission-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ purpose: "gallery" }),
  }), {
    applyRateLimitFn: () => ({ allowed: true, remaining: 10, resetAt: Date.now() + 1000 }),
    createUploadSessionFn: async () => ({
      sessionId: "session-1",
      token: "token-1",
      purpose: "gallery",
      expiresAt: "2026-07-07T00:00:00.000Z",
      maxFiles: 8,
      maxTotalBytes: 1024,
    }),
    logger: { error: () => undefined },
  });

  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(body.ok, true);
  assert.equal(body.token, "token-1");
  assert.equal(body.purpose, "gallery");
});

test("missing upload_sessions table returns safe structured JSON", async () => {
  const response = await handleSubmissionSessionPost(new Request("http://localhost/api/submission-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ purpose: "gallery" }),
  }), {
    applyRateLimitFn: () => ({ allowed: true, remaining: 10, resetAt: Date.now() + 1000 }),
    createUploadSessionFn: async () => {
      throw new Error("Could not find the table 'public.upload_sessions' in the schema cache");
    },
    logger: { error: () => undefined },
  });

  const body = await response.json();
  assert.equal(response.status, 503);
  assert.deepEqual(body, {
    ok: false,
    code: "UPLOAD_SESSIONS_NOT_CONFIGURED",
    error: "Media uploads are temporarily unavailable because the upload database migration has not been applied.",
    errors: ["Media uploads are temporarily unavailable because the upload database migration has not been applied."],
  });
});
