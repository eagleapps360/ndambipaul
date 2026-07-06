"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { parseApiJsonResponse } from "@/lib/http/response-json";

type UploadState = "queued" | "uploading" | "complete" | "error" | "cancelled";

export type UploadedMediaReference = {
  clientId: string;
  mediaId: string;
  uploadId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  mediaType: string;
  previewUrl: string | null;
};

export type UploadChangePayload = {
  uploaded: UploadedMediaReference[];
  blocking: boolean;
};

type UploadInputDisabledState = {
  disabled?: boolean | null;
  hydrated: boolean;
  preparingSession?: boolean | null;
  sessionToken: string | null;
};

type UploadItem = {
  id: string;
  file: File;
  previewUrl: string | null;
  state: UploadState;
  error: string | null;
  uploadedBytes: number;
  uploadId: string | null;
  uploadToken: string | null;
  mediaId: string | null;
  mediaType: string | null;
  abortController: AbortController | null;
};

export function buildUploadChangeSignature(input: UploadChangePayload) {
  const uploadedSignature = input.uploaded
    .map((item) => [item.clientId, item.mediaId, item.uploadId, item.mediaType].join(":"))
    .join("|");
  return `${input.blocking ? "1" : "0"}::${uploadedSignature}`;
}

export function getMediaUploadInputDisabled({
  disabled,
  hydrated,
  preparingSession,
  sessionToken,
}: UploadInputDisabledState) {
  const externallyDisabled = Boolean(disabled);
  const isHydrated = Boolean(hydrated);
  const isPreparing = Boolean(preparingSession);
  const hasSession = Boolean(sessionToken);
  return externallyDisabled || !isHydrated || isPreparing || !hasSession;
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

async function readHeadBase64(file: File) {
  const buffer = await file.slice(0, 64).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

async function initialiseFileUpload(
  file: File,
  chunkSizeBytes: number,
  input: { sessionToken: string; sessionPurpose?: string | null; uploadContext: "gallery" | "tribute" | "admin" },
) {
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSizeBytes));
  const response = await fetch("/api/media/uploads/initialise", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      totalSize: file.size,
      totalChunks,
      chunkSize: chunkSizeBytes,
      fileHeadBase64: await readHeadBase64(file),
      uploadContext: input.uploadContext,
      sessionToken: input.sessionToken,
      sessionPurpose: input.sessionPurpose,
    }),
  });
  return parseApiJsonResponse<{ uploadId: string; token: string; acceptedChunkSize: number }>(response, {
    defaultErrorMessage: "Upload initialisation failed.",
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: "The upload service is temporarily unavailable.",
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

async function fetchUploadStatus(uploadId: string, token: string) {
  const response = await fetch(`/api/media/uploads/${uploadId}?token=${encodeURIComponent(token)}`);
  return parseApiJsonResponse<{ receivedChunks: number[] }>(response, {
    defaultErrorMessage: "Could not resume the upload.",
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: "The upload service is temporarily unavailable.",
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

async function sendChunk(uploadId: string, token: string, chunkNumber: number, chunk: Blob, signal: AbortSignal) {
  const response = await fetch(`/api/media/uploads/${uploadId}/chunks/${chunkNumber}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${token}`,
      "x-chunk-size": String(chunk.size),
    },
    body: chunk,
    signal,
  });
  return parseApiJsonResponse<Record<string, unknown>>(response, {
    defaultErrorMessage: "Chunk upload failed.",
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: "The upload service is temporarily unavailable.",
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

async function completeUpload(uploadId: string, token: string) {
  const response = await fetch(`/api/media/uploads/${uploadId}/complete`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
    },
  });
  return parseApiJsonResponse<Omit<UploadedMediaReference, "clientId" | "previewUrl">>(response, {
    defaultErrorMessage: "Upload completion failed.",
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: "The upload service is temporarily unavailable.",
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

export default function MediaUploadManager({
  accept,
  chunkSizeMb,
  disabled,
  preparingSession = false,
  multiple = true,
  maxFiles,
  label = "Photos, videos, or PDF",
  uploadContext = "gallery",
  sessionPurpose,
  sessionToken,
  onChange,
}: {
  accept: string;
  chunkSizeMb: number;
  disabled?: boolean;
  preparingSession?: boolean;
  multiple?: boolean;
  maxFiles?: number;
  label?: string;
  uploadContext?: "gallery" | "tribute" | "admin";
  sessionPurpose?: string | null;
  sessionToken: string | null;
  onChange: (value: UploadChangePayload) => void;
}) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const pumpingRef = useRef(false);
  const emittedSignatureRef = useRef<string | null>(null);
  const chunkSizeBytes = chunkSizeMb * 1024 * 1024;
  const isInputDisabled = getMediaUploadInputDisabled({
    disabled,
    hydrated,
    preparingSession,
    sessionToken,
  });

  useEffect(() => {
    setHydrated(true);
  }, []);

  const uploaded = useMemo(
    () =>
      items
        .filter((item) => item.state === "complete" && item.mediaId && item.uploadId && item.mediaType)
        .map((item) => ({
          clientId: item.id,
          mediaId: item.mediaId as string,
          uploadId: item.uploadId as string,
          fileName: item.file.name,
          mimeType: item.file.type,
          sizeBytes: item.file.size,
          mediaType: item.mediaType as string,
          previewUrl: item.previewUrl,
        })),
    [items],
  );

  const blocking = useMemo(
    () => items.some((item) => item.state === "queued" || item.state === "uploading" || item.state === "error"),
    [items],
  );
  const totalSelectedBytes = useMemo(() => items.reduce((sum, item) => sum + item.file.size, 0), [items]);
  const notifyChange = useEffectEvent((value: UploadChangePayload) => {
    onChange(value);
  });
  const uploadChangeSignature = useMemo(() => buildUploadChangeSignature({ uploaded, blocking }), [uploaded, blocking]);

  useEffect(() => {
    if (emittedSignatureRef.current === uploadChangeSignature) {
      return;
    }
    emittedSignatureRef.current = uploadChangeSignature;
    notifyChange({ uploaded, blocking });
  }, [blocking, uploadChangeSignature, uploaded]);

  const pumpQueue = useEffectEvent(async () => {
    if (!sessionToken || pumpingRef.current) return;
    pumpingRef.current = true;
    try {
      while (true) {
        const next = items.find((item) => item.state === "queued");
        if (!next) break;
        await uploadItem(next.id);
      }
    } finally {
      pumpingRef.current = false;
    }
  });

  async function uploadItem(itemId: string) {
    const current = items.find((item) => item.id === itemId);
    if (!current || !sessionToken) return;
    const abortController = new AbortController();

    setItems((rows) =>
      rows.map((item) => (item.id === itemId ? { ...item, state: "uploading", error: null, abortController } : item)),
    );

    try {
      let uploadId = current.uploadId;
      let uploadToken = current.uploadToken;
      if (!uploadId || !uploadToken) {
        const initialised = await initialiseFileUpload(current.file, chunkSizeBytes, { sessionToken, sessionPurpose, uploadContext });
        uploadId = initialised.uploadId;
        uploadToken = initialised.token;
      }

      setItems((rows) => rows.map((item) => (item.id === itemId ? { ...item, uploadId, uploadToken } : item)));

      const status = await fetchUploadStatus(uploadId, uploadToken);
      const completedChunks = new Set(status.receivedChunks);
      let uploadedBytes = 0;
      for (let chunkNumber = 0; chunkNumber < Math.ceil(current.file.size / chunkSizeBytes); chunkNumber += 1) {
        const start = chunkNumber * chunkSizeBytes;
        const end = Math.min(current.file.size, start + chunkSizeBytes);
        if (completedChunks.has(chunkNumber)) {
          uploadedBytes += end - start;
          continue;
        }
        const chunk = current.file.slice(start, end);
        await sendChunk(uploadId, uploadToken, chunkNumber, chunk, abortController.signal);
        uploadedBytes += chunk.size;
        setItems((rows) => rows.map((item) => (item.id === itemId ? { ...item, uploadedBytes } : item)));
      }

      const completed = await completeUpload(uploadId, uploadToken);
      setItems((rows) =>
        rows.map((item) =>
          item.id === itemId
            ? {
                ...item,
                state: "complete",
                error: null,
                uploadedBytes: item.file.size,
                mediaId: completed.mediaId,
                mediaType: completed.mediaType,
                abortController: null,
              }
            : item,
        ),
      );
    } catch (error) {
      setItems((rows) =>
        rows.map((item) =>
          item.id === itemId
            ? {
                ...item,
                state: abortController.signal.aborted ? "cancelled" : "error",
                error: error instanceof Error ? error.message : "Upload failed.",
                abortController: null,
              }
            : item,
        ),
      );
    }
  }

  function queueFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const incoming = Array.from(fileList);
    const availableSlots = maxFiles ? Math.max(0, maxFiles - items.length) : incoming.length;
    const nextFiles = incoming.slice(0, availableSlots);
    const skippedCount = incoming.length - nextFiles.length;
    setSelectionError(
      skippedCount > 0 && maxFiles
        ? `You can upload up to ${maxFiles} files in one submission. Remove a file before adding another.`
        : null,
    );
    setItems((current) => {
      const appended = nextFiles.map((file, index) => ({
        id: `${file.name}-${file.size}-${Date.now()}-${index}`,
        file,
        previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
        state: "queued" as UploadState,
        error: null,
        uploadedBytes: 0,
        uploadId: null,
        uploadToken: null,
        mediaId: null,
        mediaType: null,
        abortController: null,
      }));
      return multiple ? [...current, ...appended] : appended.slice(0, 1);
    });
  }

  useEffect(() => {
    if (sessionToken && items.some((item) => item.state === "queued")) {
      void pumpQueue();
    }
  }, [items, sessionToken]);

  return (
    <div className="tributeComposerList">
      <label>
        {label}
        <input
          type="file"
          multiple={multiple}
          accept={accept}
          disabled={isInputDisabled}
          aria-busy={preparingSession ? "true" : "false"}
          onChange={(event) => {
            queueFiles(event.target.files);
            event.currentTarget.value = "";
          }}
        />
      </label>
      <p className="subtle">
        {items.length} file{items.length === 1 ? "" : "s"} selected • {formatBytes(totalSelectedBytes)}
        {maxFiles ? ` • Up to ${maxFiles} files allowed` : ""}
      </p>
      {!sessionToken && preparingSession ? <p className="subtle">Preparing upload...</p> : null}
      {selectionError ? <p className="errorBox">{selectionError}</p> : null}
      {items.length ? (
        <div className="tributeComposerList">
          {items.map((item) => {
            const progress = item.file.size ? Math.min(100, (item.uploadedBytes / item.file.size) * 100) : 0;
            return (
              <article key={item.id} className="tributeComposerCard">
                <div className="tributeComposerCardHeader">
                  <strong>{item.file.name}</strong>
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => {
                      item.abortController?.abort();
                      setItems((rows) => rows.filter((row) => row.id !== item.id));
                      setSelectionError(null);
                    }}
                  >
                    Remove
                  </button>
                </div>
                <p className="subtle">
                  {item.file.type || "unknown type"} • {formatBytes(item.file.size)}
                </p>
                <p className="subtle">
                  {item.state === "uploading"
                    ? `Uploading ${progress.toFixed(0)}%`
                    : item.state === "complete"
                      ? "Upload complete"
                      : item.state === "queued"
                        ? "Queued"
                        : item.state === "cancelled"
                          ? "Cancelled"
                          : "Upload failed"}
                </p>
                {item.error ? <p className="errorBox">{item.error}</p> : null}
                {item.state === "error" ? (
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() =>
                      setItems((rows) => rows.map((row) => (row.id === item.id ? { ...row, state: "queued", error: null } : row)))
                    }
                  >
                    Retry upload
                  </button>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
