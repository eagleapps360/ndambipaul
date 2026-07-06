import fs from "fs/promises";
import path from "path";
import { getMediaStorageEnv } from "@/lib/env";
import { ensureSafeRelativePath } from "@/lib/media-storage/security";

export function getMediaStoragePaths() {
  const env = getMediaStorageEnv();
  return {
    root: env.root,
    privateRoot: env.privateRoot,
    publicRoot: env.publicRoot,
    tempRoot: env.tempRoot,
    uploadsRoot: path.join(env.tempRoot, "uploads"),
    quarantineRoot: path.join(env.root, "quarantine"),
  };
}

export async function ensureDirectory(target: string, mode = 0o755) {
  await fs.mkdir(target, { recursive: true, mode });
}

export function resolvePrivatePath(relativePath: string) {
  const safe = ensureSafeRelativePath(relativePath);
  return path.join(getMediaStoragePaths().privateRoot, safe);
}

export function resolvePublicPath(relativePath: string) {
  const safe = ensureSafeRelativePath(relativePath);
  return path.join(getMediaStoragePaths().publicRoot, safe);
}

export function resolveTempPath(relativePath: string) {
  const safe = ensureSafeRelativePath(relativePath);
  return path.join(getMediaStoragePaths().tempRoot, safe);
}
