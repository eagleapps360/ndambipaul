"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import MediaUploadManager, { type UploadChangePayload, type UploadedMediaReference } from "@/components/uploads/MediaUploadManager";
import { MEDIA_UPLOADS_UNAVAILABLE_MESSAGE, requestAdminUploadSession } from "@/lib/upload-session-client";

type MediaOption = {
  id: string;
  title: string;
  kind: string;
  status: string;
  previewUrl: string | null;
  publicUrl: string | null;
};

type Mode = "image-only" | "video-only" | "image-or-video" | "pdf-only" | "poster-image";
type Purpose =
  | "admin-media"
  | "biography-image"
  | "timeline-image"
  | "coordinator-image"
  | "programme-document"
  | "livestream-poster"
  | "gallery-cover";

function getAccept(mode: Mode) {
  switch (mode) {
    case "image-only":
    case "poster-image":
      return "image/jpeg,image/png,image/webp,image/gif";
    case "video-only":
      return "video/mp4,video/webm,video/quicktime";
    case "image-or-video":
      return "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";
    case "pdf-only":
      return "application/pdf";
  }
}

export default function AdminMediaUploadField({
  label,
  inputName,
  sessionInputName,
  purpose,
  mode,
  options,
  currentValue,
  helpText,
}: {
  label: string;
  inputName: string;
  sessionInputName: string;
  purpose: Purpose;
  mode: Mode;
  options: MediaOption[];
  currentValue?: string | null;
  helpText?: string;
}) {
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isPreparingSession, setIsPreparingSession] = useState(true);
  const [selectedMediaId, setSelectedMediaId] = useState<string>(currentValue || "");
  const [uploadedMedia, setUploadedMedia] = useState<UploadedMediaReference[]>([]);
  const [blocking, setBlocking] = useState(false);

  useEffect(() => {
    let active = true;
    async function initialise() {
      try {
        if (active) {
          setIsPreparingSession(true);
        }
        const payload = await requestAdminUploadSession(fetch, purpose);
        if (active) {
          setSessionToken(payload.token);
          setSessionError(null);
        }
      } catch (error) {
        if (active) {
          setSessionError(error instanceof Error ? error.message : MEDIA_UPLOADS_UNAVAILABLE_MESSAGE);
        }
      } finally {
        if (active) {
          setIsPreparingSession(false);
        }
      }
    }
    void initialise();
    return () => {
      active = false;
    };
  }, [purpose]);
  const handleUploadChange = useCallback(({ uploaded, blocking: isBlocking }: UploadChangePayload) => {
    setUploadedMedia((current) => {
      if (
        current.length === uploaded.length &&
        current.every((item, index) => {
          const candidate = uploaded[index];
          return Boolean(candidate) && item.clientId === candidate.clientId && item.mediaId === candidate.mediaId && item.uploadId === candidate.uploadId;
        })
      ) {
        return current;
      }
      return uploaded;
    });
    if (uploaded[0]?.mediaId) {
      setSelectedMediaId((current) => (current === uploaded[0].mediaId ? current : uploaded[0].mediaId));
    }
    setBlocking((current) => (current === isBlocking ? current : isBlocking));
  }, []);

  const selected = useMemo(
    () => options.find((item) => item.id === selectedMediaId) || uploadedMedia.find((item) => item.mediaId === selectedMediaId) || null,
    [options, selectedMediaId, uploadedMedia],
  );
  const selectedLabel = selected
    ? "title" in selected
      ? selected.title
      : selected.fileName
    : null;

  return (
    <div className="adminUploadField">
      <input type="hidden" name={inputName} value={selectedMediaId} />
      <input type="hidden" name={sessionInputName} value={sessionToken || ""} />
      <label>
        {label}
        <select value={selectedMediaId} onChange={(event) => setSelectedMediaId(event.target.value)}>
          <option value="">None selected</option>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title} ({item.kind})
            </option>
          ))}
        </select>
      </label>
      <MediaUploadManager
        label={`Upload new ${label.toLowerCase()}`}
        accept={getAccept(mode)}
        chunkSizeMb={5}
        multiple={false}
        maxFiles={1}
        uploadContext="admin"
        sessionPurpose={purpose}
        sessionToken={sessionToken}
        preparingSession={isPreparingSession}
        onChange={handleUploadChange}
      />
      {selected?.previewUrl ? <p className="subtle">Preview ready for {selectedLabel || "selected media"}.</p> : null}
      {helpText ? <p className="subtle">{helpText}</p> : null}
      {blocking ? <p className="subtle">Upload in progress…</p> : null}
      {sessionError ? <p className="errorBox">{sessionError}</p> : null}
      {selectedMediaId ? (
        <button type="button" className="button ghost" onClick={() => setSelectedMediaId("")}>
          Clear selection
        </button>
      ) : null}
    </div>
  );
}
