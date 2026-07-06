import { NextResponse } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { getMediaStorage } from "@/lib/media-storage";
import { verifySignedPayload } from "@/lib/media-storage/security";
import { getMediaStorageEnv, isSupabaseConfigured } from "@/lib/env";
import { recordUploadSessionMedia } from "@/lib/upload-sessions";

export const runtime = "nodejs";

function getBearerToken(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

export async function POST(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const { uploadId } = await params;
  const token = getBearerToken(request);
  if (!token) {
    return NextResponse.json({ errors: ["Missing upload token."] }, { status: 401 });
  }
  const payload = verifySignedPayload<{ uploadId: string; expiresAt: string }>(token, getMediaStorageEnv().uploadSigningSecret);
  if (!payload || payload.uploadId !== uploadId || new Date(payload.expiresAt).getTime() < Date.now()) {
    return NextResponse.json({ errors: ["Upload token is invalid or expired."] }, { status: 401 });
  }

  const stored = await getMediaStorage().completeUpload({ uploadId });
  if (stored.uploadSessionId) {
    await recordUploadSessionMedia({ sessionId: stored.uploadSessionId, bytes: stored.sizeBytes });
  }
  let mediaId = uploadId;
  if (isSupabaseConfigured()) {
    const service = createServiceRoleSupabaseClient();
    const { data, error } = await service
      .from("media_items")
      .insert({
        storage_driver: "namecheap-filesystem",
        private_path: stored.privatePath,
        media_type: stored.mediaType,
        mime_type: stored.mimeType,
        extension: stored.extension,
        file_size: stored.sizeBytes,
        checksum_sha256: stored.checksumSha256,
        upload_id: stored.uploadId,
        upload_session_id: stored.uploadSessionId || null,
        upload_status: "completed",
        processing_status: "pending",
        moderation_status: "pending",
        original_file_name: stored.originalFileName,
        title: stored.originalFileName,
        media_role: "gallery",
      })
      .select("id")
      .single();
    if (error) {
      return NextResponse.json({ errors: ["The upload completed, but the media record could not be created."] }, { status: 500 });
    }
    mediaId = data.id;
  }

  await getMediaStorage().abortUpload(uploadId);
  return NextResponse.json({
    ok: true,
    mediaId,
    uploadId,
    mediaType: stored.mediaType,
    mimeType: stored.mimeType,
    sizeBytes: stored.sizeBytes,
    originalFileName: stored.originalFileName,
  });
}
