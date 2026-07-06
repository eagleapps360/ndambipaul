import fs from "fs/promises";
import path from "path";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { getMediaStorageEnv, isSupabaseConfigured } from "@/lib/env";
import { ensureDirectory, resolvePrivatePath } from "@/lib/media-storage/paths";
import { publishMediaRecord } from "@/lib/media-publication";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase must be configured to migrate existing media.");
  }
  const service = createServiceRoleSupabaseClient();
  const { data: records, error } = await service
    .from("media_items")
    .select("id, storage_driver, storage_bucket, original_storage_path, media_type, mime_type, extension, moderation_status")
    .or("storage_driver.is.null,storage_driver.eq.supabase-storage");
  if (error) {
    throw new Error(error.message);
  }

  console.log(`Found ${records?.length || 0} Supabase-backed media record(s).`);
  for (const record of records || []) {
    if (!record.storage_bucket || !record.original_storage_path || !record.extension) {
      console.log(`SKIP ${record.id} missing source storage metadata.`);
      continue;
    }
    const { data, error: downloadError } = await service.storage.from(record.storage_bucket).download(record.original_storage_path);
    if (downloadError) {
      console.log(`FAIL ${record.id} ${downloadError.message}`);
      continue;
    }
    const arrayBuffer = await data.arrayBuffer();
    const year = new Date().getUTCFullYear();
    const month = String(new Date().getUTCMonth() + 1).padStart(2, "0");
    const privatePath = path.posix.join("gallery-submissions", String(year), month, `${record.id}${record.extension}`);
    if (!dryRun) {
      const absolutePath = resolvePrivatePath(privatePath);
      await ensureDirectory(path.dirname(absolutePath), 0o700);
      await fs.writeFile(absolutePath, Buffer.from(arrayBuffer));
      const publication =
        record.moderation_status === "approved"
          ? await publishMediaRecord({
              id: record.id,
              storage_driver: "namecheap-filesystem",
              private_path: privatePath,
              media_type: record.media_type,
              mime_type: record.mime_type,
              extension: record.extension,
            })
          : null;
      await service
        .from("media_items")
        .update({
          storage_driver: "namecheap-filesystem",
          private_path: privatePath,
          upload_status: "completed",
          processing_status: publication ? "published" : "pending",
          public_path: publication?.publicPath || null,
          public_url: publication?.publicUrl || null,
          thumbnail_path: publication?.thumbnailPath || null,
          thumbnail_url: publication?.thumbnailUrl || null,
          display_path: publication?.displayPath || null,
          display_url: publication?.displayUrl || null,
          poster_path: publication?.posterPath || null,
          poster_url: publication?.posterUrl || null,
        })
        .eq("id", record.id);
    }
    console.log(`${dryRun ? "DRY-RUN" : "DONE"} ${record.id}`);
  }

  console.log(`Media base URL: ${getMediaStorageEnv().publicBaseUrl}`);
}

main().catch((error) => {
  console.error(`FAIL ${error instanceof Error ? error.message : "Unknown error"}`);
  process.exit(1);
});
