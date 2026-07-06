import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { applyRateLimit } from "@/lib/rate-limit";
import {
  buildTributeInsert,
  honeypotTriggered,
  type MediaSubmissionData,
  type TeamSubmissionData,
  type TributeSubmissionData,
  TRIBUTE_SUBMISSION_FAILURE_MESSAGE,
  validateMediaForm,
  validateTeamForm,
  validateTributeForm,
} from "@/lib/validation";
import { isSupabaseConfigured } from "@/lib/env";
import { sanitizeObjectPosition } from "@/lib/tribute-helpers";
import { assertMediaBelongsToSession, finaliseUploadSession, getUploadSessionByToken } from "@/lib/upload-sessions";

function buildReference(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function createSubmissionFailureResponse(message: string) {
  return NextResponse.json({ errors: [message] }, { status: 500 });
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const rateKey = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "unknown";
  const rateLimit = applyRateLimit(rateKey);
  if (!rateLimit.allowed) {
    return NextResponse.json({ errors: ["Too many submissions. Please wait and try again."] }, { status: 429 });
  }

  if (honeypotTriggered(formData)) {
    return NextResponse.json({ errors: ["Spam submission rejected."] }, { status: 400 });
  }

  const type = String(formData.get("type") || "");
  const result =
    type === "tribute"
      ? await validateTributeForm(formData)
      : type === "team"
        ? validateTeamForm(formData)
        : type === "media"
          ? await validateMediaForm(formData)
          : { ok: false as const, errors: ["Unknown submission type."] };

  if (!result.ok) {
    return NextResponse.json({ errors: result.errors }, { status: 400 });
  }

  const reference = buildReference(type);
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      {
        ok: true,
        status: "pending",
        reference,
        demoMode: true,
        moderation: "Supabase is not configured, so this local demo accepted the submission without persisting it.",
      },
      { status: 202 },
    );
  }

  const service = createServiceRoleSupabaseClient();
  if (type === "tribute") {
    const tributeData = result.data as TributeSubmissionData;
    const session = await getUploadSessionByToken({
      token: tributeData.uploadSessionToken,
      request,
      purpose: "tribute",
    });
    if (!session) {
      return NextResponse.json({ errors: ["Your upload session is invalid or has expired."] }, { status: 403 });
    }
    const tributeMediaIds = tributeData.uploadedMedia.map((item) => item.mediaId);
    const linkedMediaIds = [...new Set([...(tributeData.profileMediaId ? [tributeData.profileMediaId] : []), ...tributeMediaIds])];
    const sessionMedia = await assertMediaBelongsToSession({ sessionId: session.id, mediaIds: linkedMediaIds });
    const mediaById = new Map(sessionMedia.map((item) => [item.id, item]));
    const tributeInsert = buildTributeInsert(tributeData, reference);
    const { data: tribute, error } = await service
      .from("tributes")
      .insert(tributeInsert)
      .select("id")
      .single();
    if (error) {
      console.error("TRIBUTE_CREATE_FAILED", { code: error.code, message: error.message, reference });
      return createSubmissionFailureResponse(TRIBUTE_SUBMISSION_FAILURE_MESSAGE);
    }
    if (tributeData.profileMediaId) {
      const profileRecord = mediaById.get(tributeData.profileMediaId);
      if (!profileRecord || profileRecord.media_type !== "image") {
        return NextResponse.json({ errors: ["The tribute profile image must be an uploaded image."] }, { status: 400 });
      }
      await service
        .from("media_items")
        .update({
          tribute_id: tribute.id,
          media_role: "profile",
          associated_entity_type: "tribute",
          associated_entity_id: tribute.id,
          title: profileRecord.id,
        })
        .eq("id", tributeData.profileMediaId);
      await service
        .from("tributes")
        .update({
          profile_media_id: tributeData.profileMediaId,
          profile_image_position: sanitizeObjectPosition(tributeData.profileImagePosition),
        })
        .eq("id", tribute.id);
    }

    if (tributeData.uploadedMedia.length) {
      for (const item of tributeData.uploadedMedia) {
        await service
          .from("media_items")
          .update({
            tribute_id: tribute.id,
            media_role: "attachment",
            associated_entity_type: "tribute",
            associated_entity_id: tribute.id,
            caption: item.caption || null,
            alt_text: item.altText || `Tribute media shared by ${tributeData.name}`,
            display_order: item.sortOrder,
            featured: item.sortOrder === 0,
          })
          .eq("id", item.mediaId);
      }
    }
    await finaliseUploadSession(session.id);
    revalidateTag("tributes", "max");
    return NextResponse.json({ ok: true, status: "pending", reference }, { status: 202 });
  }

  if (type === "team") {
    const teamData = result.data as TeamSubmissionData;
    const { error } = await service.from("team_registrations").insert({
      applicant_name: teamData.fullName,
      phone: teamData.phone,
      email: teamData.email || null,
      primary_team_slug: teamData.preferredTeam,
      secondary_team_slug: teamData.secondaryTeam || null,
      location: teamData.location || null,
      availability: teamData.availability || null,
      experience: teamData.experience || null,
      notes: teamData.notes || null,
      status: "pending",
      submission_reference: reference,
    });
    if (error) {
      console.error("TEAM_REGISTRATION_CREATE_FAILED", { code: error.code, message: error.message, reference });
      return createSubmissionFailureResponse("We could not submit your team registration right now. Please try again shortly.");
    }
    return NextResponse.json({ ok: true, status: "pending", reference }, { status: 202 });
  }

  if (type === "media") {
    const mediaData = result.data as MediaSubmissionData;
    const sessionToken = String(formData.get("uploadSessionToken") || "");
    const session = await getUploadSessionByToken({
      token: sessionToken,
      request,
      purpose: "gallery",
    });
    if (!session) {
      return NextResponse.json({ errors: ["Your upload session is invalid or has expired."] }, { status: 403 });
    }
    if (!mediaData.uploadedMediaIds.length) {
      return NextResponse.json({ errors: ["Please finish uploading your media before submitting the form."] }, { status: 400 });
    }
    await assertMediaBelongsToSession({ sessionId: session.id, mediaIds: mediaData.uploadedMediaIds });
    const normalizedCategory = mediaData.category.trim();
    const payload = {
      contributor_name: mediaData.contributor,
      caption: mediaData.caption,
      gallery_album_slug: null,
      gallery_album_title: null,
      gallery_category_slug: null,
      gallery_category_title: null,
      media_category: normalizedCategory || null,
      moderation_status: "pending",
      featured: false,
      submission_reference: reference,
      associated_entity_type: "gallery_submission",
      upload_session_id: session.id,
    };
    const { error } = await service.from("media_items").update(payload).in("id", mediaData.uploadedMediaIds);
    if (error) {
      console.error("MEDIA_SUBMISSION_CREATE_FAILED", { code: error.code, message: error.message, reference });
      return createSubmissionFailureResponse("We could not submit your media right now. Please try again shortly.");
    }
    await finaliseUploadSession(session.id);
    return NextResponse.json({ ok: true, status: "pending", reference }, { status: 202 });
  }

  return NextResponse.json(
    {
      errors: ["Unknown submission type."],
    },
    { status: 400 },
  );
}
