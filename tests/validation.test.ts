import test from "node:test";
import assert from "node:assert/strict";
import { toStripeAmount } from "../lib/payments/currency";
import { uploadLimits } from "../lib/env";
import { sanitizeText, validateDonationPledge, validateMediaForm, validateStripeDonation, validateTeamForm } from "../lib/validation";

test("sanitizeText removes angle brackets and trims whitespace", () => {
  assert.equal(sanitizeText("  <Hello>   there "), "Hello there");
});

test("validateStripeDonation rejects invalid payloads", () => {
  const result = validateStripeDonation({ amount: 0, name: "", acknowledgement: "" });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.errors.length >= 2);
  }
});

test("validateStripeDonation accepts valid donation payload", () => {
  const result = validateStripeDonation({ amount: 5000, name: "Mary", acknowledgement: "public" });
  assert.equal(result.ok, true);
});

test("validateDonationPledge keeps mobile money submissions unverified at validation time", () => {
  const result = validateDonationPledge({
    donorName: "Mary",
    method: "mobile-money",
    amount: 5000,
    transactionReference: "MM-123",
    acknowledgement: "public",
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.method, "mobile-money");
  }
});

test("xaf stripe amounts remain zero-decimal", () => {
  assert.equal(toStripeAmount(5000, "XAF"), 5000);
});

test("validateTeamForm rejects submissions without consent", () => {
  const formData = new FormData();
  formData.set("fullName", "Demo Volunteer");
  formData.set("phone", "123456789");
  formData.set("preferredTeam", "ushers");
  const result = validateTeamForm(formData);
  assert.equal(result.ok, false);
});

test("validateMediaForm accepts gallery submissions without album or category", async () => {
  const formData = new FormData();
  formData.set("contributor", "Family archive");
  formData.set("category", "");
  formData.set("caption", "A joyful family memory");
  formData.set("consent", "on");
  formData.set("uploadedMedia", JSON.stringify(["media-1", "media-2"]));

  const result = await validateMediaForm(formData);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.category, "");
    assert.deepEqual(result.data.uploadedMediaIds, ["media-1", "media-2"]);
  }
});

test("validateMediaForm enforces the configured max file count", async () => {
  const formData = new FormData();
  formData.set("contributor", "Family archive");
  formData.set("caption", "A full batch");
  formData.set("consent", "on");
  formData.set(
    "uploadedMedia",
    JSON.stringify(Array.from({ length: uploadLimits.filesPerSubmission + 1 }, (_, index) => `media-${index + 1}`)),
  );

  const result = await validateMediaForm(formData);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.errors.some((message) => message.includes("You can upload up to")), true);
  }
});
