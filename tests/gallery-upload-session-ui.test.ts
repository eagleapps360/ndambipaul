import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const formsSource = readFileSync(resolve("components/Forms.tsx"), "utf8");
const uploadSessionClientSource = readFileSync(resolve("lib/upload-session-client.ts"), "utf8");

test("gallery uploader shows an inline infrastructure error and retry action", () => {
  assert.equal(formsSource.includes("Prepare the upload area before selecting gallery files."), true);
  assert.equal(formsSource.includes("Retry upload setup"), true);
  assert.equal(uploadSessionClientSource.includes("Media uploads are temporarily unavailable. Please try again shortly."), true);
  assert.equal(formsSource.includes("Preparing uploads..."), true);
});

test("gallery upload sessions are prepared deliberately instead of auto-starting on mount", () => {
  assert.equal(formsSource.includes('useUploadSession("gallery")'), true);
  assert.equal(formsSource.includes('useUploadSession("gallery", { auto: true })'), false);
  assert.equal(formsSource.includes('onClick={() => void prepareSession()}'), true);
});

test("gallery upload input uses explicit hydration-safe disabled state without suppression", () => {
  assert.equal(formsSource.includes("preparingSession={isPreparingSession}"), true);
  assert.equal(formsSource.includes("disabled={Boolean(submitting)}"), true);
  assert.equal(formsSource.includes("suppressHydrationWarning"), false);
});
