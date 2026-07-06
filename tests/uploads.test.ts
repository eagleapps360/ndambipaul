import test from "node:test";
import assert from "node:assert/strict";
import { inspectFileBuffer, inspectFiles } from "../lib/uploads";

test("inspectFiles accepts a valid png signature", async () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x00]);
  const file = new File([pngBytes], "photo.png", { type: "image/png" });
  const result = await inspectFiles([file]);
  assert.equal(result.errors.length, 0);
  assert.equal(result.metadata[0]?.kind, "image");
});

test("inspectFiles rejects mismatched file signatures", async () => {
  const badBytes = new Uint8Array([0x00, 0x01, 0x02, 0x03]);
  const file = new File([badBytes], "photo.png", { type: "image/png" });
  const result = await inspectFiles([file]);
  assert.ok(result.errors.length > 0);
});

test("inspectFileBuffer accepts a valid mp4 signature", () => {
  const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const result = inspectFileBuffer({ fileName: "clip.mp4", mimeType: "video/mp4", sizeBytes: 1024, bytes: mp4Bytes });
  assert.equal(result.errors.length, 0);
  assert.equal(result.metadata?.kind, "video");
});

test("inspectFileBuffer accepts a valid pdf signature", () => {
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
  const result = inspectFileBuffer({ fileName: "programme.pdf", mimeType: "application/pdf", sizeBytes: 256, bytes: pdfBytes });
  assert.equal(result.errors.length, 0);
  assert.equal(result.metadata?.kind, "document");
});

test("inspectFileBuffer rejects blocked double extensions", () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x00, 0x00]);
  const result = inspectFileBuffer({ fileName: "shell.php.png", mimeType: "image/png", sizeBytes: 128, bytes: pngBytes });
  assert.ok(result.errors[0]?.includes("double extension"));
});
