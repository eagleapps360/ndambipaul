import { NextResponse } from "next/server";
import { applyRateLimit } from "@/lib/rate-limit";
import { createUploadSession, isUploadSessionInfrastructureError, mapUploadSessionInfrastructureError, type UploadSessionPurpose } from "@/lib/upload-sessions";

export const runtime = "nodejs";

const allowedPurposes = new Set<UploadSessionPurpose>(["tribute", "tribute-edit", "gallery"]);

type SubmissionSessionDeps = {
  applyRateLimitFn: typeof applyRateLimit;
  createUploadSessionFn: typeof createUploadSession;
  logger: Pick<typeof console, "error">;
};

function buildErrorResponse(status: number, code: string, message: string) {
  return NextResponse.json(
    {
      ok: false,
      code,
      error: message,
      errors: [message],
    },
    { status },
  );
}

export async function handleSubmissionSessionPost(
  request: Request,
  {
    applyRateLimitFn = applyRateLimit,
    createUploadSessionFn = createUploadSession,
    logger = console,
  }: Partial<SubmissionSessionDeps> = {},
) {
  try {
    const rateKey = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "submission-session";
    const rateLimit = applyRateLimitFn(`submission-session:${rateKey}`);
    if (!rateLimit.allowed) {
      return buildErrorResponse(429, "RATE_LIMITED", "Too many attempts. Please wait and try again.");
    }

    const body = (await request.json().catch(() => ({}))) as { purpose?: UploadSessionPurpose };
    const purpose = body.purpose || "gallery";
    if (!allowedPurposes.has(purpose)) {
      return buildErrorResponse(400, "INVALID_UPLOAD_SESSION_REQUEST", "Invalid upload-session request.");
    }

    const session = await createUploadSessionFn({ purpose, request });
    return NextResponse.json({ ok: true, ...session }, { status: 201 });
  } catch (error) {
    const infrastructureError = isUploadSessionInfrastructureError(error)
      ? error
      : error instanceof Error && error.message.includes("public.upload_sessions")
        ? mapUploadSessionInfrastructureError(error)
        : null;
    if (infrastructureError) {
      logger.error("[submission-sessions] upload session infrastructure failure", infrastructureError.internalCause);
      return buildErrorResponse(infrastructureError.httpStatus, infrastructureError.code, infrastructureError.publicMessage);
    }
    logger.error("[submission-sessions] unexpected upload session failure", error);
    return buildErrorResponse(500, "UPLOAD_SESSION_UNEXPECTED_FAILURE", "Media uploads are temporarily unavailable. Please try again shortly.");
  }
}

export async function POST(request: Request) {
  return handleSubmissionSessionPost(request);
}
