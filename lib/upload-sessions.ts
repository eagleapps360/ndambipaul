import crypto from "crypto";
import { createServiceRoleSupabaseClient } from "@/lib/supabase";
import { uploadLimits } from "@/lib/env";

export type UploadSessionPurpose =
  | "tribute"
  | "tribute-edit"
  | "gallery"
  | "programme"
  | "admin"
  | "admin-media"
  | "biography-image"
  | "timeline-image"
  | "coordinator-image"
  | "programme-document"
  | "livestream-poster"
  | "gallery-cover";

type UploadSessionRecord = {
  id: string;
  purpose: UploadSessionPurpose;
  admin_user_id: string | null;
  token_hash: string;
  ip_hash: string | null;
  user_agent_hash: string | null;
  max_files: number;
  max_total_bytes: number;
  uploaded_file_count: number;
  uploaded_total_bytes: number;
  expires_at: string;
  finalised_at: string | null;
  revoked_at: string | null;
};

const MISSING_UPLOAD_SESSIONS_TABLE_ERROR = "Could not find the table 'public.upload_sessions' in the schema cache";

export class UploadSessionInfrastructureError extends Error {
  code: string;
  publicMessage: string;
  httpStatus: number;
  internalCause: unknown;

  constructor(input: { code: string; publicMessage: string; httpStatus: number; internalCause: unknown }) {
    super(input.publicMessage);
    this.name = "UploadSessionInfrastructureError";
    this.code = input.code;
    this.publicMessage = input.publicMessage;
    this.httpStatus = input.httpStatus;
    this.internalCause = input.internalCause;
  }
}

export function isUploadSessionInfrastructureError(error: unknown): error is UploadSessionInfrastructureError {
  return error instanceof UploadSessionInfrastructureError;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "";
}

export function mapUploadSessionInfrastructureError(error: unknown, fallbackCode = "UPLOAD_SESSION_INFRASTRUCTURE_UNAVAILABLE") {
  const message = getErrorMessage(error);
  if (message.includes(MISSING_UPLOAD_SESSIONS_TABLE_ERROR)) {
    return new UploadSessionInfrastructureError({
      code: "UPLOAD_SESSIONS_NOT_CONFIGURED",
      publicMessage: "Media uploads are temporarily unavailable because the upload database migration has not been applied.",
      httpStatus: 503,
      internalCause: error,
    });
  }
  return new UploadSessionInfrastructureError({
    code: fallbackCode,
    publicMessage: "Media uploads are temporarily unavailable. Please try again shortly.",
    httpStatus: 503,
    internalCause: error,
  });
}

function digest(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function hashRequestValue(value: string | null) {
  if (!value) return null;
  return digest(value);
}

function buildExpiry(hours = 24) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
}

export function createUploadSessionToken() {
  return crypto.randomBytes(32).toString("hex");
}

export async function createUploadSession(input: {
  purpose: UploadSessionPurpose;
  request: Request;
  expiresInHours?: number;
  maxFiles?: number;
  maxTotalBytes?: number;
  adminUserId?: string | null;
}) {
  const service = createServiceRoleSupabaseClient();
  const token = createUploadSessionToken();
  const ip = input.request.headers.get("x-forwarded-for") || input.request.headers.get("x-real-ip") || null;
  const userAgent = input.request.headers.get("user-agent") || null;
  const payload = {
    purpose: input.purpose,
    token_hash: digest(token),
    ip_hash: hashRequestValue(ip),
    user_agent_hash: hashRequestValue(userAgent),
    admin_user_id: input.adminUserId || null,
    expires_at: buildExpiry(input.expiresInHours || 24),
    max_files: input.maxFiles || uploadLimits.filesPerSubmission,
    max_total_bytes:
      input.maxTotalBytes ||
      (input.purpose === "gallery" || input.purpose === "tribute"
        ? uploadLimits.videoMb * 1024 * 1024 * uploadLimits.filesPerSubmission
        : uploadLimits.documentMb * 1024 * 1024 * uploadLimits.filesPerSubmission),
  };
  const { data, error } = await service.from("upload_sessions").insert(payload).select("*").single();
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_CREATE_FAILED");
  }
  return {
    sessionId: data.id as string,
    token,
    purpose: data.purpose as UploadSessionPurpose,
    expiresAt: data.expires_at as string,
    maxFiles: data.max_files as number,
    maxTotalBytes: data.max_total_bytes as number,
  };
}

export async function getUploadSessionByToken(input: { token: string; request?: Request; purpose?: UploadSessionPurpose }) {
  const service = createServiceRoleSupabaseClient();
  const { data, error } = await service
    .from("upload_sessions")
    .select("*")
    .eq("token_hash", digest(input.token))
    .maybeSingle<UploadSessionRecord>();
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_LOOKUP_FAILED");
  }
  if (!data) return null;
  if (input.purpose && data.purpose !== input.purpose) return null;
  if (data.finalised_at || data.revoked_at) return null;
  if (new Date(data.expires_at).getTime() < Date.now()) return null;
  if (input.request) {
    const ip = input.request.headers.get("x-forwarded-for") || input.request.headers.get("x-real-ip") || null;
    const userAgent = input.request.headers.get("user-agent") || null;
    if (data.ip_hash && hashRequestValue(ip) !== data.ip_hash) return null;
    if (data.user_agent_hash && hashRequestValue(userAgent) !== data.user_agent_hash) return null;
  }
  return data;
}

export async function getUploadSessionForAdmin(input: { token: string; userId: string; purpose?: UploadSessionPurpose }) {
  const data = await getUploadSessionByToken({ token: input.token, purpose: input.purpose });
  if (!data) return null;
  if (data.admin_user_id !== input.userId) return null;
  return data;
}

export async function recordUploadSessionMedia(input: { sessionId: string; bytes: number }) {
  const service = createServiceRoleSupabaseClient();
  const { data, error } = await service
    .from("upload_sessions")
    .select("uploaded_file_count, uploaded_total_bytes, max_files, max_total_bytes")
    .eq("id", input.sessionId)
    .single();
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_LOOKUP_FAILED");
  }
  const nextFileCount = Number(data.uploaded_file_count || 0) + 1;
  const nextTotalBytes = Number(data.uploaded_total_bytes || 0) + input.bytes;
  if (nextFileCount > Number(data.max_files || uploadLimits.filesPerSubmission)) {
    throw new Error("Upload session has reached its file limit.");
  }
  if (Number(data.max_total_bytes || 0) > 0 && nextTotalBytes > Number(data.max_total_bytes)) {
    throw new Error("Upload session has exceeded its byte limit.");
  }
  const { error: updateError } = await service
    .from("upload_sessions")
    .update({
      uploaded_file_count: nextFileCount,
      uploaded_total_bytes: nextTotalBytes,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.sessionId);
  if (updateError) {
    throw mapUploadSessionInfrastructureError(updateError, "UPLOAD_SESSION_UPDATE_FAILED");
  }
}

export async function finaliseUploadSession(sessionId: string) {
  const service = createServiceRoleSupabaseClient();
  const { error } = await service
    .from("upload_sessions")
    .update({
      finalised_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .is("finalised_at", null)
    .is("revoked_at", null);
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_FINALISE_FAILED");
  }
}

export async function revokeUploadSession(sessionId: string) {
  const service = createServiceRoleSupabaseClient();
  const { error } = await service
    .from("upload_sessions")
    .update({
      revoked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId);
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_REVOKE_FAILED");
  }
}

export async function assertMediaBelongsToSession(input: { sessionId: string; mediaIds: string[] }) {
  if (!input.mediaIds.length) return [];
  const service = createServiceRoleSupabaseClient();
  const { data, error } = await service
    .from("media_items")
    .select("id, upload_session_id, moderation_status, upload_status, processing_status, media_role, media_type")
    .in("id", input.mediaIds);
  if (error) {
    throw mapUploadSessionInfrastructureError(error, "UPLOAD_SESSION_MEDIA_LOOKUP_FAILED");
  }
  const rows = data || [];
  if (rows.length !== input.mediaIds.length) {
    throw new Error("One or more uploaded media records could not be found.");
  }
  for (const row of rows) {
    if (row.upload_session_id !== input.sessionId) {
      throw new Error("One or more uploaded files do not belong to this submission session.");
    }
    if (row.upload_status !== "completed") {
      throw new Error("One or more uploaded files are not ready to attach.");
    }
  }
  return rows;
}
