import test from "node:test";
import assert from "node:assert/strict";
import { buildUploadChangeSignature, getMediaUploadInputDisabled, type UploadChangePayload } from "../components/uploads/MediaUploadManager";

const basePayload: UploadChangePayload = {
  blocking: false,
  uploaded: [
    {
      clientId: "client-1",
      mediaId: "media-1",
      uploadId: "upload-1",
      fileName: "portrait.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1024,
      mediaType: "image",
      previewUrl: "/preview/portrait.jpg",
    },
  ],
};

test("upload change signatures ignore presentation-only field changes", () => {
  const nextPayload: UploadChangePayload = {
    ...basePayload,
    uploaded: [
      {
        ...basePayload.uploaded[0],
        fileName: "renamed-portrait.jpg",
        sizeBytes: 2048,
        previewUrl: "/preview/portrait-updated.jpg",
      },
    ],
  };

  assert.equal(buildUploadChangeSignature(basePayload), buildUploadChangeSignature(nextPayload));
});

test("upload change signatures change when blocking state or uploaded identity changes", () => {
  const blockingPayload: UploadChangePayload = {
    ...basePayload,
    blocking: true,
  };
  const newUploadPayload: UploadChangePayload = {
    ...basePayload,
    uploaded: [
      {
        ...basePayload.uploaded[0],
        mediaId: "media-2",
      },
    ],
  };

  assert.notEqual(buildUploadChangeSignature(basePayload), buildUploadChangeSignature(blockingPayload));
  assert.notEqual(buildUploadChangeSignature(basePayload), buildUploadChangeSignature(newUploadPayload));
});

test("upload input disabled state is always a deterministic boolean", () => {
  assert.equal(typeof getMediaUploadInputDisabled({ disabled: undefined, hydrated: false, preparingSession: false, sessionToken: null }), "boolean");
  assert.equal(typeof getMediaUploadInputDisabled({ disabled: null, hydrated: true, preparingSession: null, sessionToken: "token" }), "boolean");
});

test("upload input starts disabled until hydration and a session are both ready", () => {
  assert.equal(getMediaUploadInputDisabled({ disabled: false, hydrated: false, preparingSession: false, sessionToken: null }), true);
  assert.equal(getMediaUploadInputDisabled({ disabled: false, hydrated: true, preparingSession: false, sessionToken: null }), true);
  assert.equal(getMediaUploadInputDisabled({ disabled: false, hydrated: true, preparingSession: true, sessionToken: "token" }), true);
});

test("upload input enables only after hydration completes and the session is available", () => {
  assert.equal(getMediaUploadInputDisabled({ disabled: false, hydrated: true, preparingSession: false, sessionToken: "token" }), false);
});
