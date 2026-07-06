import { NextResponse } from "next/server";
import { applyRateLimit } from "@/lib/rate-limit";
import { getMediaStorage } from "@/lib/media-storage";
import { inspectFileBuffer } from "@/lib/uploads";
import { uploadLimits } from "@/lib/env";
import { getUploadSessionByToken } from "@/lib/upload-sessions";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rateKey = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "media-upload-init";
  const rateLimit = applyRateLimit(`media-init:${rateKey}`);
  if (!rateLimit.allowed) {
    return NextResponse.json({ errors: ["Too many upload attempts. Please wait and try again."] }, { status: 429 });
  }

  const body = (await request.json()) as {
    fileName?: string;
    mimeType?: string;
    totalSize?: number;
    totalChunks?: number;
    chunkSize?: number;
    fileHeadBase64?: string;
    sessionToken?: string;
    sessionPurpose?: string;
    mediaCategory?: string | null;
    uploadContext?: string | null;
  };

  const fileName = String(body.fileName || "").trim();
  const mimeType = String(body.mimeType || "").trim();
  const totalSize = Number(body.totalSize || 0);
  const totalChunks = Number(body.totalChunks || 0);
  const chunkSize = Number(body.chunkSize || 0);
  const fileHead = body.fileHeadBase64 ? Buffer.from(body.fileHeadBase64, "base64") : Buffer.alloc(0);
  const sessionToken = String(body.sessionToken || "").trim();
  const sessionPurpose = body.sessionPurpose?.trim();

  if (!fileName || !mimeType || totalSize <= 0 || totalChunks <= 0 || chunkSize <= 0 || !sessionToken) {
    return NextResponse.json({ errors: ["Upload metadata is incomplete."] }, { status: 400 });
  }

  const session = await getUploadSessionByToken({
    token: sessionToken,
    request,
    purpose: (sessionPurpose as any) || (body.uploadContext === "tribute" ? "tribute" : body.uploadContext === "admin" ? "admin" : "gallery"),
  });
  if (!session) {
    return NextResponse.json({ errors: ["The upload session is invalid or has expired."] }, { status: 403 });
  }

  if (chunkSize > uploadLimits.chunkSizeMb * 1024 * 1024) {
    return NextResponse.json({ errors: ["Chunk size exceeds the configured limit."] }, { status: 400 });
  }

  const inspection = inspectFileBuffer({ fileName, mimeType, sizeBytes: totalSize, bytes: fileHead });
  if (inspection.errors.length) {
    return NextResponse.json({ errors: inspection.errors }, { status: 400 });
  }

  const upload = await getMediaStorage().initialiseUpload({
    fileName,
    mimeType,
    totalSize,
    totalChunks,
    chunkSize,
    uploadSessionId: session.id,
    mediaCategory: body.mediaCategory || null,
    uploadContext: body.uploadContext || "gallery",
  });

  return NextResponse.json(upload, { status: 201 });
}
