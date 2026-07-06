"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import MediaUploadManager, { type UploadChangePayload, type UploadedMediaReference } from "@/components/uploads/MediaUploadManager";
import ImagePositionEditor from "@/components/media/ImagePositionEditor";
import { parseApiJsonResponse } from "@/lib/http/response-json";
import { buildObjectPosition } from "@/lib/tribute-helpers";
import { MEDIA_UPLOADS_UNAVAILABLE_MESSAGE, requestSubmissionUploadSession } from "@/lib/upload-session-client";

export default function TributeEditForm({
  token,
  tribute,
}: {
  token: string;
  tribute: {
    name: string;
    relationship: string;
    location: string;
    message: string;
    profileImageUrl: string | null;
    profileImagePosition: string;
    attachments: Array<{ id: string; title: string; kind: string; previewUrl: string | null; caption: string | null; altText: string | null }>;
  };
}) {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [isPreparingSession, setIsPreparingSession] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [profileUpload, setProfileUpload] = useState<UploadedMediaReference | null>(null);
  const [profileUploadBlocking, setProfileUploadBlocking] = useState(false);
  const [newMediaBlocking, setNewMediaBlocking] = useState(false);
  const [profilePosition, setProfilePosition] = useState(() => {
    const [x, y] = tribute.profileImagePosition.split(" ").map((item) => Number(item.replace("%", "")) || 50);
    return { x, y };
  });
  const [additionalMedia, setAdditionalMedia] = useState<
    Array<{ clientId: string; mediaId: string; previewUrl: string | null; fileName: string; mediaType: string; caption: string; altText: string; x: number; y: number }>
  >([]);
  const [removedMediaIds, setRemovedMediaIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    async function initialise() {
      try {
        if (active) {
          setIsPreparingSession(true);
        }
        const payload = await requestSubmissionUploadSession(fetch, "tribute-edit");
        if (active) {
          setSessionToken(payload.token);
          setSessionError(null);
        }
      } catch (sessionInitError) {
        if (active) {
          setSessionError(sessionInitError instanceof Error ? sessionInitError.message : MEDIA_UPLOADS_UNAVAILABLE_MESSAGE);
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
  }, []);

  const profilePreviewUrl = useMemo(() => profileUpload?.previewUrl || tribute.profileImageUrl, [profileUpload, tribute.profileImageUrl]);
  const handleProfileUploadChange = useCallback(({ uploaded, blocking }: UploadChangePayload) => {
    const next = uploaded[0] ?? null;
    setProfileUpload((current) => {
      const currentId = current?.mediaId ?? current?.clientId ?? null;
      const nextId = next?.mediaId ?? next?.clientId ?? null;
      return currentId === nextId ? current : next;
    });
    setProfileUploadBlocking((current) => (current === blocking ? current : blocking));
  }, []);
  const handleAdditionalMediaChange = useCallback(({ uploaded, blocking }: UploadChangePayload) => {
    setNewMediaBlocking((current) => (current === blocking ? current : blocking));
    setAdditionalMedia((current) => {
      const next = uploaded.map((item) => {
        const existing = current.find((entry) => entry.mediaId === item.mediaId || entry.clientId === item.clientId);
        return (
          existing || {
            clientId: item.clientId,
            mediaId: item.mediaId,
            previewUrl: item.previewUrl,
            fileName: item.fileName,
            mediaType: item.mediaType,
            caption: "",
            altText: "",
            x: 50,
            y: 50,
          }
        );
      });
      if (
        current.length === next.length &&
        current.every((entry, index) => {
          const candidate = next[index];
          return Boolean(candidate) && entry.clientId === candidate.clientId && entry.mediaId === candidate.mediaId;
        })
      ) {
        return current;
      }
      return next;
    });
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionToken) {
      setError(sessionError || "Your upload session is not ready yet.");
      return;
    }
    if (profileUploadBlocking || newMediaBlocking) {
      setError("Please wait for uploads to finish before submitting your update.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    const formData = new FormData(event.currentTarget);
    formData.set("uploadSessionToken", sessionToken);
    if (profileUpload?.mediaId) {
      formData.set("profileMediaId", profileUpload.mediaId);
    }
    formData.set("profileImagePosition", buildObjectPosition(profilePosition.x, profilePosition.y));
    formData.set(
      "uploadedTributeMedia",
      JSON.stringify(
        additionalMedia.map((item, index) => ({
          mediaId: item.mediaId,
          caption: item.caption,
          altText: item.altText,
          objectPosition: buildObjectPosition(item.x, item.y),
          sortOrder: index,
        })),
      ),
    );
    formData.set("removedMediaIds", JSON.stringify(removedMediaIds));
    const response = await fetch(`/api/tributes/edit/${token}`, { method: "POST", body: formData });
    try {
      await parseApiJsonResponse<Record<string, unknown>>(response, {
        defaultErrorMessage: "We could not submit your update.",
        invalidSuccessMessage: "The service returned an invalid response.",
        invalidErrorMessage: "The service is temporarily unavailable.",
        emptySuccessMessage: "The service returned an empty response.",
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We could not submit your update.");
      setSubmitting(false);
      return;
    }
    setSuccess("Your changes have been submitted for review.");
    setSubmitting(false);
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="formGrid">
        <label>
          Full name
          <input name="name" required defaultValue={tribute.name} />
        </label>
        <label>
          Relationship
          <input name="relationship" required defaultValue={tribute.relationship} />
        </label>
      </div>
      <label>
        Location
        <input name="location" defaultValue={tribute.location} />
      </label>
      <label>
        Tribute message
        <textarea name="message" rows={8} required defaultValue={tribute.message} />
      </label>
      <label>
        Replace profile image
        <MediaUploadManager
          label="Replace profile image"
          accept="image/jpeg,image/png,image/webp,image/gif"
          chunkSizeMb={5}
          multiple={false}
          maxFiles={1}
          uploadContext="tribute"
          sessionPurpose="tribute-edit"
          sessionToken={sessionToken}
          disabled={Boolean(submitting)}
          preparingSession={isPreparingSession}
          onChange={handleProfileUploadChange}
        />
      </label>
      {profilePreviewUrl ? (
        <ImagePositionEditor
          label="Profile image focus"
          imageUrl={profilePreviewUrl}
          x={profilePosition.x}
          y={profilePosition.y}
          onXChange={(value) => setProfilePosition((current) => ({ ...current, x: value }))}
          onYChange={(value) => setProfilePosition((current) => ({ ...current, y: value }))}
        />
      ) : null}
      <label>
        Add tribute photographs or videos
        <MediaUploadManager
          label="Add tribute photographs or videos"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
          chunkSizeMb={5}
          multiple
          maxFiles={6}
          uploadContext="tribute"
          sessionPurpose="tribute-edit"
          sessionToken={sessionToken}
          disabled={Boolean(submitting)}
          preparingSession={isPreparingSession}
          onChange={handleAdditionalMediaChange}
        />
      </label>
      {tribute.attachments.length ? (
        <div className="tributeComposerList">
          {tribute.attachments.map((item) => {
            const removed = removedMediaIds.includes(item.id);
            return (
              <article key={item.id} className="tributeComposerCard">
                <div className="tributeComposerCardHeader">
                  <strong>{item.title}</strong>
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() =>
                      setRemovedMediaIds((current) =>
                        removed ? current.filter((entry) => entry !== item.id) : [...current, item.id],
                      )
                    }
                  >
                    {removed ? "Keep" : "Remove"}
                  </button>
                </div>
                <p className="subtle">{item.kind}{item.caption ? ` • ${item.caption}` : ""}</p>
              </article>
            );
          })}
        </div>
      ) : null}
      {additionalMedia.length ? (
        <div className="tributeComposerList">
          {additionalMedia.map((item, index) => (
            <article key={item.clientId} className="tributeComposerCard">
              {item.mediaType === "image" && item.previewUrl ? (
                <ImagePositionEditor
                  label={`Photo ${index + 1} focus`}
                  imageUrl={item.previewUrl}
                  x={item.x}
                  y={item.y}
                  onXChange={(value) =>
                    setAdditionalMedia((current) => current.map((entry) => (entry.clientId === item.clientId ? { ...entry, x: value } : entry)))
                  }
                  onYChange={(value) =>
                    setAdditionalMedia((current) => current.map((entry) => (entry.clientId === item.clientId ? { ...entry, y: value } : entry)))
                  }
                />
              ) : (
                <p className="subtle">{item.fileName}</p>
              )}
              <div className="formGrid">
                <label>
                  Caption
                  <input
                    value={item.caption}
                    onChange={(event) =>
                      setAdditionalMedia((current) =>
                        current.map((entry) => (entry.clientId === item.clientId ? { ...entry, caption: event.target.value } : entry)),
                      )
                    }
                  />
                </label>
                <label>
                  Alt text
                  <input
                    value={item.altText}
                    onChange={(event) =>
                      setAdditionalMedia((current) =>
                        current.map((entry) => (entry.clientId === item.clientId ? { ...entry, altText: event.target.value } : entry)),
                      )
                    }
                  />
                </label>
              </div>
            </article>
          ))}
        </div>
      ) : null}
      <button className="button" type="submit" disabled={submitting}>
        {submitting ? "Submitting..." : "Submit changes for review"}
      </button>
      {error ? <p className="errorBox">{error}</p> : null}
      {sessionError ? <p className="errorBox">{sessionError}</p> : null}
      {success ? <p className="successBox">{success}</p> : null}
    </form>
  );
}
