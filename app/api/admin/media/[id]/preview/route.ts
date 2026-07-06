import fs from "fs/promises";
import { createReadStream } from "fs";
import { NextResponse } from "next/server";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { requireAdminProfile } from "@/lib/auth";
import { getMediaStorageEnv, isSupabaseConfigured } from "@/lib/env";
import { resolvePrivatePath } from "@/lib/media-storage/paths";
import { verifySignedPayload } from "@/lib/media-storage/security";
import { guessMimeType } from "@/lib/uploads";

export const runtime = "nodejs";

function parseRange(rangeHeader: string | null, sizeBytes: number) {
  if (!rangeHeader?.startsWith("bytes=")) return null;
  const [startValue, endValue] = rangeHeader.replace("bytes=", "").split("-");
  const start = Number(startValue);
  const end = endValue ? Number(endValue) : sizeBytes - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= sizeBytes || start > end) {
    return null;
  }
  return { start, end };
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireAdminProfile(["owner", "administrator", "moderator"]);
  const { id } = await params;
  const token = new URL(request.url).searchParams.get("token");
  const payload = token ? verifySignedPayload<{ mediaId: string; expiresAt: string }>(token, getMediaStorageEnv().previewSigningSecret) : null;
  if (!payload || payload.mediaId !== id || new Date(payload.expiresAt).getTime() < Date.now()) {
    return NextResponse.json({ errors: ["Preview token is invalid or expired."] }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ errors: ["Preview is unavailable in demo mode."] }, { status: 400 });
  }

  const service = createServiceRoleSupabaseClient();
  const { data: record } = await service.from("media_items").select("id, private_path, mime_type, title").eq("id", id).maybeSingle();
  if (!record?.private_path) {
    return NextResponse.json({ errors: ["Private media file not found."] }, { status: 404 });
  }

  const absolutePath = resolvePrivatePath(record.private_path);
  const stat = await fs.stat(absolutePath);
  const range = parseRange(request.headers.get("range"), stat.size);
  const contentType = record.mime_type || guessMimeType(record.private_path);
  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": `inline; filename="${(record.title || "media-preview").replace(/"/g, "")}"`,
    "Cache-Control": "private, no-store, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
    "Accept-Ranges": "bytes",
  });

  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${stat.size}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    return new NextResponse(createReadStream(absolutePath, { start: range.start, end: range.end }) as any, { status: 206, headers });
  }

  headers.set("Content-Length", String(stat.size));
  return new NextResponse(createReadStream(absolutePath) as any, { status: 200, headers });
}
