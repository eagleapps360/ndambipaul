import crypto from "crypto";
import fs from "fs/promises";
import { createReadStream, createWriteStream } from "fs";
import path from "path";
import { getMediaStorageEnv } from "@/lib/env";
import { type DetectedFile, guessMimeType, inspectStoredFile } from "@/lib/uploads";
import { ensureDirectory, getMediaStoragePaths, resolvePrivatePath, resolvePublicPath } from "@/lib/media-storage/paths";
import { createOpaqueFileName, ensureSafeRelativePath, guessDownloadName, signPayload } from "@/lib/media-storage/security";
import type {
  ChunkResult,
  CleanupInput,
  CompleteUploadInput,
  InitialiseUploadInput,
  MediaStorageAdapter,
  PreviewInput,
  PreviewResult,
  PublishInput,
  PublishedMedia,
  StoredMedia,
  UploadSession,
  UploadStatus,
  WriteChunkInput,
} from "@/lib/media-storage/types";

type UploadManifest = {
  uploadId: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  totalChunks: number;
  chunkSize: number;
  receivedChunks: number[];
  expiresAt: string;
  createdAt: string;
  uploadContext: string | null;
  mediaCategory: string | null;
  tributeId: string | null;
  uploadSessionId: string | null;
};

function logMediaEvent(event: string, details: Record<string, unknown>) {
  console.info(`[media-storage] ${event}`, details);
}

async function pathExists(target: string) {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

function getSessionDir(uploadId: string) {
  return path.join(getMediaStoragePaths().uploadsRoot, ensureSafeRelativePath(uploadId));
}

function getManifestPath(uploadId: string) {
  return path.join(getSessionDir(uploadId), "manifest.json");
}

async function readManifest(uploadId: string): Promise<UploadManifest> {
  const raw = await fs.readFile(getManifestPath(uploadId), "utf8");
  return JSON.parse(raw) as UploadManifest;
}

async function writeManifest(manifest: UploadManifest) {
  await fs.writeFile(getManifestPath(manifest.uploadId), JSON.stringify(manifest, null, 2), "utf8");
}

async function createPublicHtaccess() {
  const { publicRoot } = getMediaStoragePaths();
  const contents = `Options -Indexes
<FilesMatch "\\.(php|phtml|phar|pl|py|cgi|sh|bash|js)$">
  Require all denied
</FilesMatch>
<IfModule mod_headers.c>
  Header set X-Content-Type-Options "nosniff"
  Header set Cache-Control "public, max-age=31536000, immutable"
</IfModule>
`;
  await fs.writeFile(path.join(publicRoot, ".htaccess"), contents, "utf8");
}

async function ensureMediaRoots() {
  const { root, privateRoot, publicRoot, tempRoot, uploadsRoot, quarantineRoot } = getMediaStoragePaths();
  await ensureDirectory(root, 0o755);
  await ensureDirectory(privateRoot, 0o700);
  await ensureDirectory(path.join(privateRoot, "tributes"), 0o700);
  await ensureDirectory(path.join(privateRoot, "gallery-submissions"), 0o700);
  await ensureDirectory(path.join(privateRoot, "originals"), 0o700);
  await ensureDirectory(path.join(privateRoot, "documents"), 0o700);
  await ensureDirectory(tempRoot, 0o700);
  await ensureDirectory(uploadsRoot, 0o700);
  await ensureDirectory(quarantineRoot, 0o700);
  await ensureDirectory(publicRoot, 0o755);
  await ensureDirectory(path.join(publicRoot, "images", "thumbnail"), 0o755);
  await ensureDirectory(path.join(publicRoot, "images", "display"), 0o755);
  await ensureDirectory(path.join(publicRoot, "images", "original"), 0o755);
  await ensureDirectory(path.join(publicRoot, "videos"), 0o755);
  await ensureDirectory(path.join(publicRoot, "posters"), 0o755);
  await ensureDirectory(path.join(publicRoot, "documents"), 0o755);
  await createPublicHtaccess();
}

function buildPublicUrl(relativePath: string) {
  const { publicBaseUrl } = getMediaStorageEnv();
  return `${publicBaseUrl.replace(/\/$/, "")}/${ensureSafeRelativePath(relativePath)}`;
}

async function copyFileWithPermissions(source: string, destination: string) {
  await ensureDirectory(path.dirname(destination), 0o755);
  await fs.copyFile(source, destination);
  await fs.chmod(destination, 0o644);
}

async function calculateChecksumAndSize(filePath: string) {
  const hash = crypto.createHash("sha256");
  const stream = createReadStream(filePath);
  let size = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    hash.update(buffer);
    size += buffer.length;
  }
  return { checksumSha256: hash.digest("hex"), sizeBytes: size };
}

async function assembleUpload(manifest: UploadManifest, assemblyPath: string) {
  await fs.writeFile(assemblyPath, "");
  for (let chunkNumber = 0; chunkNumber < manifest.totalChunks; chunkNumber += 1) {
    const chunkPath = path.join(getSessionDir(manifest.uploadId), "chunks", `${chunkNumber}.part`);
    const chunk = await fs.readFile(chunkPath);
    await fs.appendFile(assemblyPath, chunk);
  }
}

function inferPrivateDirectory(detected: DetectedFile, manifest: UploadManifest) {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  if (detected.kind === "document") {
    return path.posix.join("documents", year, month);
  }
  if (manifest.uploadContext === "tribute") {
    return path.posix.join("tributes", year, month);
  }
  return path.posix.join("gallery-submissions", year, month);
}

export class NamecheapFilesystemStorageAdapter implements MediaStorageAdapter {
  async initialiseUpload(input: InitialiseUploadInput): Promise<UploadSession> {
    await ensureMediaRoots();
    const uploadId = crypto.randomUUID();
    const sessionDir = getSessionDir(uploadId);
    await ensureDirectory(sessionDir, 0o700);
    await ensureDirectory(path.join(sessionDir, "chunks"), 0o700);

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const manifest: UploadManifest = {
      uploadId,
      fileName: guessDownloadName(input.fileName),
      mimeType: input.mimeType,
      totalSize: input.totalSize,
      totalChunks: input.totalChunks,
      chunkSize: input.chunkSize,
      receivedChunks: [],
      expiresAt,
      createdAt: new Date().toISOString(),
      uploadContext: input.uploadContext || null,
      mediaCategory: input.mediaCategory || null,
      tributeId: input.tributeId || null,
      uploadSessionId: input.uploadSessionId || null,
    };
    await writeManifest(manifest);
    logMediaEvent("upload.initialised", {
      uploadId,
      totalSize: input.totalSize,
      totalChunks: input.totalChunks,
      uploadContext: manifest.uploadContext,
    });

    const token = signPayload({ uploadId, expiresAt }, getMediaStorageEnv().uploadSigningSecret);
    return {
      uploadId,
      token,
      acceptedChunkSize: input.chunkSize,
      expiresAt,
      receivedChunks: [],
    };
  }

  async writeChunk(input: WriteChunkInput): Promise<ChunkResult> {
    const manifest = await readManifest(input.uploadId);
    const sessionDir = getSessionDir(input.uploadId);
    const chunkDir = path.join(sessionDir, "chunks");
    const chunkPath = path.join(chunkDir, `${input.chunkNumber}.part`);
    const tempChunkPath = path.join(chunkDir, `${input.chunkNumber}.${crypto.randomUUID()}.tmp`);

    if (input.chunkNumber < 0 || input.chunkNumber >= manifest.totalChunks) {
      throw new Error("Chunk number is out of range.");
    }

    if (new Date(manifest.expiresAt).getTime() < Date.now()) {
      throw new Error("Upload session has expired.");
    }

    if (await pathExists(chunkPath)) {
      logMediaEvent("upload.chunk_retry", { uploadId: input.uploadId, chunkNumber: input.chunkNumber });
      return {
        chunkNumber: input.chunkNumber,
        receivedBytes: input.expectedSize,
        complete: manifest.receivedChunks.length === manifest.totalChunks,
        receivedChunks: manifest.receivedChunks,
      };
    }

    let receivedBytes = 0;
    const writer = createWriteStream(tempChunkPath, { flags: "wx", mode: 0o600 });
    try {
      const reader = input.data.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buffer = Buffer.from(value);
        receivedBytes += buffer.length;
        if (receivedBytes > input.expectedSize) {
          throw new Error("Chunk exceeded declared size.");
        }
        writer.write(buffer);
      }
    } finally {
      writer.end();
    }

    if (receivedBytes !== input.expectedSize) {
      await fs.rm(tempChunkPath, { force: true });
      throw new Error("Chunk size mismatch.");
    }

    await fs.rename(tempChunkPath, chunkPath);
    manifest.receivedChunks = [...new Set([...manifest.receivedChunks, input.chunkNumber])].sort((a, b) => a - b);
    await writeManifest(manifest);
    logMediaEvent("upload.chunk_accepted", { uploadId: input.uploadId, chunkNumber: input.chunkNumber, receivedBytes });

    return {
      chunkNumber: input.chunkNumber,
      receivedBytes,
      complete: manifest.receivedChunks.length === manifest.totalChunks,
      receivedChunks: manifest.receivedChunks,
    };
  }

  async completeUpload(input: CompleteUploadInput): Promise<StoredMedia> {
    const manifest = await readManifest(input.uploadId);
    if (manifest.receivedChunks.length !== manifest.totalChunks) {
      throw new Error("Upload is incomplete.");
    }

    const assemblyPath = path.join(getSessionDir(input.uploadId), "assembled.bin");
    await assembleUpload(manifest, assemblyPath);
    const inspected = await inspectStoredFile({
      fileName: manifest.fileName,
      mimeType: manifest.mimeType,
      filePath: assemblyPath,
      sizeBytes: manifest.totalSize,
    });

    if (inspected.errors.length || !inspected.metadata) {
      logMediaEvent("upload.validation_failed", { uploadId: input.uploadId, errors: inspected.errors });
      throw new Error(inspected.errors[0] || "Completed upload could not be validated.");
    }

    const { checksumSha256, sizeBytes } = await calculateChecksumAndSize(assemblyPath);
    const privateDirectory = inferPrivateDirectory(inspected.metadata, manifest);
    const privateFileName = createOpaqueFileName(input.uploadId, inspected.metadata.extension);
    const privatePath = path.posix.join(privateDirectory, privateFileName);
    const absolutePrivatePath = resolvePrivatePath(privatePath);
    await ensureDirectory(path.dirname(absolutePrivatePath), 0o700);
    await fs.rename(assemblyPath, absolutePrivatePath);
    await fs.chmod(absolutePrivatePath, 0o600);

    logMediaEvent("upload.assembled", {
      uploadId: input.uploadId,
      mediaType: inspected.metadata.kind,
      sizeBytes,
      checksumSha256,
    });

    return {
      uploadId: input.uploadId,
      uploadSessionId: manifest.uploadSessionId,
      privatePath,
      mediaType: inspected.metadata.kind,
      mimeType: inspected.metadata.mimeType,
      extension: inspected.metadata.extension,
      sizeBytes,
      checksumSha256,
      originalFileName: manifest.fileName,
    };
  }

  async abortUpload(uploadId: string) {
    await fs.rm(getSessionDir(uploadId), { recursive: true, force: true });
    logMediaEvent("upload.abandoned", { uploadId });
  }

  async getUploadStatus(uploadId: string): Promise<UploadStatus> {
    const manifest = await readManifest(uploadId);
    return {
      uploadId,
      expiresAt: manifest.expiresAt,
      receivedChunks: manifest.receivedChunks,
      totalChunks: manifest.totalChunks,
      complete: manifest.receivedChunks.length === manifest.totalChunks,
    };
  }

  async getPrivatePreview(input: PreviewInput): Promise<PreviewResult> {
    const absolutePath = resolvePrivatePath(input.privatePath);
    const stat = await fs.stat(absolutePath);
    return {
      absolutePath,
      contentType: guessMimeType(input.privatePath),
      fileName: path.basename(input.privatePath),
      sizeBytes: stat.size,
    };
  }

  async publishMedia(input: PublishInput): Promise<PublishedMedia> {
    const privateAbsolutePath = resolvePrivatePath(input.privatePath);
    const year = String(input.publishedAt.getUTCFullYear());
    const month = String(input.publishedAt.getUTCMonth() + 1).padStart(2, "0");
    const fileName = createOpaqueFileName(input.mediaId, input.extension);

    if (input.mediaType === "image") {
      const displayPath = path.posix.join("images", "display", year, month, fileName);
      const thumbnailPath = path.posix.join("images", "thumbnail", year, month, fileName);
      const originalPath = path.posix.join("images", "original", year, month, fileName);
      await copyFileWithPermissions(privateAbsolutePath, resolvePublicPath(displayPath));
      await copyFileWithPermissions(privateAbsolutePath, resolvePublicPath(thumbnailPath));
      await copyFileWithPermissions(privateAbsolutePath, resolvePublicPath(originalPath));
      logMediaEvent("publication.completed", { mediaId: input.mediaId, mediaType: input.mediaType, publicPath: displayPath });
      return {
        publicPath: originalPath,
        publicUrl: buildPublicUrl(originalPath),
        displayPath,
        displayUrl: buildPublicUrl(displayPath),
        thumbnailPath,
        thumbnailUrl: buildPublicUrl(thumbnailPath),
      };
    }

    if (input.mediaType === "video") {
      const publicPath = path.posix.join("videos", year, month, fileName);
      await copyFileWithPermissions(privateAbsolutePath, resolvePublicPath(publicPath));
      logMediaEvent("publication.completed", { mediaId: input.mediaId, mediaType: input.mediaType, publicPath });
      return {
        publicPath,
        publicUrl: buildPublicUrl(publicPath),
      };
    }

    const publicPath = path.posix.join("documents", year, month, fileName);
    await copyFileWithPermissions(privateAbsolutePath, resolvePublicPath(publicPath));
    logMediaEvent("publication.completed", { mediaId: input.mediaId, mediaType: input.mediaType, publicPath });
    return {
      publicPath,
      publicUrl: buildPublicUrl(publicPath),
    };
  }

  async unpublishMedia(input: { paths: Array<string | null | undefined> }) {
    for (const relativePath of input.paths) {
      if (!relativePath) continue;
      await fs.rm(resolvePublicPath(relativePath), { force: true });
    }
  }

  async deleteTemporaryMedia(input: CleanupInput) {
    const uploadsRoot = getMediaStoragePaths().uploadsRoot;
    const entries = await fs.readdir(uploadsRoot, { withFileTypes: true });
    const deleted: string[] = [];
    const kept: string[] = [];
    const olderThanMs = (input.olderThanHours || getMediaStorageEnv().tempRetentionHours) * 60 * 60 * 1000;
    const threshold = Date.now() - olderThanMs;

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (input.uploadId && entry.name !== input.uploadId) continue;
      const fullPath = path.join(uploadsRoot, entry.name);
      const stat = await fs.stat(fullPath);
      if (stat.mtimeMs > threshold) {
        kept.push(entry.name);
        continue;
      }
      if (!input.dryRun) {
        await fs.rm(fullPath, { recursive: true, force: true });
      }
      deleted.push(entry.name);
    }

    if (deleted.length) {
      logMediaEvent("cleanup.performed", { deletedCount: deleted.length, dryRun: Boolean(input.dryRun) });
    }

    return { deleted, kept };
  }
}
