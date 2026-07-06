import { NextResponse } from "next/server";
import { applyRateLimit } from "@/lib/rate-limit";
import { getMediaStorage } from "@/lib/media-storage";
import { verifySignedPayload } from "@/lib/media-storage/security";
import { getMediaStorageEnv } from "@/lib/env";

export const runtime = "nodejs";

function getBearerToken(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

export async function PUT(request: Request, { params }: { params: Promise<{ uploadId: string; chunkNumber: string }> }) {
  const { uploadId, chunkNumber } = await params;
  const token = getBearerToken(request);
  const rateKey = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "media-upload-chunk";
  const rateLimit = applyRateLimit(`media-chunk:${rateKey}`);
  if (!rateLimit.allowed) {
    return NextResponse.json({ errors: ["Too many chunk uploads. Please wait and try again."] }, { status: 429 });
  }
  if (!token) {
    return NextResponse.json({ errors: ["Missing upload token."] }, { status: 401 });
  }
  const payload = verifySignedPayload<{ uploadId: string; expiresAt: string }>(token, getMediaStorageEnv().uploadSigningSecret);
  if (!payload || payload.uploadId !== uploadId || new Date(payload.expiresAt).getTime() < Date.now()) {
    return NextResponse.json({ errors: ["Upload token is invalid or expired."] }, { status: 401 });
  }

  const expectedSize = Number(request.headers.get("x-chunk-size") || 0);
  if (!request.body || expectedSize <= 0) {
    return NextResponse.json({ errors: ["Chunk body is missing."] }, { status: 400 });
  }

  const result = await getMediaStorage().writeChunk({
    uploadId,
    chunkNumber: Number(chunkNumber),
    expectedSize,
    data: request.body,
  });

  return NextResponse.json(result);
}
