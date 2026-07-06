export type UploadMediaKind = "image" | "video" | "document";

export type InitialiseUploadInput = {
  fileName: string;
  mimeType: string;
  totalSize: number;
  totalChunks: number;
  chunkSize: number;
  uploadSessionId?: string | null;
  mediaCategory?: string | null;
  tributeId?: string | null;
  uploadContext?: string | null;
};

export type UploadSession = {
  uploadId: string;
  token: string;
  acceptedChunkSize: number;
  expiresAt: string;
  receivedChunks: number[];
};

export type WriteChunkInput = {
  uploadId: string;
  chunkNumber: number;
  expectedSize: number;
  data: ReadableStream<Uint8Array>;
};

export type ChunkResult = {
  chunkNumber: number;
  receivedBytes: number;
  complete: boolean;
  receivedChunks: number[];
};

export type CompleteUploadInput = {
  uploadId: string;
};

export type StoredMedia = {
  uploadId: string;
  uploadSessionId?: string | null;
  privatePath: string;
  mediaType: UploadMediaKind;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksumSha256: string;
  originalFileName: string;
};

export type PreviewInput = {
  privatePath: string;
};

export type PreviewResult = {
  absolutePath: string;
  contentType: string;
  fileName: string;
  sizeBytes: number;
};

export type PublishInput = {
  mediaId: string;
  mediaType: UploadMediaKind;
  privatePath: string;
  mimeType: string;
  extension: string;
  publishedAt: Date;
};

export type PublishedMedia = {
  publicPath: string;
  publicUrl: string;
  thumbnailPath?: string | null;
  thumbnailUrl?: string | null;
  displayPath?: string | null;
  displayUrl?: string | null;
  posterPath?: string | null;
  posterUrl?: string | null;
};

export type UnpublishInput = {
  paths: Array<string | null | undefined>;
};

export type CleanupInput = {
  uploadId?: string;
  olderThanHours?: number;
  dryRun?: boolean;
};

export type UploadStatus = {
  uploadId: string;
  expiresAt: string;
  receivedChunks: number[];
  totalChunks: number;
  complete: boolean;
};

export interface MediaStorageAdapter {
  initialiseUpload(input: InitialiseUploadInput): Promise<UploadSession>;
  writeChunk(input: WriteChunkInput): Promise<ChunkResult>;
  completeUpload(input: CompleteUploadInput): Promise<StoredMedia>;
  abortUpload(uploadId: string): Promise<void>;
  getUploadStatus(uploadId: string): Promise<UploadStatus>;
  getPrivatePreview(input: PreviewInput): Promise<PreviewResult>;
  publishMedia(input: PublishInput): Promise<PublishedMedia>;
  unpublishMedia(input: UnpublishInput): Promise<void>;
  deleteTemporaryMedia(input: CleanupInput): Promise<{ deleted: string[]; kept: string[] }>;
}
