import { getMediaStorageEnv } from "@/lib/env";
import { NamecheapFilesystemStorageAdapter } from "@/lib/media-storage/namecheap-filesystem";

let cachedAdapter: NamecheapFilesystemStorageAdapter | null = null;

export function getMediaStorage() {
  const env = getMediaStorageEnv();
  if (env.driver !== "namecheap-filesystem") {
    throw new Error(`Unsupported media storage driver: ${env.driver}`);
  }
  if (!cachedAdapter) {
    cachedAdapter = new NamecheapFilesystemStorageAdapter();
  }
  return cachedAdapter;
}
