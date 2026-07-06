import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mediaAdminSource = readFileSync(resolve("app/admin/media/page.tsx"), "utf8");
const galleryAdminSource = readFileSync(resolve("app/admin/gallery/page.tsx"), "utf8");
const galleryPageSource = readFileSync(resolve("app/gallery/page.tsx"), "utf8");
const adminActionsSource = readFileSync(resolve("app/admin/actions.ts"), "utf8");

test("admin media page exposes unassigned filtering and bulk assignment controls", () => {
  assert.equal(mediaAdminSource.includes("Unassigned"), true);
  assert.equal(mediaAdminSource.includes("Assign selected to category"), true);
  assert.equal(mediaAdminSource.includes("Assign selected to album"), true);
  assert.equal(mediaAdminSource.includes("Select for bulk actions"), true);
});

test("admin gallery page manages categories and albums together", () => {
  assert.equal(galleryAdminSource.includes("Create category"), true);
  assert.equal(galleryAdminSource.includes("Create album"), true);
  assert.equal(galleryAdminSource.includes("Category cover image"), true);
  assert.equal(galleryAdminSource.includes("Album cover image"), true);
});

test("gallery page documents the all-media behavior for approved unassigned media", () => {
  assert.equal(galleryPageSource.includes("All Media"), true);
  assert.equal(galleryPageSource.includes("Approved but unassigned media appears in All Media"), true);
});

test("admin actions persist category saves and sequential assignment helpers", () => {
  assert.equal(adminActionsSource.includes("saveGalleryCategoryAction"), true);
  assert.equal(adminActionsSource.includes("assignSequentialPositions"), true);
  assert.equal(adminActionsSource.includes("assertGalleryCollectionAssignable"), true);
});
