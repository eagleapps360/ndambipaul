export type ApiErrorPayload = {
  ok?: boolean;
  code?: string;
  error?: string;
  errors?: string[];
  message?: string;
};

type ReadJsonOptions = {
  invalidSuccessMessage?: string;
  invalidErrorMessage?: string;
};

type ParseApiResponseOptions = ReadJsonOptions & {
  defaultErrorMessage?: string;
  emptySuccessMessage?: string;
};

function isJsonContentType(contentType: string | null) {
  return Boolean(contentType && contentType.toLowerCase().includes("application/json"));
}

export function extractApiErrorMessage(payload: ApiErrorPayload | null | undefined, fallback: string) {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  if (typeof payload.error === "string" && payload.error.trim()) {
    return payload.error.trim();
  }
  if (Array.isArray(payload.errors)) {
    const first = payload.errors.find((value) => typeof value === "string" && value.trim());
    if (first) {
      return first.trim();
    }
  }
  if (typeof payload.message === "string" && payload.message.trim()) {
    return payload.message.trim();
  }
  return fallback;
}

export async function readJsonResponse<T>(
  response: Response,
  {
    invalidSuccessMessage = "The service returned an invalid response.",
    invalidErrorMessage = "The service is temporarily unavailable.",
  }: ReadJsonOptions = {},
): Promise<T | null> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  if (!isJsonContentType(response.headers.get("content-type"))) {
    throw new Error(response.ok ? invalidSuccessMessage : invalidErrorMessage);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(response.ok ? invalidSuccessMessage : invalidErrorMessage);
  }
}

export async function parseApiJsonResponse<T>(
  response: Response,
  {
    defaultErrorMessage = `Request failed with status ${response.status}`,
    invalidSuccessMessage = "The service returned an invalid response.",
    invalidErrorMessage = "The service is temporarily unavailable.",
    emptySuccessMessage = "The service returned an empty response.",
  }: ParseApiResponseOptions = {},
): Promise<T> {
  const payload = await readJsonResponse<T | ApiErrorPayload>(response, {
    invalidSuccessMessage,
    invalidErrorMessage,
  });

  if (!response.ok) {
    throw new Error(extractApiErrorMessage(payload as ApiErrorPayload | null, defaultErrorMessage));
  }
  if (payload === null) {
    throw new Error(emptySuccessMessage);
  }
  return payload as T;
}
