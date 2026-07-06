import test from "node:test";
import assert from "node:assert/strict";
import { parseApiJsonResponse } from "../lib/http/response-json";
import { createSingleFlightRequester, requestSubmissionUploadSession } from "../lib/upload-session-client";

test("empty server response does not raise a JSON parse error", async () => {
  const response = new Response(null, { status: 503 });

  await assert.rejects(
    () =>
      parseApiJsonResponse(response, {
        defaultErrorMessage: "Media uploads are temporarily unavailable. Please try again shortly.",
      }),
    /Media uploads are temporarily unavailable\. Please try again shortly\./,
  );
});

test("malformed JSON response produces a friendly error", async () => {
  const response = new Response("{broken", {
    status: 503,
    headers: { "content-type": "application/json" },
  });

  await assert.rejects(
    () =>
      parseApiJsonResponse(response, {
        defaultErrorMessage: "Media uploads are temporarily unavailable. Please try again shortly.",
        invalidErrorMessage: "The upload service is temporarily unavailable.",
      }),
    /The upload service is temporarily unavailable\./,
  );
});

test("submission upload session requests surface structured API errors", async () => {
  await assert.rejects(
    () =>
      requestSubmissionUploadSession(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              code: "UPLOAD_SESSIONS_NOT_CONFIGURED",
              error: "Media uploads are temporarily unavailable because the upload database migration has not been applied.",
            }),
            {
              status: 503,
              headers: { "content-type": "application/json" },
            },
          ),
        "gallery",
      ),
    /Media uploads are temporarily unavailable because the upload database migration has not been applied\./,
  );
});

test("single-flight retry guard only issues one request while a retry is in flight", async () => {
  let callCount = 0;
  const requester = createSingleFlightRequester(async () => {
    callCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { ok: true };
  });

  await Promise.all([requester(), requester(), requester()]);

  assert.equal(callCount, 1);
});
