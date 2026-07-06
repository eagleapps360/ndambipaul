import { getMediaStorage } from "@/lib/media-storage";

type MediaRecord = {
  id: string;
  storage_driver?: string | null;
  private_path?: string | null;
  media_type?: string | null;
  mime_type?: string | null;
  extension?: string | null;
  public_path?: string | null;
  thumbnail_path?: string | null;
  display_path?: string | null;
  poster_path?: string | null;
};

export async function publishMediaRecord(record: MediaRecord) {
  if (record.storage_driver !== "namecheap-filesystem" || !record.private_path || !record.media_type || !record.extension) {
    return null;
  }
  return getMediaStorage().publishMedia({
    mediaId: record.id,
    mediaType: record.media_type as "image" | "video" | "document",
    privatePath: record.private_path,
    mimeType: record.mime_type || "application/octet-stream",
    extension: record.extension,
    publishedAt: new Date(),
  });
}

export async function unpublishMediaRecord(record: MediaRecord) {
  if (record.storage_driver !== "namecheap-filesystem") {
    return;
  }
  await getMediaStorage().unpublishMedia({
    paths: [record.public_path, record.thumbnail_path, record.display_path, record.poster_path],
  });
}
