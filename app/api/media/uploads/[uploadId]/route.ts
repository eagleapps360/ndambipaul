import { NextResponse } from "next/server";
import { getMediaStorage } from "@/lib/media-storage";
import { verifySignedPayload } from "@/lib/media-storage/security";
import { getMediaStorageEnv } from "@/lib/env";

export const runtime = "nodejs";

function getToken(request: Request) {
  const header = request.headers.get("authorization") || "";
  if (header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length);
  }
  const url = new URL(request.url);
  return url.searchParams.get("token");
}

async function requireUploadToken(request: Request, uploadId: string) {
  const token = getToken(request);
  if (!token) return false;
  const payload = verifySignedPayload<{ uploadId: string; expiresAt: string }>(token, getMediaStorageEnv().uploadSigningSecret);
  return Boolean(payload && payload.uploadId === uploadId && new Date(payload.expiresAt).getTime() >= Date.now());
}

export async function GET(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const { uploadId } = await params;
  if (!(await requireUploadToken(request, uploadId))) {
    return NextResponse.json({ errors: ["Upload token is invalid or expired."] }, { status: 401 });
  }
  const status = await getMediaStorage().getUploadStatus(uploadId);
  return NextResponse.json(status);
}

export async function DELETE(request: Request, { params }: { params: Promise<{ uploadId: string }> }) {
  const { uploadId } = await params;
  if (!(await requireUploadToken(request, uploadId))) {
    return NextResponse.json({ errors: ["Upload token is invalid or expired."] }, { status: 401 });
  }
  await getMediaStorage().abortUpload(uploadId);
  return NextResponse.json({ ok: true });
}
