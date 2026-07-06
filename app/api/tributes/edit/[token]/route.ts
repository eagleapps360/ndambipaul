import { NextResponse } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { applyRateLimit } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
import { getTributeEditTokenRecord, createTributeRevision, consumeTributeEditToken } from "@/lib/tribute-edit";
import { sanitizeObjectPosition } from "@/lib/tribute-helpers";
import { assertMediaBelongsToSession, finaliseUploadSession, getUploadSessionByToken } from "@/lib/upload-sessions";
import { validateTributeEditForm } from "@/lib/validation";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const rateKey = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown-tribute-edit";
  const rateLimit = applyRateLimit(`tribute-edit:${rateKey}`);
  if (!rateLimit.allowed) {
    return NextResponse.json({ errors: ["Too many attempts. Please wait and try again."] }, { status: 429 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ errors: ["Tribute editing is unavailable in demo mode."] }, { status: 400 });
  }

  const tokenRecord = await getTributeEditTokenRecord(token);
  if (!tokenRecord) {
    return NextResponse.json({ errors: ["This edit link is invalid or has expired."] }, { status: 403 });
  }

  const formData = await request.formData();
  const validation = validateTributeEditForm(formData);
  if (!validation.ok) {
    return NextResponse.json({ errors: validation.errors }, { status: 400 });
  }

  const payload = validation.data;
  const session = await getUploadSessionByToken({
    token: payload.uploadSessionToken,
    request,
    purpose: "tribute-edit",
  });
  if (!session) {
    return NextResponse.json({ errors: ["Your upload session is invalid or has expired."] }, { status: 403 });
  }

  const linkedIds = [...new Set([...(payload.profileMediaId ? [payload.profileMediaId] : []), ...payload.uploadedMedia.map((item) => item.mediaId)])];
  const sessionMedia = await assertMediaBelongsToSession({ sessionId: session.id, mediaIds: linkedIds });
  const mediaById = new Map(sessionMedia.map((item) => [item.id, item]));

  const revisionId = await createTributeRevision({
    tributeId: tokenRecord.tribute_id,
    name: payload.name,
    relationship: payload.relationship,
    location: payload.location,
    message: payload.message,
    profileImagePosition: payload.profileImagePosition,
  });

  const service = createServiceRoleSupabaseClient();

  if (payload.profileMediaId) {
    const profileMedia = mediaById.get(payload.profileMediaId);
    if (!profileMedia || profileMedia.media_type !== "image") {
      return NextResponse.json({ errors: ["The replacement profile image must be an uploaded image."] }, { status: 400 });
    }
    await service
      .from("tribute_revisions")
      .update({
        replacement_profile_media_id: payload.profileMediaId,
        proposed_profile_image_position: sanitizeObjectPosition(payload.profileImagePosition),
      })
      .eq("id", revisionId);
  }

  if (payload.uploadedMedia.length) {
    for (const item of payload.uploadedMedia) {
      await service
        .from("media_items")
        .update({
          associated_entity_type: "tribute_revision",
          associated_entity_id: revisionId,
          media_role: "attachment",
          caption: item.caption || null,
          alt_text: item.altText || `Tribute media shared by ${payload.name}`,
          display_order: item.sortOrder,
        })
        .eq("id", item.mediaId);
    }
  }

  await service
    .from("tribute_revisions")
    .update({
      removed_media_ids: payload.removedMediaIds,
      upload_session_id: session.id,
    })
    .eq("id", revisionId);

  await finaliseUploadSession(session.id);
  await consumeTributeEditToken(tokenRecord.id);
  return NextResponse.json({ ok: true, status: "pending-review" }, { status: 202 });
}
