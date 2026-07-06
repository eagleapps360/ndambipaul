import { NextResponse } from "next/server";
import { requireAdminProfile } from "@/lib/auth";
import { createUploadSession, type UploadSessionPurpose } from "@/lib/upload-sessions";

export const runtime = "nodejs";

const allowedPurposes = new Set<UploadSessionPurpose>([
  "admin-media",
  "biography-image",
  "timeline-image",
  "coordinator-image",
  "programme-document",
  "livestream-poster",
  "gallery-cover",
]);

export async function POST(request: Request) {
  const profile = await requireAdminProfile(["owner", "administrator", "moderator", "content_editor"]);
  const body = (await request.json().catch(() => ({}))) as { purpose?: UploadSessionPurpose };
  const purpose = body.purpose;
  if (!purpose || !allowedPurposes.has(purpose)) {
    return NextResponse.json({ errors: ["Invalid admin upload-session purpose."] }, { status: 400 });
  }

  const session = await createUploadSession({
    purpose,
    request,
    adminUserId: profile.userId,
    expiresInHours: 2,
    maxFiles: 4,
  });

  return NextResponse.json(session, { status: 201 });
}
