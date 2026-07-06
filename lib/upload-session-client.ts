import { parseApiJsonResponse } from "@/lib/http/response-json";
import type { UploadSessionPurpose } from "@/lib/upload-sessions";

export const MEDIA_UPLOADS_UNAVAILABLE_MESSAGE = "Media uploads are temporarily unavailable. Please try again shortly.";

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type UploadSessionResponse = {
  ok: true;
  sessionId: string;
  token: string;
  purpose: UploadSessionPurpose;
  expiresAt: string;
  maxFiles: number;
  maxTotalBytes: number;
};

export type PublicSubmissionSessionPurpose = "tribute" | "tribute-edit" | "gallery";
export type AdminUploadSessionPurpose =
  | "admin-media"
  | "biography-image"
  | "timeline-image"
  | "coordinator-image"
  | "programme-document"
  | "livestream-poster"
  | "gallery-cover";

export async function requestSubmissionUploadSession(fetchImpl: FetchLike, purpose: PublicSubmissionSessionPurpose) {
  const response = await fetchImpl("/api/submission-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ purpose }),
  });

  return parseApiJsonResponse<UploadSessionResponse>(response, {
    defaultErrorMessage: MEDIA_UPLOADS_UNAVAILABLE_MESSAGE,
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: MEDIA_UPLOADS_UNAVAILABLE_MESSAGE,
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

export async function requestAdminUploadSession(fetchImpl: FetchLike, purpose: AdminUploadSessionPurpose) {
  const response = await fetchImpl("/api/admin/upload-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ purpose }),
  });

  return parseApiJsonResponse<UploadSessionResponse>(response, {
    defaultErrorMessage: MEDIA_UPLOADS_UNAVAILABLE_MESSAGE,
    invalidSuccessMessage: "The upload service returned an invalid response.",
    invalidErrorMessage: MEDIA_UPLOADS_UNAVAILABLE_MESSAGE,
    emptySuccessMessage: "The upload service returned an empty response.",
  });
}

export function createSingleFlightRequester<T>(request: () => Promise<T>) {
  let inFlight: Promise<T> | null = null;
  return async () => {
    if (inFlight) {
      return inFlight;
    }
    inFlight = request().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
}
